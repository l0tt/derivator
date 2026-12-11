// Game mode engine. The games are data (GAMES in config.js); the rules are in the paper zine.
//
// State lives in SQLite meta ('game') so the background location task – which keeps running
// with the phone locked – can play signals even when the screen is off:
//   game = { id, startedAt, nextSignalAt, lastSignal: {id,label,at} | null, count, endedAt? }
//
// tickGame() is called on every GPS update (tracking.js) and every second while GameScreen is open.
import { GAMES, FAST_GAP_SEC, BRACELET_DEFAULT_INTENSITY } from './config';
import { getMeta, setMeta } from './db';
import { canSignal, sendCommand } from './ble';
import { buzzBraceletPattern } from './alert';
import { getPrefs, loadPrefs } from './prefs';

export const getGameDef = (id) => GAMES.find((g) => g.id === id) || null;

export async function getGame() {
  const raw = await getMeta('game', '');
  return raw ? JSON.parse(raw) : null;
}
const saveGame = (g) => setMeta('game', JSON.stringify(g));

/** Random gap in ms. Pure – exported for tests. */
export function nextGapMs(def, fast = false, rnd = Math.random) {
  const [min, max] = fast
    ? [FAST_GAP_SEC.min * 1000, FAST_GAP_SEC.max * 1000]
    : [def.minGapMin * 60000, def.maxGapMin * 60000];
  return min + rnd() * (max - min);
}

/** Random signal, never the same as the previous one. Pure – exported for tests. */
export function pickSignal(def, lastId, rnd = Math.random) {
  const options = def.signals.length > 1 ? def.signals.filter((s) => s.id !== lastId) : def.signals;
  return options[Math.floor(rnd() * options.length)];
}

/** Start a game (recording is started separately by App.js via startTracking). */
export async function beginGame(id) {
  const def = getGameDef(id);
  if (!def) throw new Error(`Unknown game ${id}`);
  await loadPrefs();
  const now = Date.now();
  const game = { id, startedAt: now, nextSignalAt: now + nextGapMs(def, getPrefs().fastGame), lastSignal: null, count: 0 };
  await saveGame(game);
  return game;
}

/** Stop: keep the result for the end screen. */
export async function endGame() {
  const g = await getGame();
  if (g && !g.endedAt) await saveGame({ ...g, endedAt: Date.now() });
}

export const clearGame = () => setMeta('game', '');

/** Play the signal on the bracelet (or fake panel); the phone vibrates if neither is there. */
export async function playSignal(signal) {
  let ok = false;
  if (canSignal()) ok = await sendCommand(signal.pattern, BRACELET_DEFAULT_INTENSITY, 1);
  if (!ok) await buzzBraceletPattern(signal.pattern, signal.label);
}

let ticking = false;
/** Play a signal if it's time. Safe to call often. */
export async function tickGame() {
  if (ticking) return;
  ticking = true;
  try {
    const g = await getGame();
    if (!g || g.endedAt || Date.now() < g.nextSignalAt) return;
    const def = getGameDef(g.id);
    if (!def) return;
    await loadPrefs();
    const signal = pickSignal(def, g.lastSignal?.id);
    // save first, so a second caller (task + screen timer) can't play the same signal twice
    await saveGame({
      ...g,
      count: g.count + 1,
      lastSignal: { id: signal.id, label: signal.label, at: Date.now() },
      nextSignalAt: Date.now() + nextGapMs(def, getPrefs().fastGame),
    });
    await playSignal(signal);
  } finally {
    ticking = false;
  }
}
