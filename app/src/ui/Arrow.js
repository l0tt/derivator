import { View, StyleSheet, Animated } from 'react-native';
import { C } from './theme';

const ROTATION = { straight: '0deg', left: '-90deg', right: '90deg', uturn: '180deg' };

/**
 * Big arrow drawn from plain views: head (triangle) + shaft. Points up, rotated per direction.
 * `rotate` (optional): a rotation like '45deg' or an Animated interpolation – used instead of `direction`
 * (NavigateScreen uses it to turn the arrow like a compass needle).
 */
export default function Arrow({ direction = 'straight', size = 220, color = C.text, rotate }) {
  const head = size * 0.5;
  const shaftW = size * 0.16;
  const shaftH = size * 0.42;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{ alignItems: 'center', transform: [{ rotate: rotate ?? ROTATION[direction] ?? '0deg' }] }}>
        <View
          style={[
            styles.head,
            {
              borderLeftWidth: head / 2,
              borderRightWidth: head / 2,
              borderBottomWidth: head * 0.8,
              borderBottomColor: color,
            },
          ]}
        />
        <View style={{ width: shaftW, height: shaftH, backgroundColor: color, borderBottomLeftRadius: 4, borderBottomRightRadius: 4 }} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: {
    width: 0,
    height: 0,
    backgroundColor: 'transparent',
    borderStyle: 'solid',
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
});
