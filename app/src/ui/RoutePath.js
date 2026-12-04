import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Polyline, Circle } from 'react-native-svg';
import { C } from './theme';

/**
 * The walked path on its own – no map. North is up, proportions are kept
 * (simple flat projection, fine for walking distances).
 */
export default function RoutePath({ points }) {
  const [size, setSize] = useState(null);
  const pad = 28;

  let content = null;
  if (size) {
    const lat0 = (points.reduce((s, p) => s + p.lat, 0) / points.length) * (Math.PI / 180);
    const xy = points.map((p) => [p.lon * Math.cos(lat0), -p.lat]); // x east, y south (screen)
    const xs = xy.map((q) => q[0]), ys = xy.map((q) => q[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const w = maxX - minX || 1e-9, h = maxY - minY || 1e-9;
    const scale = Math.min((size.w - 2 * pad) / w, (size.h - 2 * pad) / h);
    const offX = (size.w - w * scale) / 2, offY = (size.h - h * scale) / 2;
    const pts = xy.map(([x, y]) => [offX + (x - minX) * scale, offY + (y - minY) * scale]);
    const [sx, sy] = pts[0], [ex, ey] = pts[pts.length - 1];

    content = (
      <Svg width={size.w} height={size.h}>
        <Polyline
          points={pts.map((q) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' ')}
          fill="none" stroke={C.text} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round"
        />
        <Circle cx={sx} cy={sy} r={7} fill={C.ok} stroke={C.bg} strokeWidth={3} />
        <Circle cx={ex} cy={ey} r={7} fill={C.danger} stroke={C.bg} strokeWidth={3} />
      </Svg>
    );
  }

  return (
    <View style={{ flex: 1 }}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {content}
    </View>
  );
}
