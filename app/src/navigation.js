// Active navigation, persisted in SQLite so the background location task
// (which may run without the UI) and the screen share the same state.
import { getMeta, setMeta } from './db';
import { computeProgress, fetchRoute } from './nav';
import { NAV, NAV_CUE_PATTERN, BRACELET_DEFAULT_INTENSITY } from './config';
import { buzz } from './alert';
import { isConnected, sendCommand } from './ble';

// navRoute = { dest: {label, lat, lon}, route }   – written when the route changes
// navState = { seg, lastCue, lastRerouteAt, arrow, distToTurn, remaining, offRoute, rerouting, updatedAt }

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
    seg: 0, lastCue: null, lastRerouteAt: 0,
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
 *   otherwise          → vibrate the phone (dev mode, or bracelet briefly out of range)
 */
export async function deliverCue(dir, distToTurn = 0) {
  const pattern = NAV_CUE_PATTERN[dir];
  if (pattern && isConnected()) {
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
  const state = (await getNavState()) || { seg: 0, lastCue: null, lastRerouteAt: 0 };
  if (state.arrow === 'arrived' || state.arrow === 'stopped') return true;

  const pos = { lat: location.coords.latitude, lon: location.coords.longitude };
  let p = computeProgress(nav.route, pos, state.seg);

  // off the route → fetch a new one from here (rate-limited; skip on poor GPS)
  const accurate = (location.coords.accuracy ?? 0) <= 25;
  if (p.offRoute && accurate && Date.now() - (state.lastRerouteAt || 0) > NAV.rerouteCooldownMs) {
    state.lastRerouteAt = Date.now();
    await saveNavState({ ...state, ...p, rerouting: true });
    try {
      const route = await fetchRoute(pos, nav.dest);
      await setMeta('navRoute', JSON.stringify({ dest: nav.dest, route }));
      nav.route = route;
      state.lastCue = null;
      p = computeProgress(route, pos, 0);
      await buzz('tap', 'New route');
    } catch (e) {
      console.warn('reroute failed', e.message);
    }
  }

  // one buzz per maneuver (and once on arrival)
  if (p.cueId && p.cueId !== state.lastCue) {
    await deliverCue(p.arrow, p.distToTurn);
    state.lastCue = p.cueId;
  }

  await saveNavState({
    seg: p.seg, lastCue: state.lastCue, lastRerouteAt: state.lastRerouteAt,
    arrow: p.arrow, distToTurn: p.distToTurn, remaining: p.remaining,
    offRoute: p.offRoute, rerouting: false,
  });
  return p.arrow === 'arrived';
}
