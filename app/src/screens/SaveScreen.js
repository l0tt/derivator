import { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator, useWindowDimensions } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import QRCode from 'react-native-qrcode-svg';
import { useKeepAwake } from 'expo-keep-awake';
import { C, num } from '../ui/theme';
import { getExplored } from '../explore';
import { saveToFrames, lonLatToCell } from '../savecode';

const FRAME_MS = 350; // how long each QR frame is shown

/**
 * "Load on computer": your explored map (stored only on this phone) as a looping
 * sequence of QR codes. The website (../index.html + ../webapp/) reads them with the webcam.
 */
export default function SaveScreen({ onClose }) {
  useKeepAwake();
  const { width } = useWindowDimensions();
  const [explored, setExplored] = useState(null);
  const [frame, setFrame] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    getExplored().then(setExplored).catch((e) => setExplored({ error: e.message }));
  }, []);

  const frames = useMemo(
    () => (explored?.cells ? saveToFrames({ cells: explored.cells, markers: explored.markers }) : []),
    [explored]
  );

  useEffect(() => {
    if (paused || frames.length < 2) return;
    const t = setInterval(() => setFrame((f) => (f + 1) % frames.length), FRAME_MS);
    return () => clearInterval(t);
  }, [paused, frames.length]);

  const qrSize = Math.min(width - 56, 340);

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Pressable onPress={onClose} hitSlop={12}><Text style={styles.back}>‹ Back</Text></Pressable>
        <Text style={styles.title}>My map</Text>
        <View style={{ width: 52 }} />
      </View>

      {!explored ? (
        <View style={styles.center}><ActivityIndicator color={C.muted} /></View>
      ) : explored.error ? (
        <View style={styles.center}><Text style={styles.empty}>{explored.error}</Text></View>
      ) : (
        <>
          <View style={styles.statsRow}>
            <Stat label="Cells uncovered" value={explored.count.toLocaleString()} />
            <Stat label="Explored" value={`${explored.km2.toFixed(2)} km²`} />
            <Stat label="Markers" value={String(explored.markers.length)} />
          </View>

          {explored.count === 0 && explored.markers.length === 0 ? (
            <View style={styles.center}>
              <Text style={styles.empty}>Nothing explored yet.{'\n'}Start a route and walk – the map fills in as you go.</Text>
            </View>
          ) : (
            <>
              <View style={styles.preview}>
                <CellPreview cells={explored.cells} markers={explored.markers} />
              </View>

              <Pressable onPress={() => setPaused((p) => !p)} style={styles.qrWrap}>
                <QRCode value={frames[frame] || ' '} size={qrSize} ecl="L" quietZone={14} backgroundColor="#FFFFFF" color="#000000" />
              </Pressable>
              <Text style={[styles.frameLabel, num]}>
                {paused ? 'Paused · tap to continue' : `Frame ${frame + 1}/${frames.length} · tap to pause`}
              </Text>
              <Text style={styles.hint}>
                Open the PiTrack website on a computer → Press Start → hold this screen in front of the webcam.
                Your map stays on this phone.
              </Text>
            </>
          )}
        </>
      )}
    </View>
  );
}

function Stat({ label, value }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, num]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

// Pixel preview of the explored cells (blocks of cells when the area is large) + red marker dots.
function CellPreview({ cells, markers }) {
  const [size, setSize] = useState(null);
  const content = useMemo(() => {
    const markerCells = markers.map((m) => lonLatToCell(m.lat, m.lon));
    const all = cells.concat(markerCells);
    if (!size || !all.length) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of all) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    const block = Math.max(1, Math.ceil(Math.max(maxX - minX + 1, maxY - minY + 1) / 90));
    const bw = Math.floor((maxX - minX) / block) + 1, bh = Math.floor((maxY - minY) / block) + 1;
    const px = Math.min((size.w - 16) / bw, (size.h - 16) / bh);
    const offX = (size.w - bw * px) / 2, offY = (size.h - bh * px) / 2;
    const blocks = new Set(cells.map(([x, y]) => `${Math.floor((x - minX) / block)},${Math.floor((y - minY) / block)}`));
    const dot = Math.max(px * 1.5, 6);
    return [
      ...[...blocks].map((k) => {
        const [bx, by] = k.split(',').map(Number);
        return <Rect key={k} x={offX + bx * px} y={offY + by * px} width={px + 0.5} height={px + 0.5} fill={C.ok} />;
      }),
      ...markerCells.map(([x, y], i) => {
        const cx = offX + (Math.floor((x - minX) / block) + 0.5) * px, cy = offY + (Math.floor((y - minY) / block) + 0.5) * px;
        return <Rect key={`m${i}`} x={cx - dot / 2} y={cy - dot / 2} width={dot} height={dot} fill={C.danger} stroke={C.bg} strokeWidth={1.5} />;
      }),
    ];
  }, [size, cells, markers]);

  return (
    <View style={{ flex: 1 }} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {size ? <Svg width={size.w} height={size.h}>{content}</Svg> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 20, paddingBottom: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8 },
  back: { color: C.text, fontSize: 17, width: 52 },
  title: { color: C.text, fontSize: 17, fontWeight: '600' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  empty: { color: C.muted, fontSize: 15, textAlign: 'center', lineHeight: 22 },
  statsRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
  stat: { flex: 1, backgroundColor: C.surface, borderRadius: 14, padding: 14 },
  statValue: { color: C.text, fontSize: 22, fontWeight: '600' },
  statLabel: { color: C.muted, fontSize: 13, marginTop: 2 },
  preview: { flex: 1, minHeight: 90, marginTop: 12, borderRadius: 14, backgroundColor: C.surface, overflow: 'hidden' },
  qrWrap: { alignSelf: 'center', marginTop: 14, borderRadius: 10, overflow: 'hidden' },
  frameLabel: { color: C.muted, fontSize: 13, textAlign: 'center', marginTop: 10 },
  hint: { color: C.faint, fontSize: 12, textAlign: 'center', marginTop: 8, lineHeight: 17 },
});
