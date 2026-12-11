// Hidden Test tools sheet (long-press DERIVATOR in the header). Not part of the normal app.
import { Modal, View, Text, Pressable, StyleSheet } from 'react-native';
import { C, T, S, BORDER, radius } from './theme';
import { PixelButton } from './Chrome';
import { setPrefs } from '../prefs';
import { resetSimToGps } from '../sim';

/** Props: visible, prefs (from prefs.js), onClose */
export default function TestTools({ visible, prefs, onClose }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={T.heading}>Test tools</Text>

          <Choice
            title="Location"
            value={prefs.location}
            options={[['gps', 'Real GPS'], ['joystick', 'Joystick']]}
            onChange={(v) => setPrefs({ location: v })}
          />
          {prefs.location === 'joystick' ? (
            <Pressable onPress={resetSimToGps} hitSlop={8}>
              <Text style={T.small}>▶ Move joystick position to my real GPS</Text>
            </Pressable>
          ) : null}
          <Text style={T.small}>Change location only while nothing is recording.</Text>

          <Choice
            title="Fake bracelet panel"
            value={prefs.fakeBracelet ? 'on' : 'off'}
            options={[['off', 'Off'], ['on', 'On']]}
            onChange={(v) => setPrefs({ fakeBracelet: v === 'on' })}
          />
          <Choice
            title="Dev mode (status panel, route data, game countdown)"
            value={prefs.dev ? 'on' : 'off'}
            options={[['off', 'Off'], ['on', 'On']]}
            onChange={(v) => setPrefs({ dev: v === 'on' })}
          />
          <Choice
            title="Game speed"
            value={prefs.fastGame ? 'fast' : 'normal'}
            options={[['normal', 'Minutes'], ['fast', '10–30 s']]}
            onChange={(v) => setPrefs({ fastGame: v === 'fast' })}
          />

          <PixelButton title="Close" filled onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

function Choice({ title, value, options, onChange }) {
  return (
    <View style={{ gap: S.sm }}>
      <Text style={T.small}>{title}</Text>
      <View style={{ flexDirection: 'row', gap: S.sm }}>
        {options.map(([v, label]) => {
          const on = v === value;
          return (
            <Pressable key={v} onPress={() => onChange(v)} style={[styles.opt, on && styles.optOn]}>
              <Text style={[T.label, { color: on ? C.bg : C.text }]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: C.bg, borderTopWidth: BORDER, borderColor: C.border, padding: S.lg, gap: S.lg, paddingBottom: S.xl },
  opt: { flex: 1, borderWidth: 2, borderColor: C.border, paddingVertical: S.sm, alignItems: 'center', ...radius },
  optOn: { backgroundColor: C.accent, borderColor: C.accent },
});
