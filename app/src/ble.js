import { BleManager, State } from 'react-native-ble-plx';
import {
  BRACELET_NAME,
  BRACELET_SERVICE_UUID,
  BRACELET_CMD_CHAR_UUID,
  BRACELET_BUTTON_CHAR_UUID,
  BRACELET_PATTERN_NAMES,
  BRACELET_DEFAULT_INTENSITY,
} from './config';
import { getMeta, setMeta } from './db';
import { addMarkerHere } from './markers';
import { getPrefs } from './prefs';
import { buzz, buzzBraceletPattern } from './alert';

// Talks to the vibration bracelet (Raspberry Pi Pico W running pi_sketch.ino).
// Protocol (same as webapp/bracelet.html): write [pattern, intensity, repeat] as raw bytes.

// ---------- small helpers ----------
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function bytesToBase64(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    out += i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? B64[n & 63] : '=';
  }
  return out;
}

const clampByte = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));

function isBracelet(d) {
  const name = d?.name || d?.localName || '';
  if (name.startsWith(BRACELET_NAME)) return true;
  return (d?.serviceUUIDs || []).some((u) => u.toLowerCase() === BRACELET_SERVICE_UUID);
}

// ---------- state shared with the UI ----------
let status = 'idle'; // idle | scanning | connecting | connected | reconnecting | bluetooth-off
let lastEvent = null; // last command sent to the bracelet: { type: 'sent', msg, at }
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
let disconnectSub = null;
let buttonSub = null;
let userDisconnected = false;
let retryDelay = 2000;

const manager = new BleManager({
  // lets iOS relaunch/restore the connection in the background
  restoreStateIdentifier: 'derivator-ble',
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

async function attach(d) {
  device = d;
  await device.discoverAllServicesAndCharacteristics();
  // bracelet button → save the current position as a marker (red dot)
  buttonSub?.remove();
  buttonSub = device.monitorCharacteristicForService(
    BRACELET_SERVICE_UUID,
    BRACELET_BUTTON_CHAR_UUID,
    (error, characteristic) => {
      if (error || !characteristic?.value) return; // disconnects / old firmware without button
      onButtonPress();
    }
  );
  disconnectSub?.remove();
  disconnectSub = manager.onDeviceDisconnected(device.id, () => {
    buttonSub?.remove();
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
    // On iOS this waits until the bracelet is in range again – no timeout.
    const d = await manager.connectToDevice(id);
    await attach(d);
  } catch {
    setTimeout(() => reconnect(), retryDelay);
    retryDelay = Math.min(retryDelay * 2, 30000);
  }
}

/** Scan for the bracelet (by name, like webapp/bracelet.html) and connect to the first one found. */
export async function scanAndConnect() {
  userDisconnected = false;
  if (!(await waitForPoweredOn(4000))) {
    setStatus('bluetooth-off');
    return { ok: false, reason: 'Bluetooth is off or not allowed. Turn it on and allow Derivator in Settings.' };
  }
  setStatus('scanning');
  return new Promise((resolve) => {
    let done = false;
    const stopTimer = setTimeout(() => {
      done = true;
      manager.stopDeviceScan();
      setStatus('idle');
      resolve({ ok: false, reason: 'Bracelet not found. Is the Pico powered on?' });
    }, 15000);

    // The Pico advertises its name, not necessarily the 128-bit service UUID → no UUID filter.
    manager.startDeviceScan(null, null, async (error, found) => {
      if (done) return;
      if (error) {
        done = true;
        clearTimeout(stopTimer);
        setStatus('idle');
        resolve({ ok: false, reason: error.message });
        return;
      }
      if (!found || !isBracelet(found)) return;
      done = true;
      clearTimeout(stopTimer);
      manager.stopDeviceScan();
      try {
        setStatus('connecting');
        const d = await found.connect();
        await attach(d);
        resolve({ ok: true, name: found.name || found.localName });
      } catch (e) {
        setStatus('idle');
        resolve({ ok: false, reason: e.message });
      }
    });
  });
}

/** Reconnect to the last known bracelet on app start (if there is one). */
export async function autoConnect() {
  const id = await getMeta('piDeviceId');
  if (!id) return;
  userDisconnected = false;
  await waitForPoweredOn();
  reconnect();
}

export const isConnected = () => status === 'connected' && !!device;

/** True if a bracelet command will be felt: real bracelet, or the fake bracelet panel (Test tools). */
export const canSignal = () => isConnected() || !!getPrefs().fakeBracelet;

/**
 * Mark a spot (red dot). One path for every button:
 *   'bracelet' = Pico BOOTSEL (the Pico vibrates itself), 'volume' = phone volume-up, 'fake' = fake panel.
 */
export async function markSpot(source = 'bracelet') {
  const marker = await addMarkerHere().catch(() => null);
  lastEvent = { type: 'marker', msg: marker ? 'Marker saved' : 'Marker: no GPS position', at: Date.now() };
  emit();
  if (source !== 'bracelet') buzz(marker ? 'tap' : 'warning', lastEvent.msg);
  return marker;
}
const onButtonPress = () => markSpot('bracelet');

/**
 * Send one command to the bracelet: [pattern, intensity, repeat].
 *   pattern   0 = stop, 1-10 = pattern (see BRACELET_PATTERN_NAMES)
 *   intensity 0-100 %
 *   repeat    times to play, 0 = loop until the next command
 * Returns true if the write succeeded.
 */
export async function sendCommand(pattern, intensity = BRACELET_DEFAULT_INTENSITY, repeat = 1) {
  const bytes = [clampByte(pattern, 255), clampByte(intensity, 100), clampByte(repeat, 255)];
  if (!isConnected()) {
    if (!getPrefs().fakeBracelet) return false;
    // Fake bracelet (Test tools): show it in the panel + feel it on the phone
    const name = BRACELET_PATTERN_NAMES[bytes[0]] || `Pattern ${bytes[0]}`;
    lastEvent = { type: 'fake', pattern: bytes[0], msg: bytes[0] ? `${name} ${bytes[1]} %` : name, at: Date.now() };
    emit();
    buzzBraceletPattern(bytes[0], name);
    return true;
  }
  const value = bytesToBase64(bytes);
  try {
    try {
      await device.writeCharacteristicWithoutResponseForService(
        BRACELET_SERVICE_UUID, BRACELET_CMD_CHAR_UUID, value
      );
    } catch {
      await device.writeCharacteristicWithResponseForService(
        BRACELET_SERVICE_UUID, BRACELET_CMD_CHAR_UUID, value
      );
    }
    const name = BRACELET_PATTERN_NAMES[bytes[0]] || `Pattern ${bytes[0]}`;
    lastEvent = { type: 'sent', msg: bytes[0] ? `${name} ${bytes[1]} %` : name, at: Date.now() };
    emit();
    return true;
  } catch (e) {
    console.warn('sendCommand failed', e?.message);
    return false;
  }
}

export const stopBracelet = () => sendCommand(0);

export async function disconnect() {
  if (isConnected()) await stopBracelet(); // never leave the motor running
  userDisconnected = true;
  buttonSub?.remove();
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
