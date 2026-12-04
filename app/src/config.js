// Must match the UUIDs in pi/pi_ble_server.py
export const PI_SERVICE_UUID = '7a1e0001-5c3b-4f6e-9d2a-1b8c4e2f9a01';
export const PI_EVENT_CHAR_UUID = '7a1e0002-5c3b-4f6e-9d2a-1b8c4e2f9a01';

export const LOCATION_TASK = 'pitrack-location';

// Defaults – all of these can be changed in the app's settings section.
export const DEFAULT_SETTINGS = {
  serverUrl: '',          // e.g. https://my-server.example/api/points
  serverToken: '',        // sent as "Authorization: Bearer <token>" if set
  vibrateEveryMeters: '1000', // app-side vibration: every N meters of the current track (0 = off)
};

export const SYNC_BATCH_SIZE = 500;
export const AUTO_SYNC_INTERVAL_MS = 60 * 1000;
