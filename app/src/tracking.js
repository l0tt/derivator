import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { LOCATION_TASK } from './config';
import {
  getActiveTrack,
  getLastPoint,
  insertPoints,
  updateTrackProgress,
  startTrack,
  endTrack,
} from './db';
import { haversine } from './geo';
import { updateNavigation, clearNavigation } from './navigation';
import { addExplored } from './explore';
import { tickGame } from './game';
import { loadPrefs, isJoystick } from './prefs';
import { getMeta, setMeta } from './db';

// Ignore fixes worse than this (meters) – avoids GPS jumps inflating distance.
const MAX_ACCURACY_M = 50;

// IMPORTANT: defineTask must run at module load (this file is imported in index.js),
// because iOS can relaunch the app in the background just to deliver locations.
TaskManager.defineTask(LOCATION_TASK, async ({ data, error }) => {
  if (error) {
    console.warn('location task error', error);
    return;
  }
  await handleLocations(data?.locations || []);
});

/**
 * Everything that happens with new positions – real GPS (task above) or the joystick (sim.js):
 * save points, distance, fog-of-war cells, navigation cues, game signals.
 */
let queue = Promise.resolve();
export function handleLocations(raw) {
  // one update at a time (real GPS + joystick can overlap) – keeps distance + database consistent
  const run = queue.then(() => processLocations(raw));
  queue = run.catch((e) => console.warn('location update failed', e));
  return run;
}

async function processLocations(raw) {
  const locations = raw.filter(
    (l) => l.coords.accuracy == null || l.coords.accuracy <= MAX_ACCURACY_M
  );
  if (!locations.length) return;

  const track = await getActiveTrack();
  if (!track) return;

  // distance + app-side vibration ("every N meters")
  let prev = await getLastPoint(track.id);
  const segmentStart = prev; // for the explored map below
  let distance = track.distance_m;
  for (const l of locations) {
    const cur = { lat: l.coords.latitude, lon: l.coords.longitude };
    if (prev) distance += haversine(prev, cur);
    prev = cur;
  }
  await insertPoints(track.id, locations);

  // explored map ("fog of war") – stored on the phone only
  try {
    await addExplored(locations.map((l) => ({ lat: l.coords.latitude, lon: l.coords.longitude })), segmentStart);
  } catch (e) {
    console.warn('explore update failed', e);
  }

  await updateTrackProgress(track.id, distance, track.next_buzz_m);

  // navigation: arrows, turn buzzes, off-route buzzing, arrival
  try {
    const arrived = await updateNavigation(locations[locations.length - 1]);
    if (arrived) await stopRecordingOnly(); // keep nav state so the screen can show "Arrived"
  } catch (e) {
    console.warn('navigation update failed', e);
  }

  // game mode: play a signal if it's time (works with the phone locked – this runs on every GPS update)
  try {
    await tickGame();
  } catch (e) {
    console.warn('game tick failed', e);
  }

}

export async function stopRecordingOnly() {
  await setMeta('simActive', '');
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  }
  await endTrack();
}

export async function requestLocationPermissions() {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') return { ok: false, reason: 'Location permission denied' };
  const bg = await Location.requestBackgroundPermissionsAsync();
  if (bg.status !== 'granted') {
    return {
      ok: false,
      reason: 'Background location not allowed. Set Settings > Derivator > Location to "Always".',
    };
  }
  return { ok: true };
}

export async function startTracking() {
  await loadPrefs();

  // Test tools → Joystick: no real GPS, positions come from the joystick (sim.js → handleLocations)
  if (isJoystick()) {
    await startTrack(0);
    await setMeta('simActive', '1');
    return { ok: true };
  }

  const perm = await requestLocationPermissions();
  if (!perm.ok) return perm;

  await startTrack(0);

  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    accuracy: Location.Accuracy.BestForNavigation,
    distanceInterval: 5, // meters between updates
    activityType: Location.ActivityType.Fitness,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true, // blue pill in the status bar
  });
  return { ok: true };
}

export async function stopTracking() {
  await stopRecordingOnly();
  await clearNavigation();
}

export async function isTracking() {
  if ((await getMeta('simActive', '')) === '1') return true;
  return Location.hasStartedLocationUpdatesAsync(LOCATION_TASK);
}
