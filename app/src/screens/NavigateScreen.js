import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import { C } from '../ui/theme';
import Arrow from '../ui/Arrow';

/**
 * While navigating: only the arrow (straight / left / right / turn around) and Stop.
 * No distances, no times.
 */
export default function NavigateScreen({ dest, nav, onStop, onDone, onShowData }) {
  useKeepAwake(); // screen stays on while navigating (phone vibrations need the app in front)

  const arrow = nav?.arrow || 'straight';

  if (arrow === 'arrived' || arrow === 'stopped') {
    const arrived = arrow === 'arrived';
    return (
      <View style={styles.root}>
        <View style={styles.center}>
          <View style={[styles.doneRing, !arrived && { borderColor: C.muted }]}>
            <View style={[styles.doneDot, !arrived && { backgroundColor: C.muted, borderRadius: 6 }]} />
          </View>
          <Text style={styles.big}>{arrived ? 'Arrived' : 'Stopped'}</Text>
          <Text style={styles.sub} numberOfLines={2}>{dest?.label}</Text>
        </View>
        <Pressable onPress={onShowData} style={({ pressed }) => [styles.secondary, pressed && { opacity: 0.7 }]}>
          <Text style={styles.secondaryText}>View route data</Text>
        </Pressable>
        <Pressable onPress={onDone} style={({ pressed }) => [styles.primary, pressed && { opacity: 0.7 }]}>
          <Text style={styles.primaryText}>Done</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.center}>
        <Arrow direction={arrow} size={260} color={arrow === 'straight' ? C.muted : C.text} />
      </View>
      <View style={styles.bottom}>
        <Pressable onPress={onStop} hitSlop={12} style={({ pressed }) => [styles.stop, pressed && { opacity: 0.6 }]}>
          <Text style={styles.stopText}>Stop</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 24, paddingBottom: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  big: { color: C.text, fontSize: 40, fontWeight: '600', letterSpacing: -0.5, marginTop: 12 },
  sub: { color: C.muted, fontSize: 18, marginTop: 6, textAlign: 'center' },
  bottom: { alignItems: 'center' },
  stop: { borderWidth: 1.5, borderColor: C.danger, borderRadius: 999, paddingHorizontal: 28, paddingVertical: 11 },
  stopText: { color: C.danger, fontSize: 16, fontWeight: '600' },
  doneRing: { width: 96, height: 96, borderRadius: 48, borderWidth: 3, borderColor: C.ok, alignItems: 'center', justifyContent: 'center' },
  doneDot: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.ok },
  secondary: { borderWidth: 1, borderColor: C.line, borderRadius: 16, paddingVertical: 16, alignItems: 'center', marginBottom: 10 },
  secondaryText: { color: C.text, fontSize: 16, fontWeight: '600' },
  primary: { backgroundColor: C.text, borderRadius: 16, paddingVertical: 18, alignItems: 'center' },
  primaryText: { color: C.bg, fontSize: 18, fontWeight: '600' },
});
