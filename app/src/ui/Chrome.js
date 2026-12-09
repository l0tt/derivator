// Shared bits of the main screens: header with bracelet badge, and the status footer.
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { C, num, timeAgo } from './theme';

export function Header({ ble, devMode, onPiMenu, right }) {
  const connected = ble.status === 'connected';
  const label = connected ? 'Bracelet' : devMode ? 'DEV' : 'Reconnecting…';
  return (
    <View style={styles.header}>
      <Text style={styles.brand}>PiTrack</Text>
      <View style={styles.headerRight}>
        {right}
        <Pressable onPress={onPiMenu} hitSlop={10} style={styles.pill}>
          <View style={[styles.pillDot, { backgroundColor: connected ? C.ok : C.warn }]} />
          <Text style={styles.pillText}>{label}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function StatusFooter({ ble, stats, lastSync, syncing, dummyServer, onSync, onTestBuzz, onShowData, onShowSave }) {
  return (
    <View style={styles.footer}>
      <View style={styles.row}>
        <Text style={styles.rowLabel}>Last command</Text>
        <Text style={styles.rowValue} numberOfLines={1}>
          {ble.lastEvent
            ? `${ble.lastEvent.msg || ble.lastEvent.pattern || ble.lastEvent.type} · ${timeAgo(ble.lastEvent.at)}`
            : '—'}
        </Text>
      </View>
      <View style={styles.sep} />
      <View style={styles.row}>
        <Text style={styles.rowLabel}>
          Upload{dummyServer ? <Text style={styles.tag}>  DUMMY</Text> : null}
        </Text>
        <View style={styles.rowRight}>
          <Text style={[styles.rowValue, num]}>
            {stats.unsyncedPoints > 0 ? `${stats.unsyncedPoints} waiting` : `done · ${timeAgo(lastSync)}`}
          </Text>
          <Pressable onPress={onSync} disabled={syncing} hitSlop={10}>
            {syncing ? <ActivityIndicator size="small" color={C.muted} /> : <Text style={styles.link}>Sync</Text>}
          </Pressable>
        </View>
      </View>
      <View style={styles.sep} />
      <View style={styles.row}>
        <Text style={styles.rowLabel}>My map</Text>
        <Pressable onPress={onShowSave} hitSlop={10}>
          <Text style={styles.link}>Load on computer</Text>
        </Pressable>
      </View>
      <View style={styles.sep} />
      <View style={styles.row}>
        <Text style={styles.rowLabel}>Route data</Text>
        <Pressable onPress={onShowData} hitSlop={10}>
          <Text style={styles.link}>View</Text>
        </Pressable>
      </View>
      <View style={styles.sep} />
      <View style={styles.row}>
        <Text style={styles.rowLabel}>Vibration</Text>
        <Pressable onPress={onTestBuzz} hitSlop={10}>
          <Text style={styles.link}>Test</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brand: { color: C.text, fontSize: 20, fontWeight: '600', letterSpacing: -0.3 },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 7,
    backgroundColor: C.surface, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7,
  },
  pillDot: { width: 7, height: 7, borderRadius: 4 },
  pillText: { color: C.text, fontSize: 13, fontWeight: '500' },

  footer: { backgroundColor: C.surface, borderRadius: 16, paddingHorizontal: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, gap: 12 },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  rowLabel: { color: C.muted, fontSize: 15 },
  rowValue: { color: C.text, fontSize: 15, flexShrink: 1 },
  tag: { color: C.warn, fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  link: { color: C.text, fontSize: 15, fontWeight: '600' },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: C.line },
});
