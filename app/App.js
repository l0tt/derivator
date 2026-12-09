import { useEffect, useState, useCallback, useRef } from 'react';
import { Alert, AppState } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { getStats, getActiveTrack, getMeta } from './src/db';
import { startTracking, stopTracking, stopRecordingOnly, isTracking } from './src/tracking';
import { syncNow, isDummyServer } from './src/sync';
import { requestAlertPermission } from './src/alert';
import { setNavigation, clearNavigation, markNavigationStopped, getNavRoute, getNavState, deliverCue } from './src/navigation';
import * as Ble from './src/ble';
import { C } from './src/ui/theme';
import ConnectScreen from './src/screens/ConnectScreen';
import PlanScreen from './src/screens/PlanScreen';
import NavigateScreen from './src/screens/NavigateScreen';
import DataScreen from './src/screens/DataScreen';
import SaveScreen from './src/screens/SaveScreen';

export default function App() {
  const [ble, setBle] = useState({ status: 'idle', lastEvent: null });
  const [unlocked, setUnlocked] = useState(false); // gate: true once the bracelet has connected
  const [devMode, setDevMode] = useState(false);  // gate bypass for testing without the bracelet
  const [connectError, setConnectError] = useState(null);

  const [recording, setRecording] = useState(false);
  const [track, setTrack] = useState(null);
  const [navRoute, setNavRoute] = useState(null);
  const [navState, setNavState] = useState(null);
  const [stats, setStats] = useState({ totalPoints: 0, unsyncedPoints: 0 });
  const [lastSync, setLastSync] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [showData, setShowData] = useState(false); // testing: view recorded route + payload
  const [showSave, setShowSave] = useState(false); // explored map as QR codes for the website
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    setRecording(await isTracking());
    setTrack(await getActiveTrack());
    setNavRoute(await getNavRoute());
    setNavState(await getNavState());
    setStats(await getStats());
    const ls = await getMeta('lastSyncAt');
    setLastSync(ls ? Number(ls) : null);
  }, []);

  useEffect(() => {
    requestAlertPermission();
    refresh();
    Ble.autoConnect();
    const unsub = Ble.subscribe(setBle);
    const timer = setInterval(refresh, 1000);
    const appSub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => {
      unsub();
      clearInterval(timer);
      appSub.remove();
    };
  }, [refresh]);

  // gate: open once connected; close only if the connection is really gone
  useEffect(() => {
    if (ble.status === 'connected') {
      setUnlocked(true);
      setConnectError(null);
    } else if (ble.status === 'idle' || ble.status === 'bluetooth-off') {
      setUnlocked(false);
    }
  }, [ble.status]);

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

  const onConnect = guarded(async () => {
    setConnectError(null);
    if (ble.status === 'reconnecting') await Ble.disconnect();
    const r = await Ble.scanAndConnect();
    if (r.ok) setDevMode(false);
    else setConnectError(r.reason);
  });

  // returns an error message, or null on success
  const onStart = guarded(async (dest, route) => {
    await setNavigation(dest, route);
    const r = await startTracking();
    if (!r.ok) {
      await clearNavigation();
      return r.reason;
    }
    return null;
  });

  const onStop = () =>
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

  const onSync = async () => {
    setSyncing(true);
    const r = await syncNow();
    setSyncing(false);
    refresh();
    if (!r.ok && r.reason !== 'already running') Alert.alert('Upload failed', r.reason);
  };

  // plays "left", then "right" – on the bracelet if connected, otherwise on the phone
  const onTestCue = async () => {
    await deliverCue('left', 30);
    setTimeout(() => deliverCue('right', 30), 1500);
  };

  const onPiMenu = () => {
    const connected = ble.status === 'connected';
    const buttons = connected || ble.status === 'reconnecting'
      ? [
          { text: 'Disconnect', style: 'destructive', onPress: () => Ble.disconnect() },
          { text: 'Forget this bracelet', style: 'destructive', onPress: () => Ble.forgetPi() },
        ]
      : [{ text: 'Exit dev mode', onPress: () => setDevMode(false) }];
    Alert.alert(
      'Bracelet',
      connected ? 'Connected – cues go to the bracelet.' : devMode ? 'Dev mode – cues vibrate the phone.' : 'Reconnecting…',
      [...buttons, { text: 'Cancel', style: 'cancel' }]
    );
  };

  const ended = navState?.arrow === 'arrived' || navState?.arrow === 'stopped';
  const navigating = !!navRoute && (recording || ended);
  let screen;
  if (!unlocked && !devMode) {
    screen = (
      <ConnectScreen
        status={ble.status}
        error={connectError}
        onConnect={onConnect}
        onDevMode={() => setDevMode(true)}
        recording={recording}
        onStopRecording={guarded(stopTracking)}
      />
    );
  } else if (showSave) {
    screen = <SaveScreen onClose={() => setShowSave(false)} />;
  } else if (showData) {
    screen = <DataScreen onClose={() => setShowData(false)} />;
  } else if (navigating) {
    screen = (
      <NavigateScreen
        dest={navRoute.dest}
        nav={navState}
        onStop={onStop}
        onDone={guarded(clearNavigation)}
        onShowData={() => setShowData(true)}
      />
    );
  } else {
    screen = (
      <PlanScreen
        ble={ble}
        devMode={devMode}
        onPiMenu={onPiMenu}
        onStart={onStart}
        footer={{ stats, lastSync, syncing, dummyServer: isDummyServer(), onSync, onTestBuzz: onTestCue, onShowData: () => setShowData(true), onShowSave: () => setShowSave(true) }}
      />
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
        <StatusBar style="light" />
        {screen}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
