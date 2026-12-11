// Active navigation, persisted in SQLite so the background location task
// (which may run without the UI) and the screen share the same state.
import { getMeta, setMeta } from './db';
import { computeProgress } from './nav';
import { NAV, NAV_CUE_PATTERN, BRACELET_DEFAULT_INTENSITY } from './config';
import { buzz } from './alert';
import { canSignal, sendCommand } from './ble';

// navRoute = { dest: {label, lat, lon}, route }   – written when the route changes
// navState = { seg, lastCue, lastOffBuzzAt, arrow, distToTurn, remaining, offRoute, updatedAt }

export async function getNavRoute() {
  const raw = await getMeta('navRoute', '');
  return raw ? JSON.parse(raw) : null;
}

export async function getNavState() {
  const raw = await getMeta('navState', '');
  return raw ? JSON.parse(raw) : null;
}

async function saveNavState(state) {
  await setMeta('navState', JSON.stringify({ ...state, updatedAt: Date.now() }));
}

export async function setNavigation(dest, route) {
  await setMeta('navRoute', JSON.stringify({ dest, route }));
  await saveNavState({
    seg: 0, lastCue: null, lastOffBuzzAt: 0,
    arrow: 'straight', distToTurn: route.distance, remaining: route.distance, offRoute: false,
  });
}

/** Navigation stopped by the user: keep it so the end screen (and route data) can be shown. */
export async function markNavigationStopped() {
  const state = (await getNavState()) || {};
  await saveNavState({ ...state, arrow: 'stopped' });
}

export async function clearNavigation() {
  await setMeta('navRoute', '');
  await setMeta('navState', '');
}

const PHONE_CUE = {
  left: ['left', () => 'Turn left'],    // 1 pulse
  right: ['right', () => 'Turn right'], // 2 pulses
  uturn: ['warning', () => 'Turn around'],
  arrived: ['success', () => 'You have arrived'],
};

/**
 * Deliver a navigation cue:
 *   bracelet connected → send the pattern byte (NAV_CUE_PATTERN in config.js) to the Pico
 *   otherwise          → vibrate the phone (Phone only, or bracelet briefly out of range)
 */
/** "You left the path": triple-fast pattern 3× on the bracelet, or strong phone vibrations. */
export async function deliverOffRoute() {
  if (canSignal() && (await sendCommand(NAV_CUE_PATTERN.offroute, 100, 3))) return;
  await buzz('alert', 'Off the path – go back');
  await buzz('alert', 'Off the path – go back');
}

export async function deliverCue(dir, distToTurn = 0) {
  const pattern = NAV_CUE_PATTERN[dir];
  if (pattern && canSignal()) {
    const ok = await sendCommand(pattern, BRACELET_DEFAULT_INTENSITY, 1);
    if (ok) return 'bracelet';
  }
  const cue = PHONE_CUE[dir];
  if (cue) await buzz(cue[0], cue[1](distToTurn));
  return 'phone';
}

/**
 * Called for every new GPS fix (from the background task).
 * Returns true when the destination was reached.
 */
export async function updateNavigation(location) {
  const nav = await getNavRoute();
  if (!nav) return false;
  const state = (await getNavState()) || { seg: 0, lastCue: null, lastOffBuzzAt: 0 };
  if (state.arrow === 'arrived' || state.arrow === 'stopped') return true;

  const pos = { lat: location.coords.latitude, lon: location.coords.longitude };
  let p = computeProgress(nav.route, pos, state.seg);

  // off the route (> NAV.offRouteMeters): no new route – just buzz a lot, again every
  // NAV.offRouteRepeatMs until you're back. Poor GPS fixes don't count (they jump around).
  const accurate = (location.coords.accuracy ?? 0) <= 25;
  if (p.offRoute && accurate && Date.now() - (state.lastOffBuzzAt || 0) > NAV.offRouteRepeatMs) {
    state.lastOffBuzzAt = Date.now();
    await deliverOffRoute();
  }
  if (!p.offRoute) state.lastOffBuzzAt = 0; // back on the path → next time buzz immediately

  // one buzz per maneuver (and once on arrival)
  if (p.cueId && p.cueId !== state.lastCue) {
    await deliverCue(p.arrow, p.distToTurn);
    state.lastCue = p.cueId;
  }

  await saveNavState({
    seg: p.seg, lastCue: state.lastCue, lastOffBuzzAt: state.lastOffBuzzAt,
    arrow: p.arrow, distToTurn: p.distToTurn, remaining: p.remaining,
    offRoute: p.offRoute,
    pos, target: p.target, // for the compass arrow on the screen
  });
  return p.arrow === 'arrived';
}
