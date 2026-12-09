import { useEffect, useRef } from 'react';
import { View, Text, Pressable, StyleSheet, Animated, Easing } from 'react-native';
import { C } from '../ui/theme';

/**
 * Step 1 – the gate. Nothing else in the app is reachable until the bracelet is connected.
 * Props:
 *   status        ble status (idle | scanning | connecting | reconnecting | bluetooth-off)
 *   error         last error message or null
 *   onConnect     start scanning
 *   recording     true if a recording is still running in the background
 *   onStopRecording
 */
export default function ConnectScreen({ status, error, onConnect, onDevMode, recording, onStopRecording }) {
  const searching = status === 'scanning' || status === 'connecting';
  const waiting = searching || status === 'reconnecting'; // pulse animation

  const label =
    status === 'scanning' ? 'Searching…'
    : status === 'connecting' ? 'Connecting…'
    : status === 'reconnecting' ? 'Search again'
    : 'Connect';

  const subtitle =
    status === 'reconnecting' ? 'Looking for your bracelet…'
    : status === 'bluetooth-off' ? 'Bluetooth is off.'
    : 'Connect your bracelet to begin.';

  return (
    <View style={styles.root}>
      <View style={styles.center}>
        <Pulse active={waiting} />
        <Text style={styles.title}>PiTrack</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
      </View>

      <View style={styles.bottom}>
        {error && !searching ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable
          onPress={onConnect}
          disabled={searching}
          style={({ pressed }) => [styles.button, (pressed || searching) && { opacity: 0.6 }]}
        >
          <Text style={styles.buttonText}>{label}</Text>
        </Pressable>

        <Text style={styles.hint}>Pico W bracelet powered on · Bluetooth on · within ~10 m</Text>

        <Pressable onPress={onDevMode} hitSlop={12} disabled={searching}>
          <Text style={styles.dev}>Dev mode — continue without bracelet</Text>
        </Pressable>

        {recording ? (
          <Pressable onPress={onStopRecording} hitSlop={12}>
            <Text style={styles.recording}>● Recording in progress — tap to stop</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

// Concentric ring that breathes while searching, sits still otherwise.
function Pulse({ active }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active) {
      v.stopAnimation();
      v.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(v, { toValue: 1, duration: 1600, easing: Easing.out(Easing.ease), useNativeDriver: true })
    );
    loop.start();
    return () => loop.stop();
  }, [active, v]);

  const ringStyle = {
    opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
    transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] }) }],
  };

  return (
    <View style={styles.pulseWrap}>
      {active ? <Animated.View style={[styles.ring, ringStyle]} /> : null}
      <View style={[styles.dot, { backgroundColor: active ? C.text : C.faint }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 28, paddingBottom: 24 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  pulseWrap: { width: 96, height: 96, alignItems: 'center', justifyContent: 'center', marginBottom: 36 },
  ring: { position: 'absolute', width: 96, height: 96, borderRadius: 48, borderWidth: 1.5, borderColor: C.text },
  dot: { width: 14, height: 14, borderRadius: 7 },
  title: { color: C.text, fontSize: 34, fontWeight: '600', letterSpacing: -0.5 },
  subtitle: { color: C.muted, fontSize: 16, marginTop: 10, textAlign: 'center' },
  bottom: { gap: 14 },
  error: { color: C.danger, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  button: { backgroundColor: C.text, borderRadius: 16, paddingVertical: 17, alignItems: 'center' },
  buttonText: { color: C.bg, fontSize: 17, fontWeight: '600' },
  hint: { color: C.faint, fontSize: 12, textAlign: 'center' },
  dev: { color: C.muted, fontSize: 14, textAlign: 'center', textDecorationLine: 'underline', marginTop: 6 },
  recording: { color: C.danger, fontSize: 13, textAlign: 'center', marginTop: 4 },
});
