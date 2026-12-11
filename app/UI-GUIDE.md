# UI guide – change how Derivator looks

The screens are deliberately plain. **Restyle anything in `src/screens/` and `src/ui/`.**
Don't touch the logic files (marked ✋ below) – the screens get everything they need as props.

## 1. See your changes live on the phone (no rebuild)

One time (because the volume button is a new native bit, and the app was renamed):
```bash
cd derivator/app
npx expo prebuild --clean -p ios     # regenerates ios/ for the new name "Derivator"
npx expo run:ios --device            # Debug build, installs "Derivator" on the phone
```
Delete the old "PiTrack" app from the phone by hand.

From then on, every time:
```bash
cd derivator/app
npx expo start
```
Phone and Mac on the **same Wi-Fi** → open Derivator on the phone → it loads the code from your Mac.
**Save a file → the phone updates in ~1 s** (Fast Refresh). Shake the phone for the dev menu (reload, etc.).
A rebuild is only needed after adding a native package.

## 2. Where the design decisions are

**App:** everything is in **`src/ui/theme.js`** – the raw values at the top (`COLOR`, `FONT`, `SIZE`,
`SPACE`, `BORDER`, `RADIUS`, `TILT`) and the roles the screens use below them.
**Website:** everything is in **`webapp/style.css`** – the `:root { --… }` variables at the top.
The two are independent: change one, the other stays as it is.

| colour | meaning |
|---|---|
| `black` | background |
| `white` | text, borders |
| `grey` | secondary text |
| `dark`, `line` | subtle lines, separators |
| `accent` | **orange** – highlight / selected / explored / OK |
| `red` | marker / stop / error |
| `yellow` | waiting (searching for the bracelet) |

`theme.js` exports what the screens use:
- `C` – colour roles (`C.text`, `C.ok`, `C.danger`, …)
- `T` – text styles: `T.title`, `T.heading`, `T.label` (SF Pro Rounded), `T.small`, `T.body` (SF Pro)
- `radius` – the four slightly different “hand-drawn” corners; `hand(i)` – a tiny tilt (±0.6°)
- `S` – spacing (`S.xs` 4 … `S.xl` 40), `BORDER` (4), `box` (black box with white border)

**Shared rules (simple, a little handmade):** SF Pro / SF Pro Rounded, sentence case · menus are text with an
orange **▶ cursor** · boxes have ink borders with wobbly corners (`radius`) and a tiny tilt (`hand`) ·
no shadows or gradients · orange = highlight, red = marker/stop, always.

**Icon:** `app/assets/icon.png` (app) – the original is `icon-source.png`. The website uses `webapp/img/`.
To replace it: put a new square PNG (ideally 1024×1024) at `app/assets/icon-source.png` and ask for the icon
sizes to be regenerated (or export them yourself: 1024 app icon, 64 px favicon for the website).

## 3. Which file is which

| screen | file | gets (props) |
|---|---|---|
| How do you want to play? | `src/screens/ConnectScreen.js` | `status, error, onBracelet, onPhoneOnly, recording, onStopRecording` |
| Home (Route / Game) | `src/screens/HomeScreen.js` | `header, footer, onRoute, onGame` |
| Where to? | `src/screens/PlanScreen.js` | `header, onBack, onStart(dest, route), footer` |
| Navigate (big arrow) | `src/screens/NavigateScreen.js` + `src/ui/Arrow.js` | `dest, nav {arrow, distToTurn, remaining, offRoute, pos, target}, onStop, onDone, onShowData, onToComputer, dev` – the arrow turns like a compass needle towards the next turn point (`rotate` prop of `Arrow`; smoothing: `SMOOTHING`, `DEAD_BAND` in NavigateScreen.js) |
| Game list | `src/screens/GameListScreen.js` | `header, onBack, onPick(id)` – list comes from `GAMES` in `src/config.js` |
| Game running / game over | `src/screens/GameScreen.js` | `header, showDebug, onStop, onDone` – reads the game itself (`getGame()`) |
| My map (QR for the website) | `src/screens/SaveScreen.js` | `onClose` |
| Route data | `src/screens/DataScreen.js` + `src/ui/RouteMap.js` | `onClose` |

Shared pieces in `src/ui/`:
| component | file | |
|---|---|---|
| `Header` | `Chrome.js` | logo (long-press → Test tools) + BRACELET/PHONE badge |
| `Menu` | `Chrome.js` | ▶ text menu: `items=[{key, label, sub, onPress}]` |
| `PixelButton`, `Back` | `Chrome.js` | hand-drawn button (`filled` = orange, `tilt`), ‹ Back link |
| `StatusFooter` | `Chrome.js` | last signal, upload, my map, route data, vibration test |
| `TestTools` | `TestTools.js` | hidden test sheet |
| `FakeBracelet`, `Joystick` | `FakeBracelet.js`, `Joystick.js` | test strip at the bottom |
| theme | `theme.js` | all colours, fonts, sizes |

Screens are picked in **`App.js`** (the `screen = …` block near the end) – change the order/flow there.

## 4. ✋ Logic – leave alone (or ask)
`src/ble.js` (bracelet), `src/tracking.js` (GPS), `src/game.js` (game engine), `src/navigation.js`, `src/nav.js`,
`src/sim.js` (joystick), `src/volumebutton.js`, `src/markers.js`, `src/db.js`, `src/savecode.js`
(must stay identical to `webapp/savecode.js`).

Want new data on a screen? It's usually already in a prop – otherwise ask for it to be passed in.

## 5. Website
`index.html` (structure) + `webapp/style.css` (look, colours at the top).
Preview: `cd derivator && python3 -m http.server 8000` → http://localhost:8000/?dev
Base-map colours: `BASE_COLORS` in `webapp/app.js`.
