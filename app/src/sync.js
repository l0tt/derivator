import { getSettings, getUnsyncedPoints, markSynced, getMeta, setMeta } from './db';
import { SYNC_BATCH_SIZE, AUTO_SYNC_INTERVAL_MS } from './config';

let syncing = false;

/**
 * Upload all unsynced points to your server in batches.
 *
 * Request:  POST <serverUrl>
 *           Content-Type: application/json
 *           Authorization: Bearer <serverToken>   (only if a token is set)
 * Body:     { "device": "iphone", "points": [ {id, track_id, ts, lat, lon, alt,
 *             accuracy, speed, heading}, ... ] }
 *           ts = Unix time in milliseconds.
 *
 * Any 2xx response counts as success and marks the batch as synced.
 * Points are only marked after the server confirms, so nothing is lost offline.
 *
 * If your server expects a different format, change buildBody() below.
 */
function buildBody(points) {
  return {
    device: 'iphone',
    points: points.map(({ synced, ...p }) => p),
  };
}

export async function syncNow() {
  if (syncing) return { ok: false, reason: 'already running' };
  const { serverUrl, serverToken } = await getSettings();
  if (!serverUrl) return { ok: false, reason: 'no server URL set' };

  syncing = true;
  let sent = 0;
  try {
    while (true) {
      const batch = await getUnsyncedPoints(SYNC_BATCH_SIZE);
      if (!batch.length) break;

      const headers = { 'Content-Type': 'application/json' };
      if (serverToken) headers.Authorization = `Bearer ${serverToken}`;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20000);
      let res;
      try {
        res = await fetch(serverUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify(buildBody(batch)),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }
      if (!res.ok) {
        return { ok: false, reason: `server answered ${res.status}`, sent };
      }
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
