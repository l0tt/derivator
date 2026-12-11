import * as SQLite from 'expo-sqlite';
import { DEFAULT_SETTINGS } from './config';

let dbPromise = null;

// One shared connection. Also used by the background location task,
// which can run after iOS relaunches the app in the background.
export function getDb() {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('derivator.db');
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS tracks (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          started_at INTEGER NOT NULL,
          ended_at INTEGER,
          distance_m REAL NOT NULL DEFAULT 0,
          next_buzz_m REAL NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS points (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          track_id INTEGER NOT NULL,
          ts INTEGER NOT NULL,
          lat REAL NOT NULL,
          lon REAL NOT NULL,
          alt REAL,
          accuracy REAL,
          speed REAL,
          heading REAL,
          synced INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS idx_points_synced ON points(synced, id);
        CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
        -- explored map ("fog of war"): zoom-20 grid cells, see savecode.js
        CREATE TABLE IF NOT EXISTS cells (
          x INTEGER NOT NULL,
          y INTEGER NOT NULL,
          first_ts INTEGER NOT NULL,
          PRIMARY KEY (x, y)
        ) WITHOUT ROWID;
        -- places saved with the bracelet button (red dots)
        CREATE TABLE IF NOT EXISTS markers (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          ts INTEGER NOT NULL,
          lat REAL NOT NULL,
          lon REAL NOT NULL,
          track_id INTEGER
        );
      `);
      return db;
    })();
  }
  return dbPromise;
}

// ---------- settings / meta ----------
// SQLite allows only one transaction at a time on a connection. GPS updates, the joystick and the
// screen can write at the same moment → queue transactions so they run one after another.
let txQueue = Promise.resolve();
function inTransaction(db, fn) {
  const run = txQueue.then(() => db.withTransactionAsync(fn));
  txQueue = run.catch(() => {});
  return run;
}

export async function getMeta(key, fallback = null) {
  const db = await getDb();
  const row = await db.getFirstAsync('SELECT value FROM meta WHERE key = ?', key);
  return row ? row.value : fallback;
}

export async function setMeta(key, value) {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    String(value)
  );
}

export async function getSettings() {
  const out = {};
  for (const [k, def] of Object.entries(DEFAULT_SETTINGS)) {
    out[k] = await getMeta(`setting.${k}`, def);
  }
  return out;
}

export async function saveSettings(settings) {
  for (const k of Object.keys(DEFAULT_SETTINGS)) {
    if (settings[k] !== undefined) await setMeta(`setting.${k}`, settings[k]);
  }
}

// ---------- tracks ----------
export async function startTrack(vibrateEveryMeters) {
  const db = await getDb();
  const step = Number(vibrateEveryMeters) || 0;
  const res = await db.runAsync(
    'INSERT INTO tracks (started_at, next_buzz_m) VALUES (?, ?)',
    Date.now(),
    step
  );
  await setMeta('activeTrackId', res.lastInsertRowId);
  return res.lastInsertRowId;
}

export async function endTrack() {
  const db = await getDb();
  const id = await getMeta('activeTrackId');
  if (id) {
    await db.runAsync('UPDATE tracks SET ended_at = ? WHERE id = ?', Date.now(), Number(id));
  }
  await setMeta('activeTrackId', '');
}

export async function getActiveTrack() {
  const id = await getMeta('activeTrackId');
  if (!id) return null;
  const db = await getDb();
  return db.getFirstAsync('SELECT * FROM tracks WHERE id = ?', Number(id));
}

export async function getLastFinishedTrack() {
  const db = await getDb();
  return db.getFirstAsync(
    'SELECT * FROM tracks WHERE ended_at IS NOT NULL ORDER BY id DESC LIMIT 1'
  );
}

export async function updateTrackProgress(trackId, distance, nextBuzz) {
  const db = await getDb();
  await db.runAsync(
    'UPDATE tracks SET distance_m = ?, next_buzz_m = ? WHERE id = ?',
    distance,
    nextBuzz,
    trackId
  );
}

// ---------- points ----------
export async function getLastPoint(trackId) {
  const db = await getDb();
  return db.getFirstAsync(
    'SELECT lat, lon FROM points WHERE track_id = ? ORDER BY id DESC LIMIT 1',
    trackId
  );
}

export async function insertPoints(trackId, locations) {
  const db = await getDb();
  await inTransaction(db, async () => {
    for (const l of locations) {
      const c = l.coords;
      await db.runAsync(
        `INSERT INTO points (track_id, ts, lat, lon, alt, accuracy, speed, heading)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        trackId,
        Math.round(l.timestamp),
        c.latitude,
        c.longitude,
        c.altitude ?? null,
        c.accuracy ?? null,
        c.speed ?? null,
        c.heading ?? null
      );
    }
  });
}

export async function getUnsyncedPoints(limit) {
  const db = await getDb();
  return db.getAllAsync('SELECT * FROM points WHERE synced = 0 ORDER BY id LIMIT ?', limit);
}

export async function markSynced(ids) {
  if (!ids.length) return;
  const db = await getDb();
  const placeholders = ids.map(() => '?').join(',');
  await db.runAsync(`UPDATE points SET synced = 1 WHERE id IN (${placeholders})`, ...ids);
}

/** All points of one recording, in order. */
export async function getPointsForTrack(trackId) {
  const db = await getDb();
  return db.getAllAsync('SELECT * FROM points WHERE track_id = ? ORDER BY ts, id', trackId);
}

/** Most recent recording that has at least one point (finished or still running). */
export async function getLatestTrackWithPoints() {
  const db = await getDb();
  return db.getFirstAsync(
    `SELECT t.* FROM tracks t WHERE EXISTS (SELECT 1 FROM points p WHERE p.track_id = t.id)
     ORDER BY t.id DESC LIMIT 1`
  );
}

export async function getStats() {
  const db = await getDb();
  const total = await db.getFirstAsync('SELECT COUNT(*) AS n FROM points');
  const unsynced = await db.getFirstAsync('SELECT COUNT(*) AS n FROM points WHERE synced = 0');
  const tracks = await db.getFirstAsync('SELECT COUNT(*) AS n FROM tracks');
  return { totalPoints: total.n, unsyncedPoints: unsynced.n, tracks: tracks.n };
}

// ---------- explored map (cells) ----------
/** cells: array of [x, y]. Already known cells are ignored. */
export async function insertCells(cells, ts = Date.now()) {
  if (!cells.length) return;
  const db = await getDb();
  await inTransaction(db, async () => {
    for (const [x, y] of cells) {
      await db.runAsync('INSERT OR IGNORE INTO cells (x, y, first_ts) VALUES (?, ?, ?)', x, y, ts);
    }
  });
}

/** All explored cells as [x, y]. */
export async function getAllCells() {
  const db = await getDb();
  const rows = await db.getAllAsync('SELECT x, y FROM cells');
  return rows.map((r) => [r.x, r.y]);
}

export async function getLastPointWithTime(trackId) {
  const db = await getDb();
  return db.getFirstAsync(
    'SELECT lat, lon, ts FROM points WHERE track_id = ? ORDER BY id DESC LIMIT 1',
    trackId
  );
}

// ---------- markers (bracelet button) ----------
export async function insertMarker({ ts, lat, lon, trackId }) {
  const db = await getDb();
  await db.runAsync('INSERT INTO markers (ts, lat, lon, track_id) VALUES (?, ?, ?, ?)', ts, lat, lon, trackId);
}

/** All markers, oldest first: [{ id, ts, lat, lon, track_id }] */
export async function getAllMarkers() {
  const db = await getDb();
  return db.getAllAsync('SELECT * FROM markers ORDER BY ts, id');
}

export async function getMarkersForTrack(trackId) {
  const db = await getDb();
  return db.getAllAsync('SELECT * FROM markers WHERE track_id = ? ORDER BY ts, id', trackId);
}

export async function getAllTracks() {
  const db = await getDb();
  return db.getAllAsync('SELECT * FROM tracks ORDER BY id');
}
