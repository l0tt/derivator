// Fake bracelet panel (Test tools): shows what the bracelet would play, and a virtual BOOTSEL button.
import { useEffect, useRef } from 'react';
import { View, Text, Pressable, StyleSheet, Animated } from 'react-native';
import { C, T, S, radius } from './theme';
import { markSpot } from '../ble';
import { timeAgo } from './theme';

/** Props: ble ({ status, lastEvent }) */
export default function FakeBracelet({ ble }) {
  const flash = useRef(new Animated.Value(0)).current;
  const ev = ble.lastEvent;
  const isSignal = ev && (ev.type === 'fake' || ev.type === 'sent');

  useEffect(() => {
    if (!isSignal) return;
    flash.setValue(1);
    Animated.timing(flash, { toValue: 0, duration: 700, useNativeDriver: false }).start();
  }, [ev?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  const bg = flash.interpolate({ inputRange: [0, 1], outputRange: [C.bg, C.accent] });
  return (
    <Animated.View style={[styles.panel, { backgroundColor: bg }]}>
      <View style={{ flex: 1 }}>
        <Text style={T.small}>{ble.status === 'connected' ? 'Bracelet (real)' : 'Fake bracelet'}</Text>
        <Text style={[T.label, { marginTop: 4 }]} numberOfLines={1}>
          {ev ? `${ev.msg} · ${timeAgo(ev.at)}` : '—'}
        </Text>
      </View>
      <Pressable onPress={() => markSpot('fake')} style={({ pressed }) => [styles.btn, pressed && { backgroundColor: C.danger }]}>
        <Text style={T.small}>Btn</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  panel: { flexDirection: 'row', alignItems: 'center', gap: S.sm, borderWidth: 2, borderColor: C.accent, padding: S.sm, ...radius },
  btn: { borderWidth: 2, borderColor: C.danger, paddingHorizontal: S.md, paddingVertical: S.sm, ...radius },
});
