import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { T, S } from '../ui/theme';
import { Header, Menu } from '../ui/Chrome';
import { GAMES } from '../config';

/**
 * List of games (GAMES in config.js). Props: header, onPick(gameId)
 */
export default function GameListScreen({ header, onPick }) {
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.root}>
      <Header {...header} />
      <Text style={T.small}>Pick a game</Text>
      <Menu
        items={GAMES.map((g) => ({
          key: g.id,
          label: g.name,
          sub: g.rules,
          onPress: () => onPick(g.id),
        }))}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flexGrow: 1, paddingHorizontal: S.md, paddingBottom: S.md, gap: S.lg },
});
