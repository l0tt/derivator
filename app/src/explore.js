// Explored map ("fog of war"). Built and stored on the phone only.
// Every GPS point uncovers its zoom-20 grid cell (~23 m in Germany, see savecode.js).
// Between two consecutive points the line is filled in, so walking fast leaves no gaps.
import { lonLatToCell, cellsAreaM2 } from './savecode';
import { haversine } from './geo';
import { insertCells, getAllCells, getAllTracks, getPointsForTrack, getAllMarkers, getMarkersForTrack, getMeta, setMeta } from './db';

const STEP_M = 8;      // sample the line between two points every 8 m (cells are ≥ 20 m)
const MAX_GAP_M = 200; // farther apart → GPS jump or a pause, don't draw a line across it

/** Cells between a and b ({lat, lon}), including both ends. */
export function cellsForSegment(a, b) {
  if (!a) return [lonLatToCell(b.lat, b.lon)];
  const d = haversine(a, b);
  if (d > MAX_GAP_M) return [lonLatToCell(b.lat, b.lon)];
  const steps = Math.max(1, Math.ceil(d / STEP_M));
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    out.push(lonLatToCell(a.lat + (b.lat - a.lat) * t, a.lon + (b.lon - a.lon) * t));
  }
  return out;
}

/** Cells for a list of points in walking order. prev = the point before the first one (or null). */
export function cellsForPath(points, prev = null) {
  const out = [];
  let last = prev;
  for (const p of points) {
    out.push(...cellsForSegment(last, p));
    last = p;
  }
  return out;
}

/** Add new GPS points to the explored map. */
export async function addExplored(points, prev = null) {
  await insertCells(cellsForPath(points, prev));
}

/** One-time: build the map from routes recorded before this feature existed. */
export async function backfillExplored() {
  if ((await getMeta('cellsBackfilled')) === '1') return;
  for (const t of await getAllTracks()) {
    const pts = await getPointsForTrack(t.id);
    await insertCells(cellsForPath(pts), t.started_at);
  }
  await setMeta('cellsBackfilled', '1');
}

/** Only one walk (route or game): its cells + its markers. Same shape as getExplored(). */
export async function getExploredForTrack(trackId) {
  const seen = new Set();
  const cells = [];
  for (const c of cellsForPath(await getPointsForTrack(trackId))) {
    const k = c[0] + ',' + c[1];
    if (!seen.has(k)) { seen.add(k); cells.push(c); }
  }
  const markers = (await getMarkersForTrack(trackId)).map((m) => ({ lat: m.lat, lon: m.lon }));
  return { cells, markers, count: cells.length, km2: cellsAreaM2(cells) / 1e6 };
}

/** { cells: [[x, y]], markers: [{ lat, lon }], count, km2 } */
export async function getExplored() {
  await backfillExplored();
  const cells = await getAllCells();
  const markers = (await getAllMarkers()).map((m) => ({ lat: m.lat, lon: m.lon }));
  return { cells, markers, count: cells.length, km2: cellsAreaM2(cells) / 1e6 };
}
