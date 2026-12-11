import { View, Text, StyleSheet, ActivityIndicator, Pressable } from 'react-native';
import { C, T, S } from '../ui/theme';
import { Menu } from '../ui/Chrome';

/**
 * First screen: "How do you want to play?"
 *   WITH BRACELET → scan + connect the Pico; signals on the bracelet, BOOTSEL marks a spot
 *   PHONE ONLY    → no bracelet; the phone vibrates, volume-up marks a spot
 * Props:
 *   status          ble status (idle | scanning | connecting | reconnecting | bluetooth-off)
 *   error           last error message or null
 *   onBracelet      choose "with bracelet" (starts scanning)
 *   onPhoneOnly     choose "phone only"
 *   recording       true if a recording is still running in the background
 *   onStopRecording
 */
export default function ConnectScreen({ status, error, onBracelet, onPhoneOnly, recording, onStopRecording }) {
  const searching = status === 'scanning' || status === 'connecting' || status === 'reconnecting';
  const statusText =
    status === 'scanning' ? 'Searching for the bracelet…'
    : status === 'connecting' ? 'Connecting…'
    : status === 'reconnecting' ? 'Looking for your bracelet…'
    : status === 'bluetooth-off' ? 'Bluetooth is off.'
    : null;

  return (
    <View style={styles.root}>
      <View style={styles.center}>
        <Text style={[T.title, { textAlign: 'center' }]}>Derivator</Text>
        <Text style={[T.body, { color: C.muted, textAlign: 'center', marginTop: S.sm }]}>How do you want to play?</Text>
      </View>

      <Menu
        items={[
          { key: 'bracelet', label: 'With bracelet', sub: 'Signals on your wrist · button marks a spot', onPress: onBracelet },
          { key: 'phone', label: 'Phone only', sub: 'Phone vibrates (keep the screen on) · volume-up marks a spot', onPress: onPhoneOnly },
        ]}
      />

      <View style={styles.bottom}>
        {statusText ? (
          <View style={styles.status}>
            {searching ? <ActivityIndicator color={C.text} size="small" /> : null}
            <Text style={T.small}>{statusText}</Text>
          </View>
        ) : null}
        {error && !searching ? <Text style={[T.small, { color: C.danger, textAlign: 'center' }]}>{error}</Text> : null}
        {recording ? (
          <Pressable onPress={onStopRecording} hitSlop={12}>
            <Text style={[T.small, { color: C.danger, textAlign: 'center' }]}>● Recording – tap to stop</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: S.lg, paddingBottom: S.lg, gap: S.xl },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  bottom: { minHeight: 80, gap: S.md, justifyContent: 'flex-end' },
  status: { flexDirection: 'row', gap: S.sm, alignItems: 'center', justifyContent: 'center' },
});
