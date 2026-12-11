// Markers: places saved with the bracelet button (Pico BOOTSEL), the phone's volume-up (Phone only)
// or the fake bracelet panel.
// Stored on the phone only; shown as red dots and sent to the website with the QR save.
import * as Location from 'expo-location';
import { getActiveTrack, getLastPointWithTime, insertMarker } from './db';
import { loadPrefs, isJoystick } from './prefs';
import { getSimPos } from './sim';

const FRESH_MS = 15000; // a GPS point from the running recording this recent is good enough

/** Save the current position as a marker. Returns the marker, or null if there is no position. */
export async function addMarkerHere() {
  const track = await getActiveTrack();

  // 1. newest point of the running recording, if it's fresh
  let pos = null;
  if (track) {
    const p = await getLastPointWithTime(track.id);
    if (p && Date.now() - p.ts < FRESH_MS) pos = { lat: p.lat, lon: p.lon };
  }
  // 2. joystick walk (Test tools): the fake position
  await loadPrefs();
  if (!pos && isJoystick()) {
    const s = await getSimPos();
    pos = { lat: s.lat, lon: s.lon };
  }
  // 3. otherwise ask the GPS (works in the background while recording)
  if (!pos) {
    try {
      const l =
        (await Location.getLastKnownPositionAsync({ maxAge: FRESH_MS, requiredAccuracy: 50 })) ||
        (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }));
      if (l) pos = { lat: l.coords.latitude, lon: l.coords.longitude };
    } catch (e) {
      console.warn('marker: no position', e?.message);
    }
  }
  if (!pos) return null;

  const marker = { ...pos, ts: Date.now(), trackId: track?.id ?? null };
  await insertMarker(marker);
  return marker;
}
