import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { T, S } from '../ui/theme';
import { Header, Menu, StatusFooter } from '../ui/Chrome';

/**
 * Pick a mode: ROUTE (walk to a place, the bracelet tells you where to turn), GAME (zine games),
 * or TO COMPUTER (all your walks as QR codes for the website).
 * Props: header (props for <Header>), footer (props for <StatusFooter>, null = hidden), onRoute, onGame, onToComputer
 */
export default function HomeScreen({ header, footer, onRoute, onGame, onToComputer }) {
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.root}>
      <Header {...header} />
      <View style={styles.menu}>
        <Text style={[T.small, { marginBottom: S.lg }]}>Choose a mode</Text>
        <Menu
          items={[
            { key: 'route', label: 'Route', sub: 'Pick a place. Feel where to turn.', onPress: onRoute },
            { key: 'game', label: 'Game', sub: 'Games from the zine.', onPress: onGame },
            { key: 'computer', label: 'To computer', sub: 'All your walks → the website map.', onPress: onToComputer },
          ]}
        />
      </View>
      {footer ? <StatusFooter {...footer} /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flexGrow: 1, paddingHorizontal: S.md, paddingBottom: S.md, gap: S.lg },
  menu: { flex: 1, justifyContent: 'center', paddingVertical: S.xl },
});
