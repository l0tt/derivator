// How you play + hidden test tools. Saved on the phone (SQLite meta), kept in memory for fast reads.
//
//   playMode     'bracelet' | 'phone'   – signals on the bracelet, or phone vibration + volume-up marks
//   location     'gps' | 'joystick'     – test tool: fake position from the on-screen joystick
//   fakeBracelet true | false           – test tool: show bracelet commands on screen + virtual button
//   fastGame     true | false           – test tool: game signals every 10–30 s instead of minutes
//   dev          true | false           – test tool: show route data + game debug info
//   footerOpen   true | false           – status panel at the bottom of Home open/closed
import { getMeta, setMeta } from './db';

const DEFAULTS = { playMode: null, location: 'gps', fakeBracelet: false, fastGame: false, dev: false, footerOpen: true };
let prefs = { ...DEFAULTS };
let loaded = null;
const listeners = new Set();

/** Load once (also called from the background location task, which may run without the UI). */
export function loadPrefs() {
  loaded ||= (async () => {
    const raw = await getMeta('prefs', '');
    try {
      prefs = { ...DEFAULTS, ...(raw ? JSON.parse(raw) : {}) };
    } catch {
      prefs = { ...DEFAULTS };
    }
    emit();
    return prefs;
  })();
  return loaded;
}

/** Current values (synchronous – call loadPrefs() once at start). */
export const getPrefs = () => prefs;

export async function setPrefs(patch) {
  await loadPrefs();
  prefs = { ...prefs, ...patch };
  await setMeta('prefs', JSON.stringify(prefs));
  emit();
}

export function subscribePrefs(fn) {
  listeners.add(fn);
  fn(prefs);
  return () => listeners.delete(fn);
}

function emit() {
  for (const fn of listeners) fn(prefs);
}

export const isPhoneOnly = () => prefs.playMode === 'phone';
export const isJoystick = () => prefs.location === 'joystick';
