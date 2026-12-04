import { useEffect, useState, useCallback } from 'react';
import {
  SafeAreaView,
  ScrollView,
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  Alert,
  AppState,
  useColorScheme,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { getStats, getSettings, saveSettings, getActiveTrack, getMeta } from './src/db';
import { startTracking, stopTracking, isTracking } from './src/tracking';
import { syncNow } from './src/sync';
import { buzz, requestAlertPermission } from './src/alert';
import * as Ble from './src/ble';

const STATUS_LABEL = {
  idle: 'Not connected',
  scanning: 'Searching for Pi…',
  connecting: 'Connecting…',
  connected: 'Connected',
  reconnecting: 'Lost – reconnecting…',
  'bluetooth-off': 'Bluetooth is off',
};

export default function App() {
  const dark = useColorScheme() === 'dark';
  const c = dark ? colors.dark : colors.light;

  const [ble, setBle] = useState({ status: 'idle', lastEvent: null });
  const [tracking, setTracking] = useState(false);
  const [track, setTrack] = useState(null);
  const [stats, setStats] = useState({ totalPoints: 0, unsyncedPoints: 0, tracks: 0 });
  const [lastSync, setLastSync] = useState(null);
  const [settings, setSettings] = useState(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setTracking(await isTracking());
    setTrack(await getActiveTrack());
    setStats(await getStats());
    const ls = await getMeta('lastSyncAt');
    setLastSync(ls ? Number(ls) : null);
  }, []);

  useEffect(() => {
    (async () => {
      setSettings(await getSettings());
      await requestAlertPermission();
      await refresh();
      Ble.autoConnect();
    })();
    const unsub = Ble.subscribe(setBle);
    const timer = setInterval(refresh, 3000);
    const appSub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => {
      unsub();
      clearInterval(timer);
      appSub.remove();
    };
  }, [refresh]);

  const run = async (fn) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const onConnect = () =>
    run(async () => {
      const r = await Ble.scanAndConnect();
      if (!r.ok) Alert.alert('Raspberry Pi', r.reason);
    });

  const onToggleTracking = () =>
    run(async () => {
      if (tracking) {
        await stopTracking();
      } else {
        const r = await startTracking();
        if (!r.ok) Alert.alert('Location', r.reason);
      }
    });

  const onSync = () =>
    run(async () => {
      const r = await syncNow();
      Alert.alert('Sync', r.ok ? `Uploaded ${r.sent} points.` : `Failed: ${r.reason}`);
    });

  const onSaveSettings = () =>
    run(async () => {
      await saveSettings(settings);
      Alert.alert('Settings', 'Saved. The vibration distance applies to the next track.');
    });

  const connected = ble.status === 'connected';

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={[styles.title, { color: c.text }]}>PiTrack</Text>

        {/* ---------- Raspberry Pi ---------- */}
        <Card c={c} title="Raspberry Pi">
          <Row c={c} label="Status" value={STATUS_LABEL[ble.status] || ble.status}
               valueColor={connected ? c.ok : ble.status === 'reconnecting' ? c.warn : c.muted} />
          {ble.lastEvent && (
            <Row c={c} label="Last signal"
                 value={`${ble.lastEvent.type}${ble.lastEvent.msg ? ': ' + ble.lastEvent.msg : ''} · ${time(ble.lastEvent.at)}`} />
          )}
          <View style={styles.btnRow}>
            {connected || ble.status === 'reconnecting' ? (
              <Btn c={c} label="Disconnect" onPress={() => run(Ble.disconnect)} secondary />
            ) : (
              <Btn c={c} label="Connect" onPress={onConnect} disabled={busy} />
            )}
            <Btn c={c} label="Forget Pi" onPress={() => run(Ble.forgetPi)} secondary />
          </View>
        </Card>

        {/* ---------- Tracking ---------- */}
        <Card c={c} title="Route recording">
          <Row c={c} label="Recording" value={tracking ? 'On (background OK)' : 'Off'}
               valueColor={tracking ? c.ok : c.muted} />
          {track && (
            <Row c={c} label="This track" value={`${(track.distance_m / 1000).toFixed(2)} km`} />
          )}
          <Row c={c} label="Points stored" value={String(stats.totalPoints)} />
          <Btn c={c} label={tracking ? 'Stop recording' : 'Start recording'}
               onPress={onToggleTracking} disabled={busy} danger={tracking} />
        </Card>

        {/* ---------- Sync ---------- */}
        <Card c={c} title="Upload to server">
          <Row c={c} label="Waiting to upload" value={String(stats.unsyncedPoints)} />
          <Row c={c} label="Last upload" value={lastSync ? new Date(lastSync).toLocaleString() : '—'} />
          <Btn c={c} label="Upload now" onPress={onSync} disabled={busy} />
        </Card>

        {/* ---------- Settings ---------- */}
        {settings && (
          <Card c={c} title="Settings">
            <Field c={c} label="Server URL" placeholder="https://…/api/points"
                   value={settings.serverUrl}
                   onChangeText={(v) => setSettings({ ...settings, serverUrl: v.trim() })} />
            <Field c={c} label="Token (optional)" placeholder="Bearer token" secure
                   value={settings.serverToken}
                   onChangeText={(v) => setSettings({ ...settings, serverToken: v.trim() })} />
            <Field c={c} label="Vibrate every … meters (0 = off)" keyboard="number-pad"
                   value={settings.vibrateEveryMeters}
                   onChangeText={(v) => setSettings({ ...settings, vibrateEveryMeters: v.replace(/\D/g, '') })} />
            <View style={styles.btnRow}>
              <Btn c={c} label="Save" onPress={onSaveSettings} />
              <Btn c={c} label="Test vibration" onPress={() => buzz('alert', 'Test')} secondary />
            </View>
          </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const time = (ts) => new Date(ts).toLocaleTimeString();

function Card({ c, title, children }) {
  return (
    <View style={[styles.card, { backgroundColor: c.card }]}>
      <Text style={[styles.cardTitle, { color: c.text }]}>{title}</Text>
      {children}
    </View>
  );
}

function Row({ c, label, value, valueColor }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.label, { color: c.muted }]}>{label}</Text>
      <Text style={[styles.value, { color: valueColor || c.text }]} numberOfLines={2}>{value}</Text>
    </View>
  );
}

function Btn({ c, label, onPress, disabled, secondary, danger }) {
  const bg = secondary ? 'transparent' : danger ? c.danger : c.accent;
  return (
    <Pressable onPress={onPress} disabled={disabled}
      style={({ pressed }) => [styles.btn, {
        backgroundColor: bg, borderColor: secondary ? c.border : bg,
        opacity: disabled ? 0.5 : pressed ? 0.7 : 1,
      }]}>
      <Text style={[styles.btnText, { color: secondary ? c.text : '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

function Field({ c, label, value, onChangeText, placeholder, secure, keyboard }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={[styles.label, { color: c.muted, marginBottom: 4 }]}>{label}</Text>
      <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder}
        placeholderTextColor={c.muted} secureTextEntry={secure} keyboardType={keyboard || 'default'}
        autoCapitalize="none" autoCorrect={false}
        style={[styles.input, { color: c.text, borderColor: c.border }]} />
    </View>
  );
}

const colors = {
  light: { bg: '#f2f2f7', card: '#fff', text: '#111', muted: '#6b6b70', border: '#d1d1d6',
           accent: '#0a7cff', danger: '#e5484d', ok: '#1f9d55', warn: '#d97706' },
  dark:  { bg: '#000', card: '#1c1c1e', text: '#f2f2f7', muted: '#98989f', border: '#3a3a3c',
           accent: '#0a84ff', danger: '#ff5a5f', ok: '#30d158', warn: '#ffb020' },
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 48 },
  title: { fontSize: 32, fontWeight: '700', marginBottom: 16, marginTop: 8 },
  card: { borderRadius: 14, padding: 16, marginBottom: 16 },
  cardTitle: { fontSize: 17, fontWeight: '600', marginBottom: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, gap: 12 },
  label: { fontSize: 15 },
  value: { fontSize: 15, fontWeight: '500', flexShrink: 1, textAlign: 'right' },
  btnRow: { flexDirection: 'row', gap: 10 },
  btn: { flex: 1, marginTop: 10, paddingVertical: 12, borderRadius: 10, alignItems: 'center', borderWidth: 1 },
  btnText: { fontSize: 16, fontWeight: '600' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
});
