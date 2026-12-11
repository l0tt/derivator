import { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Animated, Easing } from 'react-native';
import * as Location from 'expo-location';
import { useKeepAwake } from 'expo-keep-awake';
import { C, radius } from '../ui/theme';
import Arrow from '../ui/Arrow';
import { bearing } from '../geo';

/**
 * While navigating: only the arrow (straight / left / right / turn around) and Stop.
 * No distances, no times.
 */
export default function NavigateScreen({ dest, nav, onStop, onDone, onShowData, onToComputer, dev }) {
  useKeepAwake(); // screen stays on while navigating (phone vibrations need the app in front)

  const arrow = nav?.arrow || 'straight';
  const rotate = useCompassRotation(nav);

  if (arrow === 'arrived' || arrow === 'stopped') {
    const arrived = arrow === 'arrived';
    return (
      <View style={styles.root}>
        <View style={styles.center}>
          <View style={[styles.doneRing, !arrived && { borderColor: C.muted }]}>
            <View style={[styles.doneDot, !arrived && { backgroundColor: C.muted, ...radius }]} />
          </View>
          <Text style={styles.big}>{arrived ? 'Arrived' : 'Stopped'}</Text>
          <Text style={styles.sub} numberOfLines={2}>{dest?.label}</Text>
        </View>
        {dev ? (
          <Pressable onPress={onShowData} style={({ pressed }) => [styles.secondary, pressed && { opacity: 0.7 }]}>
            <Text style={styles.secondaryText}>View route data</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={onToComputer} style={({ pressed }) => [styles.secondary, pressed && { opacity: 0.7 }]}>
          <Text style={styles.secondaryText}>This walk to computer</Text>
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
        <Arrow direction={arrow} rotate={rotate} size={260} color={arrow === 'straight' ? C.muted : C.text} />
      </View>
      <View style={styles.bottom}>
        <Pressable onPress={onStop} hitSlop={12} style={({ pressed }) => [styles.stop, pressed && { opacity: 0.6 }]}>
          <Text style={styles.stopText}>Stop</Text>
        </Pressable>
      </View>
    </View>
  );
}

/**
 * Compass arrow: points at the route ~20 m ahead of you (nav.target), relative to where the phone points.
 * Returns an Animated rotation, or undefined (→ the plain fixed arrow) until GPS + compass are ready.
 */
function useCompassRotation(nav) {
  const [heading, setHeading] = useState(null);
  const angle = useRef(new Animated.Value(0)).current;
  const current = useRef(null); // unwrapped angle, so the arrow always turns the short way

  useEffect(() => {
    let sub = null;
    let cancelled = false;
    let smooth = null; // low-pass filtered heading
    let shown = null;  // last heading handed to the arrow
    Location.watchHeadingAsync((h) => {
      const deg = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
      if (!(deg >= 0)) return;
      // filter out compass jitter: move 15 % of the way towards each new reading (the short way round)
      smooth = smooth == null ? deg : (smooth + SMOOTHING * shortest(deg - smooth) + 360) % 360;
      // dead-band: ignore tiny changes so the arrow doesn't shiver while standing still
      if (shown == null || Math.abs(shortest(smooth - shown)) >= DEAD_BAND) {
        shown = smooth;
        setHeading(smooth);
      }
    })
      .then((s) => (cancelled ? s.remove() : (sub = s)))
      .catch(() => {});
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, []);

  const ready = heading != null && nav?.pos && nav?.target;
  useEffect(() => {
    if (!ready) return;
    const want = bearing(nav.pos, nav.target) - heading;
    const prev = current.current ?? want;
    const next = prev + shortest(want - prev);
    current.current = next;
    Animated.timing(angle, {
      toValue: next, duration: 300, easing: Easing.out(Easing.quad), useNativeDriver: true,
    }).start();
  }, [ready, heading, nav?.pos?.lat, nav?.pos?.lon, nav?.target?.lat, nav?.target?.lon]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ready) return undefined;
  return angle.interpolate({ inputRange: [-360, 360], outputRange: ['-360deg', '360deg'], extrapolate: 'extend' });
}

const SMOOTHING = 0.15; // 0..1 – lower = calmer but slower arrow
const DEAD_BAND = 2;    // degrees
/** Shortest signed difference in degrees (-180..180). */
const shortest = (d) => ((((d % 360) + 540) % 360) - 180);

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 24, paddingBottom: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  big: { color: C.text, fontSize: 40, fontWeight: '600', letterSpacing: -0.5, marginTop: 12 },
  sub: { color: C.muted, fontSize: 18, marginTop: 6, textAlign: 'center' },
  bottom: { alignItems: 'center' },
  stop: { borderWidth: 1.5, borderColor: C.danger, ...radius, paddingHorizontal: 28, paddingVertical: 11 },
  stopText: { color: C.danger, fontSize: 16, fontWeight: '600' },
  doneRing: { width: 96, height: 96, borderRadius: 48, borderWidth: 3, borderColor: C.ok, alignItems: 'center', justifyContent: 'center' },
  doneDot: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.ok },
  secondary: { borderWidth: 1, borderColor: C.line, ...radius, paddingVertical: 16, alignItems: 'center', marginBottom: 10 },
  secondaryText: { color: C.text, fontSize: 16, fontWeight: '600' },
  primary: { backgroundColor: C.text, ...radius, paddingVertical: 18, alignItems: 'center' },
  primaryText: { color: C.bg, fontSize: 18, fontWeight: '600' },
});
