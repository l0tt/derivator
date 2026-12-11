// ---- Bracelet (Raspberry Pi Pico W) Bluetooth protocol ----
// Must match ../pi_sketch/pi_sketch.ino and ../webapp/bracelet.html.
// Write 1–3 bytes to the command characteristic: [pattern, intensity 0-100, repeat (0 = loop)]
export const BRACELET_NAME = 'Bracelet';
export const BRACELET_SERVICE_UUID = '7a1e0001-5b6c-4d2e-9f10-6a7b8c9d0e1f';
export const BRACELET_CMD_CHAR_UUID = '7a1e0002-5b6c-4d2e-9f10-6a7b8c9d0e1f';
// Bracelet → phone (notify): 1 byte press counter when the Pico's BOOTSEL button is pressed
export const BRACELET_BUTTON_CHAR_UUID = '7a1e0003-5b6c-4d2e-9f10-6a7b8c9d0e1f';

// index = pattern byte
export const BRACELET_PATTERN_NAMES = [
  'Stop', 'Short tap', 'Double tap', 'Triple fast', 'Long buzz',
  'Heartbeat', 'Ramp up', 'Ramp down', 'Slow pulse', 'Constant on', 'Two long',
];
export const BRACELET_DEFAULT_INTENSITY = 70; // %

// Navigation cue → bracelet pattern byte
export const NAV_CUE_PATTERN = {
  left: 1,    // short tap
  right: 2,   // double tap
  uturn: 4,   // long buzz
  arrived: 5, // heartbeat
  offroute: 3, // triple fast – played 3× in a row: "you left the path"
};

export const LOCATION_TASK = 'derivator-location';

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
  offRouteMeters: 50,   // farther than this from the route → buzz a lot (the route is never recalculated)
  offRouteRepeatMs: 20000, // keep buzzing every 20 s until you're back on the route
};

// App-side vibration: buzz every N meters of the current recording (0 = off)
export const DEFAULT_SETTINGS = {
  vibrateEveryMeters: '0', // off – navigation cues use the vibration now
};

export const SYNC_BATCH_SIZE = 500;
export const AUTO_SYNC_INTERVAL_MS = 60 * 1000;

// ---- Games (Game mode) ----
// The rules live in the paper zine; the app plays the signals. Add a game by adding an entry.
// type 'random-signals': at a random time between minGapMin and maxGapMin minutes, play one of `signals`
// (never the same one twice in a row). `pattern` = bracelet pattern byte (see BRACELET_PATTERN_NAMES).
export const GAMES = [
  {
    id: 'zine',
    name: 'Zine',
    rules: 'Walk. Now and then the bracelet gives a signal – the zine tells you what to do.',
    type: 'random-signals',
    minGapMin: 2,
    maxGapMin: 6,
    signals: [
      { id: 'short1', label: 'One short', pattern: 1 },  // short tap
      { id: 'long1', label: 'One long', pattern: 4 },    // long buzz
      { id: 'short2', label: 'Two short', pattern: 2 },  // double tap
      { id: 'long2', label: 'Two long', pattern: 10 },   // two long
    ],
  },
];

// Test tools → "Fast": gaps in seconds instead of minutes
export const FAST_GAP_SEC = { min: 10, max: 30 };
