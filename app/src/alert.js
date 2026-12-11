import { AppState } from 'react-native';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';

// iOS only plays haptics for an app that is open on screen.
// When the app is in the background / the phone is locked, we post a local
// notification instead – iOS vibrates for it (if sound/vibration is enabled
// for Derivator in Settings > Notifications).

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function requestAlertPermission() {
  const { status } = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowSound: true },
  });
  return status === 'granted';
}

async function pulses(n) {
  for (let i = 0; i < n; i++) {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    if (i < n - 1) await new Promise((r) => setTimeout(r, 220));
  }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// A "long" buzz: iOS has no long vibration for apps, so rapid heavy impacts (~600 ms) feel like one.
async function longBuzz(ms = 600) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    await wait(40);
  }
}

const PATTERNS = {
  // game signals – same feel as the bracelet patterns
  short1: async () => pulses(1),
  short2: async () => pulses(2),
  long1: async () => longBuzz(),
  long2: async () => { await longBuzz(); await wait(350); await longBuzz(); },
  tap: async () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
  success: async () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
  warning: async () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning),
  // navigation cues: count the pulses – 1 = left, 2 = right
  left: async () => pulses(1),
  right: async () => pulses(2),
  alert: async () => {
    // three strong pulses
    for (let i = 0; i < 3; i++) {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      await new Promise((r) => setTimeout(r, 180));
    }
  },
};

/**
 * Vibrate the phone.
 * @param {string} pattern  tap | success | warning | alert
 * @param {string} message  shown in the notification when the app is in background
 */
export async function buzz(pattern = 'tap', message = 'Derivator') {
  try {
    if (AppState.currentState === 'active') {
      await (PATTERNS[pattern] || PATTERNS.tap)();
    } else {
      await Notifications.scheduleNotificationAsync({
        content: { title: 'Derivator', body: message, sound: true },
        trigger: null,
      });
    }
  } catch (e) {
    console.warn('buzz failed', e);
  }
}

// Bracelet pattern byte → phone haptic of the same feel (phone-only mode and the fake bracelet).
const BRACELET_TO_PHONE = {
  1: 'short1', 2: 'short2', 3: 'alert', 4: 'long1', 5: 'success',
  6: 'long1', 7: 'long1', 8: 'long1', 9: 'long1', 10: 'long2',
};

/** Play a bracelet pattern on the phone instead (pattern 0 = stop → nothing). */
export async function buzzBraceletPattern(pattern, message = 'Derivator') {
  const key = BRACELET_TO_PHONE[pattern];
  if (key) await buzz(key, message);
}
