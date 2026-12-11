// Shared bits of the screens – same look as the website (simple, a little handmade, orange highlight):
//   Header (Derivator = home + Phone/Bracelet badge), Menu (▶ cursor options), PixelButton, StatusFooter.
// Restyle freely – logic lives elsewhere (see UI-GUIDE.md).
import { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { C, T, S, BORDER, timeAgo, radius, hand } from './theme';

/**
 * Props:
 *   ble          { status, lastEvent } from ble.js
 *   playMode     'bracelet' | 'phone'
 *   onModeMenu   tap on the badge (switch bracelet / phone)
 *   onHome       tap on "Derivator" → back to Home (swiping right does the same, see App.js)
 *   onTestTools  long-press on "Derivator" (hidden Test tools)
 *   right        optional extra element
 */
export function Header({ ble, playMode, onModeMenu, onHome, onTestTools, right }) {
  const connected = ble.status === 'connected';
  const phone = playMode === 'phone';
  const label = phone ? 'Phone' : connected ? 'Bracelet' : 'Searching…';
  const dot = phone ? C.text : connected ? C.ok : C.warn;
  return (
    <View style={styles.header}>
      <Pressable onPress={onHome} onLongPress={onTestTools} delayLongPress={600} hitSlop={8} style={styles.brand}>
        <Text style={T.label}>Derivator</Text>
      </Pressable>
      <View style={styles.headerRight}>
        {right}
        <Pressable onPress={onModeMenu} hitSlop={10} style={styles.badge}>
          <View style={[styles.badgeDot, { backgroundColor: dot }]} />
          <Text style={T.small}>{label}</Text>
        </Pressable>
      </View>
    </View>
  );
}

/**
 * Text menu with a ▶ cursor, like the website.
 *   items  [{ key, label, sub?, onPress, color? }]
 * The cursor follows the finger (pressed item); `selected` keeps it on one item.
 */
export function Menu({ items, selected }) {
  const [pressed, setPressed] = useState(null);
  return (
    <View style={{ gap: S.md }}>
      {items.map((it) => {
        const on = (pressed ?? selected) === it.key;
        return (
          <Pressable
            key={it.key}
            onPress={it.onPress}
            onPressIn={() => setPressed(it.key)}
            onPressOut={() => setPressed(null)}
            style={styles.menuItem}
          >
            <Text style={[T.heading, styles.cursor, { opacity: on ? 1 : 0 }]}>▶</Text>
            <View style={{ flex: 1 }}>
              <Text style={[T.heading, on && { color: C.accent }, it.color && { color: it.color }]}>{it.label}</Text>
              {it.sub ? <Text style={[T.small, { marginTop: 4 }]}>{it.sub}</Text> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Hand-drawn button: ink border, slight tilt; `filled` = orange background; `color` e.g. C.danger. */
export function PixelButton({ title, onPress, filled, color, disabled, style, tilt = 0 }) {
  const c = color || (filled ? C.accent : C.text);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        hand(tilt),
        { borderColor: c, backgroundColor: filled ? c : C.bg },
        (pressed || disabled) && { opacity: 0.6 },
        style,
      ]}
    >
      <Text style={[T.label, { color: filled ? C.bg : c }]}>{title}</Text>
    </Pressable>
  );
}

/**
 * Status panel at the bottom of Home. Tap its title to open/close it.
 *   open, onToggle  open state (saved in prefs)
 *   dev             always true here – the panel only shows in Dev mode
 */
export function StatusFooter({ ble, onTestBuzz, onShowData, open, onToggle, dev }) {
  return (
    <View style={styles.footer}>
      <Pressable onPress={onToggle} hitSlop={8} style={[styles.row, open && styles.rowLine]}>
        <Text style={T.label}>Status</Text>
        <Text style={T.small}>{open ? 'Hide ▾' : 'Show ▸'}</Text>
      </Pressable>
      {open ? (
        <>
      <Row label="Last signal">
        <Text style={[T.small, styles.value]} numberOfLines={1}>
          {ble.lastEvent ? `${ble.lastEvent.msg || ble.lastEvent.type} · ${timeAgo(ble.lastEvent.at)}` : '—'}
        </Text>
      </Row>
      {dev ? (
        <Row label="Route data">
          <Pressable onPress={onShowData} hitSlop={10}><Text style={T.label}>View</Text></Pressable>
        </Row>
      ) : null}
      <Row label="Vibration" last>
        <Pressable onPress={onTestBuzz} hitSlop={10}><Text style={T.label}>Test</Text></Pressable>
      </Row>
        </>
      ) : null}
    </View>
  );
}

function Row({ label, children, last }) {
  return (
    <View style={[styles.row, !last && styles.rowLine]}>
      <Text style={T.small}>{label}</Text>
      <View style={styles.rowRight}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: S.sm },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: S.sm },
  brand: { flexDirection: 'row', alignItems: 'center', gap: S.sm },
  badge: {
    flexDirection: 'row', alignItems: 'center', gap: S.sm, ...radius,
    borderWidth: 2, borderColor: C.border, paddingHorizontal: S.sm + 2, paddingVertical: 5,
  },
  badgeDot: { width: 8, height: 8, borderRadius: 4 },

  menuItem: { flexDirection: 'row', alignItems: 'flex-start' },
  cursor: { width: 30, color: C.accent },

  button: { borderWidth: BORDER, paddingVertical: S.md, paddingHorizontal: S.md, alignItems: 'center', ...radius },

  footer: { borderWidth: 2, borderColor: C.line, paddingHorizontal: S.md, ...radius },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, gap: S.md },
  rowLine: { borderBottomWidth: 2, borderBottomColor: C.line },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: S.md, flexShrink: 1 },
  value: { color: C.text, flexShrink: 1 },
});
