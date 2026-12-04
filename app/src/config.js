// Must match the UUIDs in pi/pi_ble_server.py
export const PI_SERVICE_UUID = '7a1e0001-5c3b-4f6e-9d2a-1b8c4e2f9a01';
export const PI_EVENT_CHAR_UUID = '7a1e0002-5c3b-4f6e-9d2a-1b8c4e2f9a01'; // Pi → phone (notify)
export const PI_CMD_CHAR_UUID = '7a1e0003-5c3b-4f6e-9d2a-1b8c4e2f9a01';   // phone → Pi (write)

export const LOCATION_TASK = 'pitrack-location';

// ---- Server ----
// 'dummy' = no real server yet: uploads are simulated on the phone and nothing
// leaves the device. Replace with your real endpoint later, e.g.
//   export const SERVER_URL = 'https://my-server.example/api/points';
export const SERVER_URL = 'dummy';
export const SERVER_TOKEN = ''; // sent as "Authorization: Bearer <token>" if set

// ---- Navigation (OpenRouteService) ----
// The key is read from .env.local (never committed):  EXPO_PUBLIC_ORS_KEY=your-key
// Get a free key at https://openrouteservice.org/dev/#/signup
export const ORS_API_KEY = process.env.EXPO_PUBLIC_ORS_KEY || '';
export const ORS_PROFILE = 'foot-walking'; // or 'cycling-regular'

export const NAV = {
  turnZoneMeters: 40,   // show the left/right arrow this far before the turn
  arriveMeters: 20,     // "arrived" within this distance of the destination
  offRouteMeters: 40,   // farther than this from the route → recalculate
  rerouteCooldownMs: 20000,
};

// App-side vibration: buzz every N meters of the current recording (0 = off)
export const DEFAULT_SETTINGS = {
  vibrateEveryMeters: '0', // off – navigation cues use the vibration now
};

export const SYNC_BATCH_SIZE = 500;
export const AUTO_SYNC_INTERVAL_MS = 60 * 1000;
