// Navigation: destination search + route (OpenRouteService) + "which arrow now?".
import { ORS_API_KEY, ORS_PROFILE, NAV } from './config';
import { cumulative, haversine, projectOnSegment } from './geo';

// OpenRouteService moved to api.heigit.org (the old api.openrouteservice.org answers 410 since Nov 2026)
const ORS_ROUTE = 'https://api.heigit.org/openrouteservice';
const ORS_GEOCODE = 'https://api.heigit.org/pelias/v1';

export const hasOrsKey = () => !!ORS_API_KEY;

function headers() {
  if (!ORS_API_KEY) {
    throw new Error('No OpenRouteService key. Add EXPO_PUBLIC_ORS_KEY to .env.local and rebuild.');
  }
  return { Authorization: ORS_API_KEY, 'Content-Type': 'application/json' };
}

async function orsFetch(url, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    if (!res.ok) {
      let msg = `OpenRouteService error ${res.status}`;
      try {
        const body = await res.json();
        msg = body?.error?.message || body?.error || msg;
      } catch {}
      if (res.status === 401 || res.status === 403) msg = 'OpenRouteService key is invalid.';
      if (res.status === 410) msg = 'OpenRouteService address is outdated – update the app.';
      if (res.status === 429) msg = 'Too many requests to OpenRouteService – try again in a minute.';
      throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
    }
    return await res.json();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('No connection to OpenRouteService.');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** Search places/addresses near a point. Returns [{ label, lat, lon }]. */
export async function searchPlaces(text, near) {
  const q = new URLSearchParams({ text, size: '6' });
  if (near) {
    q.set('focus.point.lat', String(near.lat));
    q.set('focus.point.lon', String(near.lon));
  }
  const data = await orsFetch(`${ORS_GEOCODE}/search?${q}`, { headers: headers() });
  return (data.features || []).map((f) => ({
    label: f.properties.label,
    lat: f.geometry.coordinates[1],
    lon: f.geometry.coordinates[0],
  }));
}

/**
 * Suggestions while typing (Pelias autocomplete). Call it debounced – the API asks
 * for throttling. Pass an AbortSignal to cancel outdated requests.
 */
export async function autocompletePlaces(text, near, signal) {
  const q = new URLSearchParams({ text, size: '6' });
  if (near) {
    q.set('focus.point.lat', String(near.lat));
    q.set('focus.point.lon', String(near.lon));
  }
  const res = await fetch(`${ORS_GEOCODE}/autocomplete?${q}`, { headers: headers(), signal });
  if (!res.ok) throw new Error(`Suggestions failed (${res.status})`);
  const data = await res.json();
  return (data.features || []).map((f) => ({
    label: f.properties.label,
    lat: f.geometry.coordinates[1],
    lon: f.geometry.coordinates[0],
  }));
}

/** Route from → to. Returns { coords, cum, steps, distance, duration }. */
export async function fetchRoute(from, to) {
  const data = await orsFetch(`${ORS_ROUTE}/v2/directions/${ORS_PROFILE}/geojson`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({
      coordinates: [[from.lon, from.lat], [to.lon, to.lat]],
      instructions: true,
      units: 'm',
    }),
  });
  const feature = data.features?.[0];
  if (!feature) throw new Error('No route found.');
  const coords = feature.geometry.coordinates.map(([lon, lat]) => ({ lat, lon }));
  const steps = (feature.properties.segments || []).flatMap((s) =>
    (s.steps || []).map((st) => ({ type: st.type, wp: st.way_points[0], name: st.name || '' }))
  );
  return {
    coords,
    cum: cumulative(coords),
    steps,
    distance: feature.properties.summary?.distance ?? 0,
    duration: feature.properties.summary?.duration ?? 0,
  };
}

// OpenRouteService instruction types → arrow
// 0 left, 1 right, 2 sharp left, 3 sharp right, 4 slight left, 5 slight right, 6 straight,
// 7 enter roundabout, 8 exit roundabout, 9 U-turn, 10 goal, 11 depart, 12 keep left, 13 keep right
const LEFT = new Set([0, 2, 4, 12]);
const RIGHT = new Set([1, 3, 5, 13]);
export function arrowForType(type) {
  if (LEFT.has(type)) return 'left';
  if (RIGHT.has(type)) return 'right';
  if (type === 9) return 'uturn';
  return 'straight';
}

/**
 * Where am I on the route, and what should the arrow show?
 * @param route    from fetchRoute
 * @param pos      { lat, lon }
 * @param lastSeg  segment index from the previous update (keeps us moving forward on loops)
 * @returns { arrow: 'left'|'right'|'uturn'|'straight'|'arrived', distToTurn, remaining,
 *            offRoute, offRouteM, seg, cueId, target }   target = next turn point (or destination)
 */
export function computeProgress(route, pos, lastSeg = 0) {
  const { coords, cum, steps } = route;
  const total = cum[cum.length - 1];

  // nearest segment, searching forward from where we were (a little back for GPS jitter)
  const from = Math.max(0, lastSeg - 3);
  let best = { dist: Infinity, seg: from, t: 0 };
  for (let i = from; i < coords.length - 1; i++) {
    const { dist, t } = projectOnSegment(pos, coords[i], coords[i + 1]);
    if (dist < best.dist) best = { dist, seg: i, t };
  }
  if (coords.length === 1) best = { dist: haversine(pos, coords[0]), seg: 0, t: 0 };

  const segLen = (cum[best.seg + 1] ?? cum[best.seg]) - cum[best.seg];
  const along = cum[best.seg] + best.t * segLen;
  const remaining = Math.max(0, total - along);
  const toGoal = haversine(pos, coords[coords.length - 1]);

  // next maneuver ahead of us (skip "depart" and plain "straight" steps)
  const next = steps.find(
    (s, i) => i > 0 && cum[s.wp] > along + 1 && s.type !== 6 && s.type !== 11
  );

  // where the compass arrow points: the next turn point (the turn itself is signalled by the buzz),
  // or the destination when there is no turn left
  const goal = coords[coords.length - 1];
  const target = next && next.type !== 10 ? coords[next.wp] : goal;
  const base = { remaining, offRouteM: best.dist, offRoute: best.dist > NAV.offRouteMeters, seg: best.seg, target };

  if (remaining <= NAV.arriveMeters || toGoal <= NAV.arriveMeters) {
    return { ...base, arrow: 'arrived', distToTurn: 0, cueId: 'arrived' };
  }
  if (!next || next.type === 10) {
    return { ...base, arrow: 'straight', distToTurn: remaining, cueId: null };
  }

  const distToTurn = cum[next.wp] - along;
  const turnArrow = arrowForType(next.type);
  if (distToTurn <= NAV.turnZoneMeters && turnArrow !== 'straight') {
    return { ...base, arrow: turnArrow, distToTurn, cueId: `turn-${next.wp}` };
  }
  return { ...base, arrow: 'straight', distToTurn, cueId: null };
}
