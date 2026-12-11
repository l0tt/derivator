import { useEffect, useState, useCallback, useRef } from 'react';
import { Alert, AppState, View, PanResponder } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { startTracking, stopTracking, stopRecordingOnly, isTracking } from './src/tracking';
import { requestAlertPermission } from './src/alert';
import { setNavigation, clearNavigation, markNavigationStopped, getNavRoute, getNavState, deliverCue } from './src/navigation';
import { beginGame, endGame, clearGame, getGame } from './src/game';
import { loadPrefs, setPrefs, subscribePrefs } from './src/prefs';
import { startVolumeButton, stopVolumeButton } from './src/volumebutton';
import * as Ble from './src/ble';
import { C, S } from './src/ui/theme';
import ConnectScreen from './src/screens/ConnectScreen';
import HomeScreen from './src/screens/HomeScreen';
import PlanScreen from './src/screens/PlanScreen';
import NavigateScreen from './src/screens/NavigateScreen';
import GameListScreen from './src/screens/GameListScreen';
import GameScreen from './src/screens/GameScreen';
import DataScreen from './src/screens/DataScreen';
import SaveScreen from './src/screens/SaveScreen';
import TestTools from './src/ui/TestTools';
import FakeBracelet from './src/ui/FakeBracelet';
import Joystick from './src/ui/Joystick';

export default function App() {
  const [prefs, setPrefsState] = useState({ playMode: null, location: 'gps', fakeBracelet: false, fastGame: false });
  const [ble, setBle] = useState({ status: 'idle', lastEvent: null });
  const [unlocked, setUnlocked] = useState(false); // bracelet mode: true once the bracelet has connected
  const [connectError, setConnectError] = useState(null);

  const [mode, setMode] = useState('home'); // home | route | gamelist  (running game/route are detected below)
  const [recording, setRecording] = useState(false);
  const [navRoute, setNavRoute] = useState(null);
  const [navState, setNavState] = useState(null);
  const [game, setGame] = useState(null);
  const [showData, setShowData] = useState(false); // testing: view recorded route + payload
  const [showSave, setShowSave] = useState(null); // QR codes for the website: null | 'all' | 'walk'
  const [showTools, setShowTools] = useState(false); // hidden Test tools sheet
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    setRecording(await isTracking());
    setNavRoute(await getNavRoute());
    setNavState(await getNavState());
    setGame(await getGame());
  }, []);

  useEffect(() => {
    requestAlertPermission();
    refresh();
    const unsubPrefs = subscribePrefs(setPrefsState);
    loadPrefs().then((p) => {
      if (p.playMode === 'bracelet') Ble.autoConnect();
    });
    const unsub = Ble.subscribe(setBle);
    const timer = setInterval(refresh, 1000);
    const appSub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => {
      unsub();
      unsubPrefs();
      clearInterval(timer);
      appSub.remove();
    };
  }, [refresh]);

  // bracelet mode: open once connected; close only if the connection is really gone
  useEffect(() => {
    if (ble.status === 'connected') {
      setUnlocked(true);
      setConnectError(null);
    } else if (ble.status === 'idle' || ble.status === 'bluetooth-off') {
      setUnlocked(false);
    }
  }, [ble.status]);

  // Phone only: volume-up marks a spot while a route or game is recording
  const volumeOn = prefs.playMode === 'phone' && recording;
  useEffect(() => {
    if (volumeOn) startVolumeButton();
    else stopVolumeButton();
  }, [volumeOn]);

  const guarded = (fn) => async (...args) => {
    if (busy.current) return;
    busy.current = true;
    try {
      return await fn(...args);
    } finally {
      busy.current = false;
      refresh();
    }
  };

  // ---- how to play: with bracelet / phone only ----
  const onBracelet = guarded(async () => {
    setConnectError(null);
    await setPrefs({ playMode: 'bracelet' });
    if (ble.status === 'reconnecting') await Ble.disconnect();
    const r = await Ble.scanAndConnect();
    if (!r.ok) setConnectError(r.reason);
  });

  const onPhoneOnly = async () => {
    setConnectError(null);
    if (Ble.isConnected() || ble.status === 'reconnecting') await Ble.disconnect();
    await setPrefs({ playMode: 'phone' });
  };

  const onModeMenu = () => {
    const phone = prefs.playMode === 'phone';
    const connected = ble.status === 'connected';
    const buttons = phone
      ? [{ text: 'Switch to bracelet', onPress: onBracelet }]
      : [
          { text: 'Switch to phone only', onPress: onPhoneOnly },
          ...(connected ? [{ text: 'Forget this bracelet', style: 'destructive', onPress: () => Ble.forgetPi() }] : []),
        ];
    Alert.alert(
      phone ? 'Phone only' : 'With bracelet',
      phone
        ? 'Signals vibrate the phone. Volume-up marks a spot.'
        : connected ? 'Signals go to the bracelet. Its button marks a spot.' : 'Looking for the bracelet…',
      [...buttons, { text: 'Cancel', style: 'cancel' }]
    );
  };

  // ---- route ----
  // returns an error message, or null on success
  const onStartRoute = guarded(async (dest, route) => {
    await clearGame();
    await setNavigation(dest, route);
    const r = await startTracking();
    if (!r.ok) {
      await clearNavigation();
      return r.reason;
    }
    return null;
  });

  const onStopRoute = () =>
    Alert.alert('Stop navigation?', 'The route recorded so far is kept.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Stop',
        style: 'destructive',
        onPress: guarded(async () => {
          await stopRecordingOnly();
          await markNavigationStopped(); // → end screen with "View route data"
        }),
      },
    ]);

  // ---- game ----
  const onPickGame = guarded(async (id) => {
    await clearNavigation();
    const r = await startTracking(); // the walk still fills the fog map
    if (!r.ok) return Alert.alert('Cannot start', r.reason);
    await beginGame(id);
  });

  const onStopGame = () =>
    Alert.alert('Stop the game?', 'Your walk is kept on the map.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Stop',
        style: 'destructive',
        onPress: guarded(async () => {
          await stopRecordingOnly();
          await endGame();
        }),
      },
    ]);

  // plays "left", then "right" – on the bracelet if connected, otherwise on the phone
  const onTestCue = async () => {
    await deliverCue('left', 30);
    setTimeout(() => deliverCue('right', 30), 1500);
  };

  // ---- going back: tap "Derivator" = home, swipe right from the left edge = one step back ----
  const goHome = () => {
    setShowSave(null);
    setShowData(false);
    setMode('home'); // a running route/game stays on screen until it's stopped
  };
  const goBack = () => {
    if (showSave) setShowSave(null);
    else if (showData) setShowData(false);
    else setMode('home');
  };
  const goBackRef = useRef(goBack);
  goBackRef.current = goBack;
  const swipe = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (e, g) => g.x0 < 40 && g.dx > 15 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
      onPanResponderRelease: (e, g) => {
        if (g.dx > 80) goBackRef.current();
      },
    })
  ).current;

  const header = { ble, playMode: prefs.playMode, onModeMenu, onHome: goHome, onTestTools: () => setShowTools(true) };
  // status panel: only in the secret Dev mode (Test tools → Dev mode)
  const footer = !prefs.dev ? null : {
    ble,
    onTestBuzz: onTestCue, onShowData: () => setShowData(true), dev: prefs.dev,
    open: prefs.footerOpen, onToggle: () => setPrefs({ footerOpen: !prefs.footerOpen }),
  };

  const ended = navState?.arrow === 'arrived' || navState?.arrow === 'stopped';
  const navigating = !!navRoute && (recording || ended);
  const needsChoice = !prefs.playMode || (prefs.playMode === 'bracelet' && !unlocked);

  let screen;
  if (needsChoice) {
    screen = (
      <ConnectScreen
        status={ble.status}
        error={connectError}
        onBracelet={onBracelet}
        onPhoneOnly={onPhoneOnly}
        recording={recording}
        onStopRecording={guarded(stopTracking)}
      />
    );
  } else if (showSave) {
    screen = <SaveScreen header={header} scope={showSave} />;
  } else if (showData) {
    screen = <DataScreen header={header} />;
  } else if (game) {
    screen = (
      <GameScreen
        header={header}
        showDebug={prefs.dev}
        onToComputer={() => setShowSave('walk')}
        onStop={onStopGame}
        onDone={guarded(async () => {
          await clearGame();
          setMode('home');
        })}
      />
    );
  } else if (navigating) {
    screen = (
      <NavigateScreen
        dest={navRoute.dest}
        nav={navState}
        onStop={onStopRoute}
        onDone={guarded(async () => {
          await clearNavigation();
          setMode('home');
        })}
        onShowData={() => setShowData(true)}
        onToComputer={() => setShowSave('walk')}
        dev={prefs.dev}
      />
    );
  } else if (mode === 'route') {
    screen = <PlanScreen header={header} onStart={onStartRoute} footer={footer} />;
  } else if (mode === 'gamelist') {
    screen = <GameListScreen header={header} onPick={onPickGame} />;
  } else {
    screen = (
      <HomeScreen
        header={header}
        footer={footer}
        onRoute={() => setMode('route')}
        onGame={() => setMode('gamelist')}
        onToComputer={() => setShowSave('all')}
      />
    );
  }

  const showFake = prefs.fakeBracelet && !needsChoice;
  const showJoystick = prefs.location === 'joystick' && !needsChoice;

  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
        <StatusBar style="light" />
        <View style={{ flex: 1 }} {...swipe.panHandlers}>{screen}</View>
        {showFake || showJoystick ? (
          // Test tools strip – below the screen, so it never covers buttons
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: S.sm, padding: S.sm, borderTopWidth: 2, borderColor: C.line }}>
            <View style={{ flex: 1 }}>{showFake ? <FakeBracelet ble={ble} /> : null}</View>
            {showJoystick ? <Joystick /> : null}
          </View>
        ) : null}
        <TestTools visible={showTools} prefs={prefs} onClose={() => setShowTools(false)} />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
