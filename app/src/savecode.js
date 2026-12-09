// PiTrack save code, version 1.
// KEEP IDENTICAL: webapp/savecode.js (website) and app/src/savecode.js (phone).
//
// The explored map is a set of grid cells: Web-Mercator tiles at zoom 20
// (~38 m wide at the equator, ~23 m in Germany). A cell is an integer pair [x, y].
//
// Binary layout (every number is an unsigned varint):
//   version(=1) count  [minX minY rowCount  { dy runCount { dx len-1 }* }* ]
//   rows sorted by y, runs = horizontal stretches of neighbouring cells.
//   dy is relative to the previous row (first row: to minY),
//   dx is relative to the end of the previous run in that row (first run: to minX).
//
// QR frames (plain text, one per QR code):
//   PT1:<saveId>:<i>/<n>:<base64url chunk>      i = 1..n
// saveId = hash of the whole payload, so frames of two different saves never mix.

export const CELL_ZOOM = 20;
export const FRAME_PREFIX = 'PT1';
export const FRAME_CHARS = 500; // base64url characters per QR frame
const VERSION = 1;
const N = 2 ** CELL_ZOOM;
const EARTH_CIRCUMFERENCE_M = 40075016.686;

// ---------- grid ----------
export function lonLatToCell(lat, lon) {
  const latR = (Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180;
  const x = Math.floor(((lon + 180) / 360) * N);
  const y = Math.floor(((1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2) * N);
  return [Math.min(N - 1, Math.max(0, x)), Math.min(N - 1, Math.max(0, y))];
}

/** North-west corner of a cell (x, y may be fractional / one past the edge). */
export function cellToLatLon(x, y) {
  const lon = (x / N) * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / N))) * 180) / Math.PI;
  return { lat, lon };
}

/** Area of all cells in m² (cell edge shrinks with cos(latitude)). */
export function cellsAreaM2(cells) {
  let sum = 0;
  for (const [x, y] of cells) {
    const { lat } = cellToLatLon(x + 0.5, y + 0.5);
    const edge = (EARTH_CIRCUMFERENCE_M * Math.cos((lat * Math.PI) / 180)) / N;
    sum += edge * edge;
  }
  return sum;
}

// ---------- varints ----------
function writeVarint(out, n) {
  while (n >= 128) {
    out.push((n % 128) | 128);
    n = Math.floor(n / 128);
  }
  out.push(n);
}

function reader(bytes) {
  let pos = 0;
  return () => {
    let n = 0, mul = 1, b;
    do {
      if (pos >= bytes.length) throw new Error('save code is cut off');
      b = bytes[pos++];
      n += (b & 127) * mul;
      mul *= 128;
    } while (b & 128);
    return n;
  };
}

// ---------- cells <-> bytes ----------
/** cells: array of [x, y] (duplicates allowed). Returns Uint8Array. */
export function encodeCells(cells) {
  const uniq = new Map();
  for (const [x, y] of cells) uniq.set(y * N + x, [x, y]);
  const list = [...uniq.values()].sort((a, b) => a[1] - b[1] || a[0] - b[0]);

  const out = [];
  writeVarint(out, VERSION);
  writeVarint(out, list.length);
  if (!list.length) return Uint8Array.from(out);

  let minX = Infinity;
  for (const [x] of list) minX = Math.min(minX, x);
  const minY = list[0][1];

  // group into rows of runs
  const rows = [];
  for (const [x, y] of list) {
    let row = rows[rows.length - 1];
    if (!row || row.y !== y) rows.push((row = { y, runs: [] }));
    const run = row.runs[row.runs.length - 1];
    if (run && run.start + run.len === x) run.len++;
    else row.runs.push({ start: x, len: 1 });
  }

  writeVarint(out, minX);
  writeVarint(out, minY);
  writeVarint(out, rows.length);
  let prevY = minY;
  for (const row of rows) {
    writeVarint(out, row.y - prevY);
    prevY = row.y;
    writeVarint(out, row.runs.length);
    let prevEnd = minX;
    for (const run of row.runs) {
      writeVarint(out, run.start - prevEnd);
      writeVarint(out, run.len - 1);
      prevEnd = run.start + run.len;
    }
  }
  return Uint8Array.from(out);
}

/** Uint8Array → array of [x, y]. Throws on a broken or unknown save. */
export function decodeCells(bytes) {
  const next = reader(bytes);
  const version = next();
  if (version !== VERSION) throw new Error(`unknown save version ${version}`);
  const count = next();
  const cells = [];
  if (!count) return cells;
  const minX = next();
  let y = next();
  const rowCount = next();
  for (let r = 0; r < rowCount; r++) {
    y += next();
    const runCount = next();
    let x = minX;
    for (let k = 0; k < runCount; k++) {
      x += next();
      const len = next() + 1;
      for (let i = 0; i < len; i++) cells.push([x + i, y]);
      x += len;
    }
  }
  if (cells.length !== count) throw new Error('save code is damaged');
  return cells;
}

// ---------- base64url ----------
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function toBase64Url(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    if (i + 1 < bytes.length) out += B64[(n >> 6) & 63];
    if (i + 2 < bytes.length) out += B64[n & 63];
  }
  return out;
}

export function fromBase64Url(str) {
  const out = [];
  let buf = 0, bits = 0;
  for (const ch of str) {
    const v = B64.indexOf(ch);
    if (v < 0) throw new Error('save code has invalid characters');
    buf = (buf << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buf >> bits) & 255);
    }
  }
  return Uint8Array.from(out);
}

function hashId(bytes) {
  let h = 0x811c9dc5; // FNV-1a 32 bit
  for (const b of bytes) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

// ---------- QR frames ----------
/** cells → array of frame strings, one per QR code. */
export function cellsToFrames(cells, chunkChars = FRAME_CHARS) {
  const bytes = encodeCells(cells);
  const data = toBase64Url(bytes);
  const id = hashId(bytes);
  const n = Math.max(1, Math.ceil(data.length / chunkChars));
  const frames = [];
  for (let i = 0; i < n; i++) {
    frames.push(`${FRAME_PREFIX}:${id}:${i + 1}/${n}:${data.slice(i * chunkChars, (i + 1) * chunkChars)}`);
  }
  return frames;
}

/**
 * Collects scanned frames in any order.
 *   const c = new FrameCollector();
 *   c.add(text) → { ok, id, got, total, isNew }   (ok=false: not a PiTrack frame / other save)
 *   c.done()    → true once every frame is there
 *   c.cells()   → decoded cells
 */
export class FrameCollector {
  constructor() {
    this.reset();
  }

  reset() {
    this.id = null;
    this.total = 0;
    this.chunks = new Map();
  }

  add(text) {
    const m = /^PT1:([0-9a-z]+):(\d+)\/(\d+):([A-Za-z0-9_-]*)$/.exec(String(text).trim());
    if (!m) return { ok: false, reason: 'not a PiTrack code' };
    const [, id, iStr, nStr, chunk] = m;
    const i = Number(iStr), n = Number(nStr);
    if (!n || i < 1 || i > n) return { ok: false, reason: 'broken frame' };
    if (this.id && this.id !== id) return { ok: false, reason: 'frame from another save' };
    this.id = id;
    this.total = n;
    const isNew = !this.chunks.has(i);
    this.chunks.set(i, chunk);
    return { ok: true, id, got: this.chunks.size, total: n, isNew, index: i };
  }

  has(i) {
    return this.chunks.has(i);
  }

  done() {
    return this.total > 0 && this.chunks.size === this.total;
  }

  cells() {
    let data = '';
    for (let i = 1; i <= this.total; i++) data += this.chunks.get(i);
    const bytes = fromBase64Url(data);
    if (hashId(bytes) !== this.id) throw new Error('save code is damaged – scan again');
    return decodeCells(bytes);
  }
}
