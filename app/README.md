# Derivator

A personal iPhone app for haptic navigation with a vibration bracelet (Raspberry Pi **Pico W**):
- **Step 1 – how do you want to play?** **With bracelet** (Bluetooth LE) or **Phone only** (the phone vibrates, volume-up marks a spot)
- **Two modes:** **Route** (below) and **Game** (games from the paper zine – first one: *Zine*)
- **Where to?** – search a destination, get a walking route from **OpenRouteService**
- **Navigate** – the screen shows only an arrow: straight, left, right (40 m before the turn)
- **Off the path?** More than 50 m away → strong buzzing (bracelet: triple-fast ×3), again every 20 s until you are back. The route is never recalculated.
- **Turn cues** go **to the bracelet** when it is connected, otherwise the **phone vibrates**: 1 pulse = left, 2 pulses = right
- the route is **recorded** (GPS, also with the screen locked)and stored only on the phone

```
derivator/
├── pi_sketch/pi_sketch.ino  bracelet firmware (Pico W) – the only bracelet-side code
├── index.html               website: your fog-of-war map, loaded from the phone by QR code
├── webapp/                  website code (app.js, style.css, savecode.js) + bracelet.html (Web Bluetooth test page)
└── app/
    ├── App.js              UI (bracelet status, recording, upload, settings)
    ├── index.js            entry – registers the background GPS task first
    ├── app.json            iOS permissions + background modes
    └── src/
        ├── config.js       bracelet UUIDs + cue patterns, defaults
        ├── ble.js          scan / connect / auto-reconnect / send commands to the bracelet
        ├── navigation.js   turn cues → bracelet or phone
        ├── tracking.js     background GPS task, distance, "every N meters" vibration
        ├── explore.js      explored map (fog of war) – grid cells, stored on the phone
        ├── savecode.js     map ⇄ QR frames (identical copy in webapp/savecode.js)
        ├── db.js           SQLite (tracks, points, settings)
        ├── sync.js         upload to your server  ← adapt buildBody() to your API
        └── alert.js        phone vibration (haptics in foreground, notification in background)
```

---

## 1. Bracelet (Raspberry Pi Pico W)

Flash `../pi_sketch/pi_sketch.ino` with the Arduino IDE:

1. Boards Manager → install **"Raspberry Pi Pico/RP2040/RP2350" by Earle Philhower**.
2. Tools → Board → **Raspberry Pi Pico W**.
3. Tools → IP/Bluetooth Stack → **"IPv4 + Bluetooth"** (important, otherwise BLE doesn't work).
4. Hold BOOTSEL, plug the Pico in, then Upload.

Wiring: GP3 (physical pin 5) → 1 kΩ resistor → 2N2222A base (motor driver).
After power-on the bracelet gives one short buzz and advertises as **`Bracelet`**.

Test it without the app: open `../webapp/bracelet.html` in Chrome (Android/PC) or Bluefy (iPhone) → Connect.

---

## 2. iPhone app

Bluetooth and background GPS need a real build, so **Expo Go does not work** for this app.
Choose one of these:

### Option A – Mac + free Apple ID (app expires after 7 days)
1. Install Xcode from the App Store and sign in with your Apple ID (Xcode → Settings → Accounts).
2. In `app.json`, change `bundleIdentifier` to something unique, e.g. `com.yourname.derivator`.
3. Connect the iPhone by cable and turn on **Developer Mode** (Settings → Privacy & Security).
4. In the project folder:
   ```bash
   npm install
   npx expo run:ios --device
   ```
5. On the iPhone, trust the developer: Settings → General → VPN & Device Management.
6. After 7 days, run step 4 again.

### Option B – Apple Developer Program (99 €/year, no Mac needed, app lasts 1 year)
```bash
npm install
npm install -g eas-cli
eas login
eas device:create                       # register your iPhone (open the link on the phone)
eas build --profile development --platform ios
```
Install the build from the link EAS shows. Then on your computer:
```bash
npx expo start --dev-client
```
and open the app on the phone. For a standalone version that runs without your computer, use
`eas build --profile preview --platform ios` (you'll be asked to create `eas.json`; accept the defaults).

---

## 3. First run
1. Allow notifications and Bluetooth.
2. Pick **With bracelet** (connects the Pico) or **Phone only**.
3. Pick **Route** or **Game**. Route: **Where to?** → type a destination → pick a result → **Start**.
4. When iOS asks about location, choose **"Always"**.
5. Follow the arrow. On arrival the recording stops by itself → **Done**.

---

## 4. Server format

`POST <server URL>` with `Content-Type: application/json` and, if set, `Authorization: Bearer <token>`:

```json
{
  "device": "iphone",
  "points": [
    { "id": 1, "track_id": 1, "ts": 1764765000000, "lat": 52.52, "lon": 13.405,
      "alt": 34.2, "accuracy": 5, "speed": 1.4, "heading": 90 }
  ]
}
```
`ts` = Unix time in milliseconds. Up to 500 points per request. Any **2xx** response marks
the batch as sent. If your server expects a different shape, change `buildBody()` in `src/sync.js`.
(Not active: the Upload row and the automatic upload were removed. `src/sync.js` is kept, unused, in case a server comes later.)

---

## 5. iOS limitations to know
- **Vibration in background:** iOS only plays haptics when the app is open on screen. When it's in
  the background or the phone is locked, the app posts a notification instead, and iOS vibrates for it.
  Make sure notifications (with sound) are allowed for Derivator. In silent mode, enable
  Settings → Sounds & Haptics → "Play Haptics in Silent Mode".
- **Don't swipe the app away** from the app switcher while recording – iOS then stops background updates.
  Locking the screen or switching apps is fine.
- Bluetooth keeps working in the background while recording is on (location keeps the app alive).
  If the bracelet goes out of range, the app reconnects automatically when it's back.
- Background GPS uses battery – expect noticeably more drain while recording.

---

## 6. Navigation setup (OpenRouteService key)

1. Create a free account at https://openrouteservice.org/dev/#/signup and copy your API key.
2. In the `app` folder create a file named **`.env.local`** with one line:
   ```
   EXPO_PUBLIC_ORS_KEY=paste-your-key-here
   ```
   This file is ignored by Git – **never commit the key**. Each developer uses their own.
3. Rebuild the app (`npx expo run:ios --device … --configuration Release`). The key is built into the app.

Walking is the default. For cycling, set `ORS_PROFILE = 'cycling-regular'` in `src/config.js`.

## 7. With bracelet / Phone only, games, test tools

|  | **With bracelet** | **Phone only** |
|---|---|---|
| Turn cues + game signals | on the bracelet | phone vibration |
| Mark a spot (red dot) | Pico **BOOTSEL** button | phone **volume-up** button |

- Tap the **BRACELET / PHONE** badge in the header to switch.
- If the bracelet is briefly out of range, the phone vibrates instead, so no cue is missed.
- **Phone only, honest limits:** iOS plays the distinct vibrations only while the app is on screen
  (Route and Game keep the screen on). With the phone locked they arrive as one notification buzz each.
  Volume-up works with the app open; with the screen locked it depends on iOS – test it.
  The volume itself doesn't change: the app resets it after each press.
- "Vibration · Test" on the home screen plays left, then right.

### Game mode
Games are data in `GAMES` (`src/config.js`); the rules are in the zine. **Zine**: every 2–6 minutes
(random) the bracelet plays one of *one short* (1) · *one long* (4) · *two short* (2) · *two long* (10),
never the same twice in a row. The engine (`src/game.js`) runs on GPS updates, so it keeps going with the
phone locked – but if you stand completely still, iOS sends no GPS updates and a signal can come late.
The walk is recorded too, so it fills your fog-of-war map.

### Test tools (desk testing)
**Long-press DERIVATOR** in the header:
- **Location: Joystick** – a d-pad moves a fake position (5 or 20 m per step, hold to repeat). With a route,
  ▲/▼ walk along the route and ◀/▶ step sideways (to test the off-route buzzing at 50 m). Without, ▲▼◀▶ = N S W E.
- **Fake bracelet panel** – shows every bracelet command and has a **BTN** (= BOOTSEL) to save a marker.
- **Game speed 10–30 s** – signals come quickly.

### Bluetooth protocol (app, webapp/bracelet.html and pi_sketch.ino all use this)

| | |
|---|---|
| Device name | `Bracelet` |
| Service | `7a1e0001-5b6c-4d2e-9f10-6a7b8c9d0e1f` |
| Command characteristic | `7a1e0002-5b6c-4d2e-9f10-6a7b8c9d0e1f` (read / write / write without response) |
| Button characteristic | `7a1e0003-5b6c-4d2e-9f10-6a7b8c9d0e1f` (read / notify) – 1 byte press counter |

Write 1–3 bytes `[pattern, intensity, repeat]`:
- pattern: 0 stop · 1 short tap · 2 double tap · 3 triple fast · 4 long buzz · 5 heartbeat · 6 ramp up · 7 ramp down · 8 slow pulse · 9 constant on · 10 two long
- intensity: 0–100 % (default 70)
- repeat: times to play, 0 = loop until the next command (default 1)

Navigation cues sent by the app (70 %, once) – change them in `NAV_CUE_PATTERN` in `src/config.js`:

| cue | pattern |
|---|---|
| left | 1 short tap |
| right | 2 double tap |
| uturn | 4 long buzz |
| arrived | 5 heartbeat |

---

## 8. Your map on the computer (fog of war)

While you walk, the phone uncovers grid cells (zoom-20 map tiles, ~23 m) and stores them
**only on the phone** (`cells` table, `src/explore.js`).

To see it big: open the website (`../index.html`, e.g. on GitHub Pages) **on a computer with a webcam**
→ **Press Start**. On the phone: **My map → Load on computer** and hold the screen in front of the webcam.
The phone loops through a few QR codes; the website collects them all and draws your map – fog everywhere
you haven't been. The website keeps nothing: close the tab (or ⏏ Eject) and the map is gone from the computer.

- The site is desktop only; phones see a "desktop only" screen. "Try a demo save" shows a sample map.
- Base map: OpenFreeMap vector tiles (OpenStreetMap data, no key) – only streets, street names, buildings,
  parks and water, no POIs. Layers and colours: `HIDDEN_SOURCE_LAYERS` / `BASE_COLORS` in `webapp/app.js`.
- Save code format: see the top of `src/savecode.js`. It must stay **identical** to `webapp/savecode.js`.
  The format has a version byte, so notes can be added later without breaking old saves.
- Test locally: `cd derivator && python3 -m http.server 8000` → http://localhost:8000
  (the webcam only works on `localhost` or `https`).

### Markers with the bracelet button
Press the Pico's **BOOTSEL** button while walking: the bracelet notifies the phone, which saves the
current GPS position as a **marker** (stored on the phone, `markers` table, `src/markers.js`).
Bracelet feedback: 1 short tap = sent, 3 fast taps = no phone connected.
Markers show as **red dots** in *My map*, on the route map (*Route data*) and on the website – they are
part of the QR save (save format version 2; older version-1 saves still load).
Don't hold BOOTSEL while plugging the Pico in – that starts its USB update mode instead.
In **Phone only** mode the phone's **volume-up** button does the same (`src/volumebutton.js`).

---

## 9. Changing the UI (live on the phone)
See **[UI-GUIDE.md](UI-GUIDE.md)** – which file is which screen, where the design lives, and live reload.

## 10. Branches & the website
- GitHub Pages publishes **one branch** (normally `main`) – check: repo → Settings → Pages.
- Work on another branch (e.g. `gamemode`) **never changes the live website**; it updates when the
  branch is merged into the Pages branch.
- Preview any branch locally: `cd derivator && python3 -m http.server 8000` → http://localhost:8000/?dev
