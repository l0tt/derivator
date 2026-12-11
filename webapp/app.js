// Derivator – Fog of War website.
// The explored map lives on the phone. This page reads it from animated QR codes
// via the webcam, keeps it in memory only, and draws it as a fog-of-war map.
// Nothing is stored in the browser and nothing is sent anywhere.
import { FrameCollector, lonLatToCell, cellToLatLon, cellsAreaM2 } from './savecode.js';

// Base map: OpenFreeMap vector tiles (OpenStreetMap data, free, no API key).
// Vector tiles let us choose layers: only streets, street names, buildings, parks, water, rail.
// No POIs, no place names. Colours are set in BASE_COLORS below.
const STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';
const ATTRIBUTION =
  '<a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
// Fallback if the vector map can't load: OSM raster tiles (these do show POIs).
const FALLBACK_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

// source-layers we never show
const HIDDEN_SOURCE_LAYERS = new Set(['poi', 'place', 'water_name', 'aerodrome_label', 'mountain_peak', 'housenumber', 'boundary']);
// 8-bit palette for the layers we keep: [layer id prefix, paint property, colour]
const BASE_COLORS = [
  ['background', 'background-color', '#000000'],
  ['water', 'fill-color', '#141414'],
  ['waterway', 'line-color', '#141414'],
  ['landuse_residential', 'fill-color', '#050505'],
  ['landuse_park', 'fill-color', '#0d180d'],
  ['landcover_wood', 'fill-color', '#0d180d'],
  ['building', 'fill-color', '#1a1a1a'],
  ['building', 'fill-outline-color', '#262626'],
  ['highway_path', 'line-color', '#2a2a2a'],
  ['highway_minor', 'line-color', '#3a3a3a'],
  ['highway_major_casing', 'line-color', '#000000'],
  ['highway_major_inner', 'line-color', '#505050'],
  ['highway_major_subtle', 'line-color', '#505050'],
  ['highway_motorway_casing', 'line-color', '#000000'],
  ['highway_motorway_inner', 'line-color', '#606060'],
  ['highway_motorway_subtle', 'line-color', '#606060'],
  ['railway', 'line-color', '#2e2e2e'],
  ['highway_name', 'text-color', '#8a8a8a'],
  ['highway_name', 'text-halo-color', '#000000'],
];


const $ = (id) => document.getElementById(id);
const screens = ['mobile', 'title', 'scan', 'map'];
let current = 'title';
let cells = null;   // [[x, y]] explored cells – in memory only
let markers = [];   // [{ lat, lon }] places saved with the button (round orange dots)

// Dev mode: open the map with a sample save, no phone/webcam needed, works on any screen.
// Start it with the DEV MODE menu item or by opening the page with ?dev
let dev = new URLSearchParams(location.search).has('dev');

// ---------- screens ----------
function isDesktop() {
  if (dev) return true;
  const touchOnly = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
  return !touchOnly && window.innerWidth >= 1024;
}

function show(name) {
  current = name;
  const target = isDesktop() ? name : 'mobile';
  for (const s of screens) $(`screen-${s}`).hidden = s !== target;
  if (target === 'map') {
    map.invalidateSize();
    drawFog();
  }
}

window.addEventListener('resize', () => {
  show(current);
  if (current === 'map') resizeFog();
});

// ---------- scanning ----------
const video = $('video');
const grab = document.createElement('canvas');
const grabCtx = grab.getContext('2d', { willReadFrequently: true });
const collector = new FrameCollector();
let stream = null;
let scanning = false;

async function startScan() {
  collector.reset();
  renderSlots();
  setStatus('Waiting…');
  $('cam-msg').textContent = 'Starting camera…';
  show('scan');
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
      audio: false,
    });
  } catch (e) {
    $('cam-msg').textContent = 'No camera access';
    setStatus(e.name === 'NotAllowedError' ? 'Allow the camera and try again.' : `Camera error: ${e.message}`, 'err');
    return;
  }
  video.srcObject = stream;
  await video.play();
  $('cam-msg').textContent = '';
  scanning = true;
  requestAnimationFrame(scanLoop);
}

function stopScan() {
  scanning = false;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
}

function scanLoop() {
  if (!scanning) return;
  if (video.readyState >= video.HAVE_ENOUGH_DATA) {
    const w = 800;
    const h = Math.round((video.videoHeight / video.videoWidth) * w) || 600;
    grab.width = w;
    grab.height = h;
    grabCtx.drawImage(video, 0, 0, w, h);
    const img = grabCtx.getImageData(0, 0, w, h);
    const code = window.jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' });
    if (code?.data) onFrame(code.data);
  }
  if (scanning) requestAnimationFrame(scanLoop);
}

function onFrame(text) {
  const r = collector.add(text);
  if (!r.ok) {
    setStatus(r.reason === 'frame from another save' ? 'Different save. Press Back and retry.' : 'Not a Derivator code.', 'err');
    return;
  }
  if (r.isNew) renderSlots();
  setStatus(`Loading ${r.got}/${r.total}`);
  if (!collector.done()) return;

  try {
    const loaded = collector.save();
    stopScan();
    setStatus('Save loaded.', 'ok');
    setTimeout(() => openMap(loaded), 500);
  } catch (e) {
    collector.reset();
    renderSlots();
    setStatus(`${e.message}`, 'err');
  }
}

function renderSlots() {
  const box = $('slots');
  box.replaceChildren();
  for (let i = 1; i <= collector.total; i++) {
    const s = document.createElement('span');
    s.className = collector.has(i) ? 'slot on' : 'slot';
    box.appendChild(s);
  }
}

function setStatus(text, kind = '') {
  const el = $('scan-status');
  el.textContent = text;
  el.className = `small ${kind}`;
}

// ---------- map ----------
const map = L.map('map', {
  zoomControl: true,
  zoomAnimation: false, // the fog snaps with the map – fits the retro look
  fadeAnimation: false,
  worldCopyJump: true,
  minZoom: 3,
  maxZoom: 19,
}).setView([51.1657, 10.4515], 6);
map.zoomControl.setPosition('bottomright');
addBaseMap();

async function addBaseMap() {
  try {
    if (!L.maplibreGL) throw new Error('maplibre not loaded');
    const res = await fetch(STYLE_URL);
    if (!res.ok) throw new Error(`style ${res.status}`);
    const style = await res.json();
    style.layers = style.layers.filter(
      (l) => !HIDDEN_SOURCE_LAYERS.has(l['source-layer']) && !l.id.startsWith('road_oneway')
    );
    for (const l of style.layers) {
      for (const [prefix, prop, color] of BASE_COLORS) {
        const typeOk = prop.startsWith(l.type) || (l.type === 'symbol' && prop.startsWith('text-'));
        if (l.id.startsWith(prefix) && typeOk) (l.paint ||= {})[prop] = color;
      }
    }
    L.maplibreGL({ style, attribution: ATTRIBUTION }).addTo(map);
  } catch (e) {
    console.warn('vector map failed, using OSM raster tiles', e);
    L.tileLayer(FALLBACK_TILES, { attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors', maxZoom: 19, className: 'osm-raster' }).addTo(map);
  }
}

// ---------- fog ----------
// The fog lives on a coarse pixel grid (FOG_PIXEL screen px per fog pixel) that is anchored to
// the world, so it pans with the map without shimmering and looks the same at every zoom level
// and window size. Per fog pixel: density = "not explored" (softened around explored ground)
// shaded by drifting-cloud noise, then reduced to 3 shades + clear with a 4×4 Bayer dither.
const FOG_PIXEL = 4;        // screen px per fog pixel → chunky 8-bit pixels
const CLOUD_SIZE = 36;      // cloud size in fog pixels (~150 screen px), same at every zoom
const EDGE_SOFTNESS = 1.5;  // fog thins out over this many cells around explored ground
const MAX_EDGE = 20;        // cap for the soft edge, in fog pixels
// Colours from the CSS variables in style.css, with fallbacks
function cssRgb(name, fallback) {
  const h = getComputedStyle(document.documentElement).getPropertyValue(name).trim().replace('#', '');
  return /^[0-9a-f]{6}$/i.test(h) ? [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) : fallback;
}
const FOG_SHADES = [cssRgb('--fog', [0, 0, 0]), [14, 14, 14], [28, 28, 28]]; // dense → thin
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const MARKER_RADIUS = 7;    // marker dot radius in screen px (round, sharp, same size at every zoom)
const markerColor = () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ffa900';
const SHADE_PX = FOG_SHADES.map(([r, g, b]) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0);

const fog = $('fog');
const fogCtx = fog.getContext('2d');
const marks = $('marks');          // markers: a separate full-resolution canvas above the fog
const marksCtx = marks.getContext('2d');
let fogImg = null, mask = null, tmp = null;

function resizeFog() {
  const { clientWidth: w, clientHeight: h } = $('map');
  if (!w || !h) return;
  fog.width = Math.ceil(w / FOG_PIXEL) + 1; // +1: room for the world-grid offset
  fog.height = Math.ceil(h / FOG_PIXEL) + 1;
  fog.style.width = `${fog.width * FOG_PIXEL}px`;
  fog.style.height = `${fog.height * FOG_PIXEL}px`;
  fogImg = fogCtx.createImageData(fog.width, fog.height);
  const dpr = window.devicePixelRatio || 1;
  marks.width = Math.round(w * dpr);
  marks.height = Math.round(h * dpr);
  marks.style.width = `${w}px`;
  marks.style.height = `${h}px`;
  marksCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  mask = new Float32Array(fog.width * fog.height);
  tmp = new Float32Array(fog.width * fog.height);
  drawFog();
}

function drawFog() {
  if (!cells || !fogImg || $('screen-map').hidden) return;
  const W = fog.width, H = fog.height;

  // world pixel (at the current zoom) of the map's top-left corner → fog grid origin
  const origin = map.getPixelBounds().min;
  const gx0 = Math.floor(origin.x / FOG_PIXEL), gy0 = Math.floor(origin.y / FOG_PIXEL);
  fog.style.transform = `translate(${gx0 * FOG_PIXEL - origin.x}px, ${gy0 * FOG_PIXEL - origin.y}px)`;

  // 1. explored mask: 1 where a cell is explored (cells are zoom-20 tiles → exact scale)
  const cellFog = (256 * 2 ** (map.getZoom() - 20)) / FOG_PIXEL; // cell edge in fog px
  const R = cellFog >= 2 ? Math.min(MAX_EDGE, Math.round(cellFog * EDGE_SOFTNESS)) : 0;
  mask.fill(0);
  for (const [x, y] of cells) {
    const fx = x * cellFog - gx0, fy = y * cellFog - gy0;
    if (fx + cellFog < -R || fy + cellFog < -R || fx > W + R || fy > H + R) continue;
    // far zoomed out a cell is < 1 fog px: draw it 1 px bigger so trails stay visible
    const grow = R ? 0 : 1;
    const ax = Math.max(0, Math.floor(fx) - grow), bx = Math.min(W, Math.max(Math.ceil(fx + cellFog), ax + 1) + grow);
    const ay = Math.max(0, Math.floor(fy) - grow), by = Math.min(H, Math.max(Math.ceil(fy + cellFog), ay + 1) + grow);
    for (let j = ay; j < by; j++) mask.fill(1, j * W + ax, j * W + bx);
  }

  // 2. soft edges: two box blurs ≈ gaussian, radius grows with the cell size (zoom)
  if (R) {
    const r = Math.max(1, Math.round(R / 2));
    for (let pass = 0; pass < 2; pass++) {
      boxBlur(mask, tmp, W, H, r, 1, W); // horizontal
      boxBlur(tmp, mask, H, W, r, W, 1); // vertical
    }
  }

  // 3. density + clouds → 3 dithered shades or clear
  const out = new Uint32Array(fogImg.data.buffer);
  for (let j = 0; j < H; j++) {
    const gy = gy0 + j;
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      const gx = gx0 + i;
      const t = BAYER[((gy & 3) << 2) | (gx & 3)];
      const d = 1 - Math.min(1, mask[k] * 2); // explored core fully clear, fades outward
      if (d <= t) { out[k] = 0; continue; }
      const shade = cloud(gx, gy) * 0.85 + (1 - d) * 0.9; // clouds + thinner fog near the edge
      out[k] = SHADE_PX[Math.min(2, Math.floor(shade * 2 + t - 0.25))] ?? SHADE_PX[0];
    }
  }

  fogCtx.putImageData(fogImg, 0, 0);

  // 4. markers: round orange dots with a black ring, drawn sharp on top of the fog
  const { clientWidth: mw, clientHeight: mh } = $('map');
  marksCtx.clearRect(0, 0, mw, mh);
  marksCtx.fillStyle = markerColor();
  marksCtx.strokeStyle = '#000';
  marksCtx.lineWidth = 3;
  for (const m of markers) {
    const p = map.latLngToContainerPoint([m.lat, m.lon]);
    if (p.x < -10 || p.y < -10 || p.x > mw + 10 || p.y > mh + 10) continue;
    marksCtx.beginPath();
    marksCtx.arc(p.x, p.y, MARKER_RADIUS, 0, Math.PI * 2);
    marksCtx.stroke();
    marksCtx.fill();
  }
}

// Running-sum box blur along one axis. `step` moves along the line, `stride` to the next line.
function boxBlur(src, dst, len, lines, r, step, stride) {
  const norm = 1 / (2 * r + 1);
  for (let l = 0; l < lines; l++) {
    const base = l * stride;
    let sum = 0;
    for (let i = 0; i <= r && i < len; i++) sum += src[base + i * step];
    for (let i = 0; i < len; i++) {
      dst[base + i * step] = sum * norm;
      const add = i + r + 1, sub = i - r;
      if (add < len) sum += src[base + add * step];
      if (sub >= 0) sum -= src[base + sub * step];
    }
  }
}

// Smooth value noise, two octaves → soft cloud shapes. gx, gy are world fog-pixel coordinates.
function hash(x, y) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function valueNoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function cloud(gx, gy) {
  const x = gx / CLOUD_SIZE, y = gy / CLOUD_SIZE;
  return valueNoise(x, y) * 0.65 + valueNoise(x * 2.3 + 17.1, y * 2.3 + 5.7) * 0.35;
}

function toLatLng(x, y) {
  const { lat, lon } = cellToLatLon(x, y);
  return [lat, lon];
}

function cellBounds() {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of cells.concat(markers.map((m) => lonLatToCell(m.lat, m.lon)))) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  return L.latLngBounds(toLatLng(minX - 2, maxY + 3), toLatLng(maxX + 3, minY - 2));
}

function centerOnCells() {
  if (cells?.length || markers.length) map.fitBounds(cellBounds(), { padding: [60, 60], maxZoom: 17 });
}

function openMap(save) {
  cells = save.cells;
  markers = save.markers || [];
  $('hud-marks').textContent = String(markers.length);
  $('hud-cells').textContent = cells.length.toLocaleString('en');
  $('hud-area').textContent = (cellsAreaM2(cells) / 1e6).toFixed(2);
  show('map');
  map.invalidateSize();
  resizeFog();
  centerOnCells();
  drawFog();
}

map.on('move zoom viewreset resize', drawFog);

// ---------- dev mode: sample save (no phone needed) ----------
function demoSave() {
  // a few blocks of "streets" walked around Berlin-Mitte, with a few button markers
  let lat = 52.5208, lon = 13.4094;
  const out = [];
  const marks = [];
  const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  let d = 0;
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let leg = 0; leg < 70; leg++) {
    const len = 8 + Math.floor(rand() * 30);
    for (let i = 0; i < len; i++) {
      lat += dirs[d][0] * 0.00009;
      lon += dirs[d][1] * 0.00014;
      out.push(lonLatToCell(lat, lon));
    }
    if (leg % 12 === 5) marks.push({ lat, lon });
    d = (d + (rand() < 0.5 ? 1 : 3)) % 4;
  }
  return { cells: out, markers: marks };
}

// ---------- buttons ----------
$('btn-start').onclick = startScan;
function startDev() {
  dev = true;
  openMap(demoSave());
}
$('btn-dev').onclick = startDev;
$('btn-scan-cancel').onclick = () => {
  stopScan();
  show(cells ? 'map' : 'title');
};
$('btn-reload').onclick = startScan;
$('btn-center').onclick = centerOnCells;
$('btn-eject').onclick = () => {
  cells = null; // gone – the save only ever lived on the phone
  markers = [];
  show('title');
};

if (dev) startDev();
else show('title');
