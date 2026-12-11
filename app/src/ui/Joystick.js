// Joystick walk (Test tools → Location = Joystick). Hold an arrow to keep walking.
//   with a route: ▲/▼ walk along the route, ◀/▶ step sideways (to test going off route)
//   without:      ▲ north, ▼ south, ◀ west, ▶ east
import { useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { C, T, S, radius } from './theme';
import { simStep } from '../sim';
import { handleLocations, isTracking } from '../tracking';
import { getNavRoute } from '../navigation';

const REPEAT_MS = 350;

export default function Joystick() {
  const [meters, setMeters] = useState(5);
  const timer = useRef(null);

  const step = async (dir) => {
    const nav = await getNavRoute();
    const fix = await simStep(dir, meters, nav?.route || null);
    if (await isTracking()) await handleLocations([fix]);
  };
  const start = (dir) => {
    step(dir);
    timer.current = setInterval(() => step(dir), REPEAT_MS);
  };
  const stop = () => clearInterval(timer.current);

  const Key = ({ dir, label }) => (
    <Pressable onPressIn={() => start(dir)} onPressOut={stop} style={({ pressed }) => [styles.key, pressed && styles.keyOn]}>
      <Text style={T.label}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={styles.wrap}>
      <Pressable onPress={() => setMeters(meters === 5 ? 20 : 5)} style={styles.speed}>
        <Text style={T.small}>{meters} m</Text>
      </Pressable>
      <View style={{ alignItems: 'center' }}>
        <Key dir="up" label="▲" />
        <View style={{ flexDirection: 'row' }}>
          <Key dir="left" label="◀" />
          <View style={{ width: K + 4 }} />
          <Key dir="right" label="▶" />
        </View>
        <Key dir="down" label="▼" />
      </View>
    </View>
  );
}

const K = 44;
const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'flex-end', gap: S.sm },
  key: { width: K, height: K, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.border, backgroundColor: C.bg, margin: 2, ...radius },
  keyOn: { backgroundColor: C.accent },
  speed: { borderWidth: 2, borderColor: C.border, padding: S.xs, backgroundColor: C.bg, ...radius },
});
