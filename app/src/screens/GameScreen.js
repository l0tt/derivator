import { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import { C, T, S, formatDuration, num, radius } from '../ui/theme';
import { Header, PixelButton } from '../ui/Chrome';
import { getGame, getGameDef, tickGame } from '../game';

/**
 * The running game (and its end screen).
 * Props: header, showDebug (Test tools on → countdown + last signal), onStop, onDone, onToComputer
 * The game itself runs in game.js – also with the phone locked.
 */
export default function GameScreen({ header, showDebug, onStop, onDone, onToComputer }) {
  useKeepAwake(); // phone vibrations need the app on screen
  const [game, setGame] = useState(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const load = async () => {
      await tickGame(); // foreground timer – the location task ticks too
      setGame(await getGame());
      setNow(Date.now());
    };
    load();
    const t = setInterval(load, 1000);
    return () => clearInterval(t);
  }, []);

  if (!game) return null;
  const def = getGameDef(game.id);
  const ended = !!game.endedAt;
  const elapsed = (game.endedAt || now) - game.startedAt;

  return (
    <View style={styles.root}>
      <Header {...header} />
      <View style={styles.center}>
        <Text style={T.small}>{ended ? 'Game over' : 'Now playing'}</Text>
        <Text style={[T.title, { marginTop: S.md }]}>{def?.name}</Text>
        <Text style={[T.heading, num, { marginTop: S.lg, color: C.accent }]}>{formatDuration(elapsed)}</Text>
        <Text style={[T.small, { marginTop: S.sm }]}>{game.count} signals</Text>

        {showDebug && !ended ? (
          <View style={styles.debug}>
            <Text style={T.small}>Next in {Math.max(0, Math.round((game.nextSignalAt - now) / 1000))} s</Text>
            <Text style={T.small}>Last: {game.lastSignal ? game.lastSignal.label : '—'}</Text>
          </View>
        ) : null}
      </View>

      {ended ? (
        <View style={{ gap: S.sm }}>
          <PixelButton title="This walk to computer" onPress={onToComputer} />
          <PixelButton title="Done" filled onPress={onDone} />
        </View>
      ) : (
        <PixelButton title="Stop" color={C.danger} onPress={onStop} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: S.md, paddingBottom: S.md, gap: S.lg },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  debug: { marginTop: S.xl, padding: S.md, borderWidth: 2, borderColor: C.line, gap: S.sm, alignSelf: 'stretch', ...radius },
});
