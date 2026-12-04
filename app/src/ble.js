import { BleManager, State } from 'react-native-ble-plx';
import { PI_SERVICE_UUID, PI_EVENT_CHAR_UUID, PI_CMD_CHAR_UUID } from './config';
import { getMeta, setMeta } from './db';
import { buzz } from './alert';

// ---------- small helpers ----------
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function base64ToUtf8(b64) {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const bytes = [];
  for (let i = 0; i < clean.length; i += 4) {
    const n =
      (B64.indexOf(clean[i]) << 18) |
      (B64.indexOf(clean[i + 1]) << 12) |
      ((B64.indexOf(clean[i + 2]) & 63) << 6) |
      (B64.indexOf(clean[i + 3]) & 63);
    bytes.push((n >> 16) & 255);
    if (clean[i + 2] !== undefined) bytes.push((n >> 8) & 255);
    if (clean[i + 3] !== undefined) bytes.push(n & 255);
  }
  return decodeURIComponent(bytes.map((b) => '%' + b.toString(16).padStart(2, '0')).join(''));
}

function utf8ToBase64(str) {
  const bytes = unescape(encodeURIComponent(str)).split('').map((c) => c.charCodeAt(0));
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    out += i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? B64[n & 63] : '=';
  }
  return out;
}

// ---------- state shared with the UI ----------
let status = 'idle'; // idle | scanning | connecting | connected | reconnecting | bluetooth-off
let lastEvent = null;
const listeners = new Set();
function emit() {
  for (const l of listeners) l({ status, lastEvent });
}
function setStatus(s) {
  status = s;
  emit();
}
export function subscribe(listener) {
  listeners.add(listener);
  listener({ status, lastEvent });
  return () => listeners.delete(listener);
}

// ---------- manager ----------
let device = null;
let monitorSub = null;
let disconnectSub = null;
let userDisconnected = false;
let retryDelay = 2000;

const manager = new BleManager({
  // lets iOS relaunch/restore the connection in the background
  restoreStateIdentifier: 'pitrack-ble',
  restoreStateFunction: (restored) => {
    const d = restored?.connectedPeripherals?.[0];
    if (d) attach(d).catch(() => {});
  },
});

// Resolves true once Bluetooth is on. With a timeout, resolves false if it stays off.
function waitForPoweredOn(timeoutMs = 0) {
  return new Promise((resolve) => {
    let timer = null;
    const sub = manager.onStateChange((s) => {
      if (s === State.PoweredOn) {
        if (timer) clearTimeout(timer);
        sub.remove();
        resolve(true);
      } else if (s === State.PoweredOff || s === State.Unauthorized) {
        setStatus('bluetooth-off');
      }
    }, true);
    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        sub.remove();
        resolve(false);
      }, timeoutMs);
    }
  });
}

/**
 * Messages from the Pi are UTF-8 JSON, e.g.
 *   {"type":"vibrate","pattern":"alert","msg":"Obstacle!"}
 *   {"type":"info","msg":"anything else"}
 */
async function handleMessage(text) {
  let msg;
  try {
    msg = JSON.parse(text);
  } catch {
    msg = { type: 'raw', msg: text };
  }
  lastEvent = { ...msg, at: Date.now() };
  emit();
  if (msg.type === 'vibrate') {
    await buzz(msg.pattern || 'alert', msg.msg || 'Signal from Raspberry Pi');
  }
}

async function attach(d) {
  device = d;
  await device.discoverAllServicesAndCharacteristics();
  monitorSub?.remove();
  monitorSub = device.monitorCharacteristicForService(
    PI_SERVICE_UUID,
    PI_EVENT_CHAR_UUID,
    (error, characteristic) => {
      if (error) return; // disconnects are handled below
      if (characteristic?.value) handleMessage(base64ToUtf8(characteristic.value));
    }
  );
  disconnectSub?.remove();
  disconnectSub = manager.onDeviceDisconnected(device.id, () => {
    monitorSub?.remove();
    if (userDisconnected) {
      setStatus('idle');
      return;
    }
    setStatus('reconnecting');
    setTimeout(() => reconnect(), retryDelay);
    retryDelay = Math.min(retryDelay * 2, 30000);
  });
  retryDelay = 2000;
  await setMeta('piDeviceId', device.id);
  setStatus('connected');
}

async function reconnect() {
  const id = await getMeta('piDeviceId');
  if (!id || userDisconnected) return;
  try {
    setStatus('reconnecting');
    // On iOS this waits until the Pi is in range again – no timeout.
    const d = await manager.connectToDevice(id);
    await attach(d);
  } catch {
    setTimeout(() => reconnect(), retryDelay);
    retryDelay = Math.min(retryDelay * 2, 30000);
  }
}

/** Scan for the Pi (by service UUID) and connect to the first one found. */
export async function scanAndConnect() {
  userDisconnected = false;
  if (!(await waitForPoweredOn(4000))) {
    setStatus('bluetooth-off');
    return { ok: false, reason: 'Bluetooth is off or not allowed. Turn it on and allow PiTrack in Settings.' };
  }
  setStatus('scanning');
  return new Promise((resolve) => {
    const stopTimer = setTimeout(() => {
      manager.stopDeviceScan();
      setStatus('idle');
      resolve({ ok: false, reason: 'Pi not found. Is pi_ble_server.py running?' });
    }, 15000);

    manager.startDeviceScan([PI_SERVICE_UUID], null, async (error, found) => {
      if (error) {
        clearTimeout(stopTimer);
        setStatus('idle');
        resolve({ ok: false, reason: error.message });
        return;
      }
      if (!found) return;
      clearTimeout(stopTimer);
      manager.stopDeviceScan();
      try {
        setStatus('connecting');
        const d = await found.connect();
        await attach(d);
        resolve({ ok: true, name: found.name });
      } catch (e) {
        setStatus('idle');
        resolve({ ok: false, reason: e.message });
      }
    });
  });
}

/** Reconnect to the last known Pi on app start (if there is one). */
export async function autoConnect() {
  const id = await getMeta('piDeviceId');
  if (!id) return;
  userDisconnected = false;
  await waitForPoweredOn();
  reconnect();
}

export const isConnected = () => status === 'connected' && !!device;

/**
 * Send a JSON message to the Pi, e.g. {"type":"nav","dir":"left"}.
 * Returns true if the Pi received it, false if not connected or the write failed.
 */
export async function sendToPi(message) {
  if (!isConnected()) return false;
  try {
    await device.writeCharacteristicWithResponseForService(
      PI_SERVICE_UUID,
      PI_CMD_CHAR_UUID,
      utf8ToBase64(JSON.stringify(message))
    );
    return true;
  } catch (e) {
    console.warn('sendToPi failed', e?.message);
    return false;
  }
}

export async function disconnect() {
  userDisconnected = true;
  monitorSub?.remove();
  // also cancels a pending reconnect attempt (device may still be null then)
  const id = device?.id || (await getMeta('piDeviceId'));
  if (id) {
    try {
      await manager.cancelDeviceConnection(id);
    } catch {}
  }
  device = null;
  setStatus('idle');
}

export async function forgetPi() {
  await disconnect();
  await setMeta('piDeviceId', '');
}
