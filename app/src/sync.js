import { getUnsyncedPoints, markSynced, getMeta, setMeta } from './db';
import { SERVER_URL, SERVER_TOKEN, SYNC_BATCH_SIZE, AUTO_SYNC_INTERVAL_MS } from './config';

let syncing = false;

export const isDummyServer = () => SERVER_URL === 'dummy';

/**
 * Request body for the server. Adapt this when the real API exists.
 *   POST <SERVER_URL>, JSON:
 *   { "device": "iphone", "points": [ {id, track_id, ts, lat, lon, alt, accuracy, speed, heading} ] }
 *   ts = Unix time in milliseconds. Any 2xx marks the batch as uploaded.
 */
export function buildBody(points) {
  return {
    device: 'iphone',
    points: points.map(({ synced, ...p }) => p),
  };
}

// Simulated server: accepts everything after a short delay. Nothing leaves the phone.
async function sendToDummy(body) {
  await new Promise((r) => setTimeout(r, 400));
  console.log(`[dummy server] received ${body.points.length} points`);
  return { ok: true, status: 200 };
}

async function sendToServer(body) {
  const headers = { 'Content-Type': 'application/json' };
  if (SERVER_TOKEN) headers.Authorization = `Bearer ${SERVER_TOKEN}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    return await fetch(SERVER_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

/** Upload all points not yet uploaded, in batches. Points are only marked after the server confirms. */
export async function syncNow() {
  if (syncing) return { ok: false, reason: 'already running' };
  syncing = true;
  let sent = 0;
  try {
    while (true) {
      const batch = await getUnsyncedPoints(SYNC_BATCH_SIZE);
      if (!batch.length) break;
      const body = buildBody(batch);
      const res = isDummyServer() ? await sendToDummy(body) : await sendToServer(body);
      if (!res.ok) return { ok: false, reason: `server answered ${res.status}`, sent };
      await markSynced(batch.map((p) => p.id));
      sent += batch.length;
    }
    await setMeta('lastSyncAt', Date.now());
    return { ok: true, sent };
  } catch (e) {
    return { ok: false, reason: e.name === 'AbortError' ? 'timeout' : String(e.message || e), sent };
  } finally {
    syncing = false;
  }
}

/** Called after new GPS points arrive; syncs at most once per AUTO_SYNC_INTERVAL_MS. */
export async function maybeAutoSync() {
  const last = Number(await getMeta('lastSyncAttemptAt', '0'));
  if (Date.now() - last < AUTO_SYNC_INTERVAL_MS) return;
  await setMeta('lastSyncAttemptAt', Date.now());
  await syncNow();
}
