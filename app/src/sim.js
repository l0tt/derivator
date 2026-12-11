// Joystick walk (Test tools → Location = Joystick): a fake position the app treats like real GPS.
// The joystick calls simStep(); the fix it returns goes through tracking.handleLocations(),
// so off-route buzzing, cues, the fog map, games and markers behave exactly as when walking.
import * as Location from 'expo-location';
import { getMeta, setMeta } from './db';
import { projectOnSegment, bearing as bearingOf } from './geo';

const FALLBACK = { lat: 52.5219, lon: 13.4132 }; // Berlin Alexanderplatz, if there's no GPS at all
const M_PER_DEG = 111320;

let pos = null; // { lat, lon, heading }

/** Current fake position. First call: last real GPS position (or the fallback). */
export async function getSimPos() {
  if (pos) return pos;
  const raw = await getMeta('sim', '');
  if (raw) {
    pos = JSON.parse(raw);
    return pos;
  }
  return resetSimToGps();
}

/** Put the fake position back where the phone really is. */
export async function resetSimToGps() {
  let p = FALLBACK;
  try {
    const l = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60000 });
    if (l) p = { lat: l.coords.latitude, lon: l.coords.longitude };
  } catch {}
  return setSimPos({ ...p, heading: 0 });
}

export async function setSimPos(p) {
  pos = { heading: 0, ...p };
  await setMeta('sim', JSON.stringify(pos));
  return pos;
}

/** Move `m` meters towards compass `bearing` (degrees). Pure – exported for tests. */
export function move(p, bearing, m) {
  const b = (bearing * Math.PI) / 180;
  return {
    lat: p.lat + (m * Math.cos(b)) / M_PER_DEG,
    lon: p.lon + (m * Math.sin(b)) / (M_PER_DEG * Math.cos((p.lat * Math.PI) / 180)),
    heading: ((bearing % 360) + 360) % 360,
  };
}

/**
 * One step along a route polyline (route from nav.fetchRoute: { coords, cum }).
 * dir = +1 forward, -1 back. Starts from the closest point on the route. Pure – exported for tests.
 */
export function stepAlongRoute(route, p, m, dir = 1) {
  const { coords, cum } = route;
  if (coords.length < 2) return move(p, 0, m * dir);
  let best = { dist: Infinity, seg: 0, t: 0 };
  for (let i = 0; i < coords.length - 1; i++) {
    const r = projectOnSegment(p, coords[i], coords[i + 1]);
    if (r.dist < best.dist) best = { ...r, seg: i };
  }
  const total = cum[cum.length - 1];
  const along = cum[best.seg] + best.t * (cum[best.seg + 1] - cum[best.seg]);
  const target = Math.max(0, Math.min(total, along + m * dir));
  let i = 0;
  while (i < coords.length - 2 && cum[i + 1] < target) i++;
  const len = cum[i + 1] - cum[i] || 1;
  const t = (target - cum[i]) / len;
  const a = coords[i], b = coords[i + 1];
  const heading = bearingOf(a, b) + (dir < 0 ? 180 : 0);
  return {
    lat: a.lat + (b.lat - a.lat) * t,
    lon: a.lon + (b.lon - a.lon) * t,
    heading: ((heading % 360) + 360) % 360,
  };
}

/**
 * Joystick step. dir: 'up' | 'down' | 'left' | 'right'.
 *   with a route: ↑/↓ walk along the route, ←/→ step sideways (to test going off route)
 *   without:      ↑ north, ↓ south, ← west, → east
 * Returns a location object shaped like expo-location's, for handleLocations().
 */
export async function simStep(dir, meters, route = null) {
  const p = await getSimPos();
  let next;
  if (route && (dir === 'up' || dir === 'down')) {
    next = stepAlongRoute(route, p, meters, dir === 'up' ? 1 : -1);
  } else if (route) {
    const side = dir === 'left' ? -90 : 90;
    next = { ...move(p, p.heading + side, meters), heading: p.heading };
  } else {
    next = move(p, { up: 0, right: 90, down: 180, left: 270 }[dir], meters);
  }
  await setSimPos(next);
  return {
    coords: { latitude: next.lat, longitude: next.lon, accuracy: 5, altitude: null, speed: 1.4, heading: next.heading },
    timestamp: Date.now(),
  };
}
