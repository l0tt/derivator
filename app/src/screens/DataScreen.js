import { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, ActivityIndicator, Share } from 'react-native';
import { C } from '../ui/theme';
import { getLatestTrackWithPoints, getPointsForTrack, getMarkersForTrack } from '../db';
import { buildBody, isDummyServer } from '../sync';
import { SERVER_URL } from '../config';
import RouteMap from '../ui/RouteMap';
import RoutePath from '../ui/RoutePath';

const TABS = ['Map', 'Path', 'Data'];
const PREVIEW_POINTS = 25; // how many points to print in the Data tab (Share exports all)

/** Testing view: the last recorded route and exactly what would be sent to the server. */
export default function DataScreen({ onClose }) {
  const [tab, setTab] = useState('Map');
  const [track, setTrack] = useState(null);
  const [points, setPoints] = useState(null);
  const [markers, setMarkers] = useState([]);

  useEffect(() => {
    (async () => {
      const t = await getLatestTrackWithPoints();
      setTrack(t);
      setPoints(t ? await getPointsForTrack(t.id) : []);
      setMarkers(t ? await getMarkersForTrack(t.id) : []);
    })();
  }, []);

  const body = useMemo(() => (points ? buildBody(points) : null), [points]);
  const json = useMemo(() => (body ? JSON.stringify(body) : ''), [body]);

  const shareAll = () => Share.share({ message: JSON.stringify(body, null, 2) });

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Pressable onPress={onClose} hitSlop={12}><Text style={styles.back}>‹ Back</Text></Pressable>
        <Text style={styles.title}>Route data</Text>
        <View style={{ width: 52 }} />
      </View>

      {points === null ? (
        <View style={styles.center}><ActivityIndicator color={C.muted} /></View>
      ) : points.length < 2 ? (
        <View style={styles.center}>
          <Text style={styles.empty}>No recorded route yet.{'\n'}Points are saved every 5 m while you walk{'\n'}with good GPS – indoors there may be none.</Text>
        </View>
      ) : (
        <>
          <Text style={styles.meta}>
            {new Date(track.started_at).toLocaleString()} · {points.length} points
          </Text>

          <View style={styles.tabs}>
            {TABS.map((t) => (
              <Pressable key={t} onPress={() => setTab(t)} style={[styles.tab, tab === t && styles.tabOn]}>
                <Text style={[styles.tabText, tab === t && styles.tabTextOn]}>{t}</Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.panel}>
            {tab === 'Map' && <RouteMap points={points} markers={markers} />}
            {tab === 'Path' && <RoutePath points={points} />}
            {tab === 'Data' && (
              <ScrollView contentContainerStyle={{ padding: 14 }}>
                <Text style={styles.req}>
                  POST {isDummyServer() ? '(dummy server – nothing is sent)' : SERVER_URL}
                </Text>
                <Text style={styles.req}>
                  {points.length} points · {(json.length / 1024).toFixed(1)} KB JSON
                </Text>
                <Text style={styles.code} selectable>
                  {JSON.stringify(
                    { ...body, points: body.points.slice(0, PREVIEW_POINTS) },
                    null,
                    2
                  )}
                  {points.length > PREVIEW_POINTS ? `\n… ${points.length - PREVIEW_POINTS} more points` : ''}
                </Text>
              </ScrollView>
            )}
          </View>

          {tab === 'Data' && (
            <Pressable onPress={shareAll} style={({ pressed }) => [styles.share, pressed && { opacity: 0.7 }]}>
              <Text style={styles.shareText}>Share full JSON</Text>
            </Pressable>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 20, paddingBottom: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8 },
  back: { color: C.text, fontSize: 17, width: 52 },
  title: { color: C.text, fontSize: 17, fontWeight: '600' },
  meta: { color: C.muted, fontSize: 13, textAlign: 'center', marginTop: 10 },
  tabs: { flexDirection: 'row', backgroundColor: C.surface, borderRadius: 10, padding: 3, marginTop: 14 },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  tabOn: { backgroundColor: C.line },
  tabText: { color: C.muted, fontSize: 14, fontWeight: '500' },
  tabTextOn: { color: C.text },
  panel: { flex: 1, marginTop: 14, borderRadius: 16, overflow: 'hidden', backgroundColor: C.surface },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  empty: { color: C.muted, fontSize: 15, textAlign: 'center', lineHeight: 22 },
  req: { color: C.warn, fontSize: 12, fontFamily: 'Menlo', marginBottom: 4 },
  code: { color: C.text, fontSize: 11, fontFamily: 'Menlo', marginTop: 8, lineHeight: 15 },
  share: { marginTop: 12, borderWidth: 1, borderColor: C.line, borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  shareText: { color: C.text, fontSize: 16, fontWeight: '600' },
});
