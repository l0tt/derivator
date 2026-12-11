// Phone only: the volume-UP button marks a spot (red dot), like the BOOTSEL button on the bracelet.
//
// iOS has no "button pressed" event for apps – only "volume changed". So:
//   volume went up → it's a press → save a marker, then put the volume back where it was
//   (so the next press works again even at max volume, and your volume doesn't creep up).
// The iOS volume bar is hidden while this is on.
//
// Limit: iOS reports volume changes reliably while the app is open. With the screen locked it
// depends on iOS – test it; if it doesn't work, keep the screen on (Route/Game screens do).
import { VolumeManager } from 'react-native-volume-manager';
import { markSpot } from './ble';

const BASE = 0.5;       // volume we park at, so "up" is always possible
const IGNORE_MS = 400;  // ignore the change caused by our own reset

let sub = null;
let ignoreUntil = 0;
let prevVolume = null;
let userVolume = null;

export async function startVolumeButton() {
  if (sub) return;
  try {
    await VolumeManager.showNativeVolumeUI({ enabled: false });
    userVolume = (await VolumeManager.getVolume()).volume;
    // park at BASE if we're at the top (otherwise "up" doesn't change anything)
    if (userVolume >= 0.95) await park();
    prevVolume = (await VolumeManager.getVolume()).volume;
    sub = VolumeManager.addVolumeListener(onChange);
  } catch (e) {
    console.warn('volume button unavailable', e?.message);
  }
}

export async function stopVolumeButton() {
  sub?.remove();
  sub = null;
  try {
    if (userVolume != null) await VolumeManager.setVolume(userVolume, { showUI: false });
    await VolumeManager.showNativeVolumeUI({ enabled: true });
  } catch {}
}

export const isVolumeButtonOn = () => !!sub;

async function park(level = BASE) {
  ignoreUntil = Date.now() + IGNORE_MS;
  await VolumeManager.setVolume(level, { showUI: false });
  prevVolume = level;
}

async function onChange({ volume }) {
  if (Date.now() < ignoreUntil) {
    prevVolume = volume;
    return;
  }
  const went = volume - (prevVolume ?? volume);
  prevVolume = volume;
  if (went <= 0.001) return; // volume down (or nothing) → leave it alone
  markSpot('volume');
  // undo the step; at the top, park lower so the next press is still a change
  await park(volume >= 0.95 ? BASE : volume - went);
}
