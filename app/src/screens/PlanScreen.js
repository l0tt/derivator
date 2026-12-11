import { useEffect, useRef, useState } from 'react';
import {
  View, Text, TextInput, Pressable, StyleSheet, ActivityIndicator, Keyboard, ScrollView,
} from 'react-native';
import * as Location from 'expo-location';
import { C, radius } from '../ui/theme';
import { Header, StatusFooter } from '../ui/Chrome';
import { searchPlaces, autocompletePlaces, fetchRoute, hasOrsKey } from '../nav';
import { isJoystick } from '../prefs';
import { getSimPos } from '../sim';

async function getHere() {
  if (isJoystick()) {
    const s = await getSimPos(); // Test tools → Joystick: plan from the fake position
    return { lat: s.lat, lon: s.lon };
  }
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') throw new Error('Location permission is needed to plan a route.');
  const p =
    (await Location.getLastKnownPositionAsync({ maxAge: 60000, requiredAccuracy: 100 })) ||
    (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
  return { lat: p.coords.latitude, lon: p.coords.longitude };
}

/** "Where to?" → pick a result → route preview → Start. */
export default function PlanScreen({ header, onStart, footer }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [plan, setPlan] = useState(null); // { dest, route }
  const [loading, setLoading] = useState(null); // 'search' | 'route' | 'start'
  const [error, setError] = useState(null);
  const [suggesting, setSuggesting] = useState(false);
  const here = useRef(null);        // current position, to rank nearby places first
  const skipSuggest = useRef(false); // don't re-suggest after picking a result
  const pending = useRef(null);      // AbortController of the running suggestion request

  // get the position once, in the background
  useEffect(() => {
    if (hasOrsKey()) getHere().then((p) => (here.current = p)).catch(() => {});
  }, []);

  // dropdown: suggestions while typing (debounced, outdated requests cancelled)
  useEffect(() => {
    if (skipSuggest.current) {
      skipSuggest.current = false;
      return;
    }
    const text = query.trim();
    pending.current?.abort();
    if (!hasOrsKey() || plan || text.length < 3) {
      setResults([]);
      setSuggesting(false);
      return;
    }
    const timer = setTimeout(async () => {
      const controller = new AbortController();
      pending.current = controller;
      setSuggesting(true);
      try {
        setResults(await autocompletePlaces(text, here.current, controller.signal));
        setError(null);
      } catch (e) {
        if (e.name !== 'AbortError') setResults([]);
      } finally {
        if (pending.current === controller) setSuggesting(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [query, plan]);

  const search = async () => {
    if (!query.trim()) return;
    Keyboard.dismiss();
    setError(null);
    setPlan(null);
    setLoading('search');
    try {
      pending.current?.abort();
      const found = await searchPlaces(query.trim(), here.current);
      setResults(found);
      if (!found.length) setError('Nothing found. Try a street, place or city.');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(null);
    }
  };

  const choose = async (dest) => {
    Keyboard.dismiss();
    pending.current?.abort();
    skipSuggest.current = true;
    setQuery(dest.label);
    setError(null);
    setResults([]);
    setLoading('route');
    try {
      const from = await getHere(); // fresh position for the route start
      here.current = from;
      const route = await fetchRoute(from, dest);
      setPlan({ dest, route });
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(null);
    }
  };

  const start = async () => {
    setLoading('start');
    const err = await onStart(plan.dest, plan.route);
    setLoading(null);
    if (err) setError(err);
  };

  const clear = () => {
    setPlan(null);
    setResults([]);
    setQuery('');
    setError(null);
  };

  return (
    <View style={styles.root}>
      <Header {...header} />

      <View style={styles.body}>
        <Text style={styles.title}>Where to?</Text>

        {!hasOrsKey() ? (
          <Text style={styles.error}>
            No OpenRouteService key yet. Add EXPO_PUBLIC_ORS_KEY to .env.local and rebuild (see README).
          </Text>
        ) : (
          <View style={styles.inputWrap}>
            <TextInput
              value={query}
              onChangeText={(t) => { setQuery(t); setPlan(null); }}
              onSubmitEditing={search}
              placeholder="Street, place or city"
              placeholderTextColor={C.faint}
              returnKeyType="search"
              autoCorrect={false}
              style={styles.input}
            />
            {loading === 'search' || suggesting ? <ActivityIndicator color={C.muted} style={styles.inputIcon} /> : null}
            {!loading && !suggesting && (query || plan) ? (
              <Pressable onPress={clear} hitSlop={10} style={styles.inputIcon}>
                <Text style={styles.clear}>✕</Text>
              </Pressable>
            ) : null}
          </View>
        )}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {results.length > 0 && (
          <ScrollView style={styles.results} keyboardShouldPersistTaps="handled">
            {results.map((r, i) => {
              const [name, ...rest] = r.label.split(', ');
              return (
                <Pressable key={`${r.lat},${r.lon},${i}`} onPress={() => choose(r)}
                  style={({ pressed }) => [styles.result, i === results.length - 1 && { borderBottomWidth: 0 },
                    pressed && { backgroundColor: C.line }]}>
                  <Text style={styles.resultName} numberOfLines={1}>{name}</Text>
                  {rest.length ? <Text style={styles.resultSub} numberOfLines={1}>{rest.join(', ')}</Text> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        )}

        {loading === 'route' ? (
          <View style={styles.center}><ActivityIndicator color={C.muted} /></View>
        ) : null}

        {plan && (
          <View style={styles.planCard}>
            <Text style={styles.planDest} numberOfLines={2}>{plan.dest.label}</Text>
          </View>
        )}
      </View>

      {plan ? (
        <Pressable onPress={start} disabled={loading === 'start'}
          style={({ pressed }) => [styles.startBtn, (pressed || loading === 'start') && { opacity: 0.7 }]}>
          <Text style={styles.startText}>{loading === 'start' ? 'Starting…' : 'Start'}</Text>
        </Pressable>
      ) : footer ? (
        <StatusFooter {...footer} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 24, paddingBottom: 16 },
  body: { flex: 1, paddingTop: 40 },
  title: { color: C.text, fontSize: 34, fontWeight: '600', letterSpacing: -0.5, marginBottom: 18 },
  inputWrap: { justifyContent: 'center' },
  input: {
    borderWidth: 2, borderColor: C.line, color: C.text, fontSize: 17, ...radius,
    paddingHorizontal: 16, paddingVertical: 15, paddingRight: 44,
  },
  inputIcon: { position: 'absolute', right: 14 },
  clear: { color: C.muted, fontSize: 15 },
  error: { color: C.danger, fontSize: 14, marginTop: 12, lineHeight: 20 },
  results: { marginTop: 8, maxHeight: 340, borderWidth: 2, borderColor: C.line, ...radius },
  result: { paddingVertical: 12, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  resultName: { color: C.text, fontSize: 16, fontWeight: '500' },
  resultSub: { color: C.muted, fontSize: 13, marginTop: 2 },
  center: { paddingTop: 40, alignItems: 'center' },
  planCard: { marginTop: 20, borderWidth: 2, borderColor: C.line, ...radius, padding: 18 },
  planDest: { color: C.text, fontSize: 17, fontWeight: '500', lineHeight: 23 },
  startBtn: { backgroundColor: C.text, ...radius, paddingVertical: 18, alignItems: 'center' },
  startText: { color: C.bg, fontSize: 18, fontWeight: '600' },
});
