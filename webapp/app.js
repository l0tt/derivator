// PiTrack – Fog of War website.
// The explored map lives on the phone. This page reads it from animated QR codes
// via the webcam, keeps it in memory only, and draws it as a fog-of-war map.
// Nothing is stored in the browser and nothing is sent anywhere.
import { FrameCollector, lonLatToCell, cellToLatLon, cellsAreaM2 } from './savecode.js';

// Base map: CARTO "Dark Matter" (OpenStreetMap data, no API key).
// Plain OSM instead: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const TILE_URL = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';

const FOG_PIXEL = 3;   // fog is drawn at 1/3 resolution and scaled up → chunky pixels
const REVEAL_BORDER = 1; // extra cells uncovered around every explored cell

const $ = (id) => document.getElementById(id);
const screens = ['mobile', 'title', 'scan', 'map'];
let current = 'title';
let cells = null; // [[x, y]] – in memory only

// ---------- screens ----------
function isDesktop() {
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
  setStatus('WAITING FOR SAVE…');
  $('cam-msg').textContent = 'STARTING CAMERA…';
  show('scan');
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
      audio: false,
    });
  } catch (e) {
    $('cam-msg').textContent = 'NO CAMERA ACCESS';
    setStatus(e.name === 'NotAllowedError' ? 'ALLOW THE CAMERA AND TRY AGAIN' : `CAMERA ERROR: ${e.message}`, 'err');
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
    setStatus(r.reason === 'frame from another save' ? 'THAT IS A DIFFERENT SAVE – RESTART' : 'NOT A PITRACK CODE', 'err');
    return;
  }
  if (r.isNew) renderSlots(r.index);
  setStatus(`LOADING ${r.got}/${r.total}`);
  if (!collector.done()) return;

  try {
    const loaded = collector.cells();
    stopScan();
    setStatus('SAVE LOADED!', 'ok');
    setTimeout(() => openMap(loaded), 600);
  } catch (e) {
    collector.reset();
    renderSlots();
    setStatus(`${e.message.toUpperCase()}`, 'err');
  }
}

function renderSlots(flashIndex) {
  const total = collector.total;
  const box = $('slots');
  box.replaceChildren();
  for (let i = 1; i <= total; i++) {
    const s = document.createElement('span');
    s.className = 'slot' + (collector.has(i) ? ' on' : '') + (i === flashIndex ? ' flash' : '');
    box.appendChild(s);
  }
  $('bar-fill').style.width = total ? `${(collector.chunks.size / total) * 100}%` : '0';
}

function setStatus(text, kind = '') {
  const el = $('scan-status');
  el.textContent = text;
  el.className = `status ${kind}`;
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
L.tileLayer(TILE_URL, { attribution: TILE_ATTRIBUTION, subdomains: 'abcd', maxZoom: 19 }).addTo(map);
map.zoomControl.setPosition('bottomright');

const fog = $('fog');
const fogCtx = fog.getContext('2d');
let fogPattern = null;

function resizeFog() {
  const { clientWidth: w, clientHeight: h } = $('map');
  fog.width = Math.ceil(w / FOG_PIXEL);
  fog.height = Math.ceil(h / FOG_PIXEL);
  fog.style.width = `${fog.width * FOG_PIXEL}px`;
  fog.style.height = `${fog.height * FOG_PIXEL}px`;
  drawFog();
}

function makeFogPattern() {
  // 4×4 ordered dither of two dark greens – old-school fog texture
  const p = document.createElement('canvas');
  p.width = p.height = 4;
  const c = p.getContext('2d');
  c.fillStyle = 'rgba(5,7,6,0.94)';
  c.fillRect(0, 0, 4, 4);
  c.fillStyle = 'rgba(20,40,28,0.94)';
  for (const [x, y] of [[0, 0], [2, 0], [1, 2], [3, 2]]) c.fillRect(x, y, 1, 1);
  return fogCtx.createPattern(p, 'repeat');
}

function drawFog() {
  if (!cells || $('screen-map').hidden) return;
  fogPattern ||= makeFogPattern();
  const ctx = fogCtx;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, fog.width, fog.height);
  ctx.fillStyle = fogPattern;
  ctx.fillRect(0, 0, fog.width, fog.height);

  // visible cell range (plus border)
  const b = map.getBounds();
  const [x0, y0] = lonLatToCell(b.getNorth(), b.getWest());
  const [x1, y1] = lonLatToCell(b.getSouth(), b.getEast());
  const pad = REVEAL_BORDER + 1;

  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = '#000';
  for (const [x, y] of cells) {
    if (x < x0 - pad || x > x1 + pad || y < y0 - pad || y > y1 + pad) continue;
    const nw = map.latLngToContainerPoint(toLatLng(x - REVEAL_BORDER, y - REVEAL_BORDER));
    const se = map.latLngToContainerPoint(toLatLng(x + 1 + REVEAL_BORDER, y + 1 + REVEAL_BORDER));
    const px = Math.floor(nw.x / FOG_PIXEL), py = Math.floor(nw.y / FOG_PIXEL);
    const pw = Math.max(1, Math.ceil(se.x / FOG_PIXEL) - px);
    const ph = Math.max(1, Math.ceil(se.y / FOG_PIXEL) - py);
    ctx.fillRect(px, py, pw, ph);
  }
  ctx.globalCompositeOperation = 'source-over';
}

function toLatLng(x, y) {
  const { lat, lon } = cellToLatLon(x, y);
  return [lat, lon];
}

function cellBounds() {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of cells) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  return L.latLngBounds(toLatLng(minX - 2, maxY + 3), toLatLng(maxX + 3, minY - 2));
}

function centerOnCells() {
  if (cells?.length) map.fitBounds(cellBounds(), { padding: [60, 60], maxZoom: 17 });
}

function openMap(loaded) {
  cells = loaded;
  $('hud-cells').textContent = cells.length.toLocaleString('en');
  $('hud-area').textContent = (cellsAreaM2(cells) / 1e6).toFixed(2);
  show('map');
  map.invalidateSize();
  resizeFog();
  centerOnCells();
  drawFog();
}

map.on('move zoom viewreset resize', drawFog);

// ---------- demo save (no phone needed) ----------
function demoCells() {
  // a few blocks of "streets" walked around Berlin-Mitte
  let lat = 52.5208, lon = 13.4094;
  const out = [];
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
    d = (d + (rand() < 0.5 ? 1 : 3)) % 4;
  }
  return out;
}

// ---------- buttons ----------
$('btn-start').onclick = startScan;
$('btn-demo').onclick = () => openMap(demoCells());
$('btn-scan-cancel').onclick = () => {
  stopScan();
  show(cells ? 'map' : 'title');
};
$('btn-reload').onclick = startScan;
$('btn-center').onclick = centerOnCells;
$('btn-eject').onclick = () => {
  cells = null; // gone – the save only ever lived on the phone
  show('title');
};

show('title');
