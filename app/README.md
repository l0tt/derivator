# PiTrack

A personal iPhone app for haptic navigation:
- **Step 1 – connect the Raspberry Pi** over Bluetooth LE (or use **Dev mode** to test without a Pi)
- **Where to?** – search a destination, get a walking route from **OpenRouteService**
- **Navigate** – the screen shows only an arrow: straight, left, right (40 m before the turn)
- **Turn cues** go **to the Pi** when it is connected, otherwise the **phone vibrates**: 1 pulse = left, 2 pulses = right
- the route is **recorded** (GPS, also with the screen locked), stored locally and uploaded to a server (dummy for now)

```
pitrack/
├── App.js              UI (Pi status, recording, upload, settings)
├── index.js            entry – registers the background GPS task first
├── app.json            iOS permissions + background modes
├── src/
│   ├── config.js       BLE UUIDs, defaults
│   ├── ble.js          scan / connect / auto-reconnect / receive Pi events
│   ├── tracking.js     background GPS task, distance, "every N meters" vibration
│   ├── db.js           SQLite (tracks, points, settings)
│   ├── sync.js         upload to your server  ← adapt buildBody() to your API
│   └── alert.js        vibration (haptics in foreground, notification in background)
└── pi/
    ├── pi_ble_server.py   BLE server on the Pi
    ├── pitrack.service    systemd unit (start on boot)
    └── requirements.txt
```

---

## 1. Raspberry Pi

Works on Raspberry Pi OS Bookworm (Python 3.11) with built-in Bluetooth (Pi 3/4/5/Zero 2 W).

```bash
mkdir -p ~/pitrack && cd ~/pitrack
# copy pi_ble_server.py, requirements.txt, pitrack.service here
python3 -m venv venv
venv/bin/pip install -r requirements.txt
sudo venv/bin/python pi_ble_server.py      # sudo avoids BlueZ permission issues
```

You should see `advertising as PiTrack`.

Send a test vibration from a second shell on the Pi:

```bash
echo alert | nc -q0 127.0.0.1 8765
echo '{"type":"vibrate","pattern":"warning","msg":"Hot!"}' | nc -q0 127.0.0.1 8765
```

Patterns: `tap`, `success`, `warning`, `alert`. Keep messages short (< ~150 characters).

**Your own trigger logic** (sensor, button, …): either send lines to port 8765 from any script,
set `BUTTON_GPIO = 17` for a push button, or call `await send_event({...})` in the script.

**Start automatically on boot:**
```bash
sudo cp pitrack.service /etc/systemd/system/     # adjust paths if your user isn't "pi"
sudo systemctl enable --now pitrack
journalctl -u pitrack -f                          # logs
```

---

## 2. iPhone app

Bluetooth and background GPS need a real build, so **Expo Go does not work** for this app.
Choose one of these:

### Option A – Mac + free Apple ID (app expires after 7 days)
1. Install Xcode from the App Store and sign in with your Apple ID (Xcode → Settings → Accounts).
2. In `app.json`, change `bundleIdentifier` to something unique, e.g. `com.yourname.pitrack`.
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
2. **Connect** your Pi – or tap **Dev mode** to test without one.
3. **Where to?** → type a destination → pick a result → **Start**.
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
The app uploads automatically about once a minute while recording, plus with *Upload now*.

---

## 5. iOS limitations to know
- **Vibration in background:** iOS only plays haptics when the app is open on screen. When it's in
  the background or the phone is locked, the app posts a notification instead, and iOS vibrates for it.
  Make sure notifications (with sound) are allowed for PiTrack. In silent mode, enable
  Settings → Sounds & Haptics → "Play Haptics in Silent Mode".
- **Don't swipe the app away** from the app switcher while recording – iOS then stops background updates.
  Locking the screen or switching apps is fine.
- Bluetooth keeps working in the background while recording is on (location keeps the app alive).
  If the Pi goes out of range, the app reconnects automatically when it's back.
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

## 7. Dev mode and turn cues

- **Dev mode** (link on the connect screen) skips the Pi. The header shows a yellow **DEV** badge.
- Turn cues: **Pi connected → sent to the Pi**, otherwise → **phone vibrates** (1 pulse left, 2 pulses right).
  If the Pi is briefly out of range during navigation, the phone vibrates instead so no turn is missed.
- The screen stays on while navigating. With the phone locked, phone cues arrive as a notification
  (a single vibration, so left/right can't be told apart) – keep the app open in dev mode.
- "Vibration · Test" on the start screen plays left, then right – on the Pi or the phone.

**On the Pi**, cues arrive as JSON on a second Bluetooth characteristic:
```json
{"type": "nav", "dir": "left", "in_m": 30}      // dir: left | right | uturn | arrived
```
They are handled in `on_nav_cue()` in `pi/pi_ble_server.py` – that's where the bracelet control goes.
For now it only logs `NAV CUE: LEFT (in 30 m)`.
