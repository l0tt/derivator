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
  getSettings,
} from './db';
import { buzz } from './alert';
import { maybeAutoSync } from './sync';

// Ignore fixes worse than this (meters) – avoids GPS jumps inflating distance.
const MAX_ACCURACY_M = 50;

function haversine(a, b) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// IMPORTANT: defineTask must run at module load (this file is imported in index.js),
// because iOS can relaunch the app in the background just to deliver locations.
TaskManager.defineTask(LOCATION_TASK, async ({ data, error }) => {
  if (error) {
    console.warn('location task error', error);
    return;
  }
  const locations = (data?.locations || []).filter(
    (l) => l.coords.accuracy == null || l.coords.accuracy <= MAX_ACCURACY_M
  );
  if (!locations.length) return;

  const track = await getActiveTrack();
  if (!track) return;

  // distance + app-side vibration ("every N meters")
  let prev = await getLastPoint(track.id);
  let distance = track.distance_m;
  for (const l of locations) {
    const cur = { lat: l.coords.latitude, lon: l.coords.longitude };
    if (prev) distance += haversine(prev, cur);
    prev = cur;
  }
  await insertPoints(track.id, locations);

  const { vibrateEveryMeters } = await getSettings();
  const step = Number(vibrateEveryMeters) || 0;
  let nextBuzz = track.next_buzz_m;
  if (step > 0 && nextBuzz > 0 && distance >= nextBuzz) {
    const km = (distance / 1000).toFixed(1);
    await buzz('success', `${km} km recorded`);
    while (nextBuzz <= distance) nextBuzz += step;
  }
  await updateTrackProgress(track.id, distance, nextBuzz);

  await maybeAutoSync();
});

export async function requestLocationPermissions() {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') return { ok: false, reason: 'Location permission denied' };
  const bg = await Location.requestBackgroundPermissionsAsync();
  if (bg.status !== 'granted') {
    return {
      ok: false,
      reason: 'Background location not allowed. Set Settings > PiTrack > Location to "Always".',
    };
  }
  return { ok: true };
}

export async function startTracking() {
  const perm = await requestLocationPermissions();
  if (!perm.ok) return perm;

  const { vibrateEveryMeters } = await getSettings();
  await startTrack(vibrateEveryMeters);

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
  if (await isTracking()) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  }
  await endTrack();
}

export async function isTracking() {
  return Location.hasStartedLocationUpdatesAsync(LOCATION_TASK);
}
