import { AppState } from 'react-native';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';

// iOS only plays haptics for an app that is open on screen.
// When the app is in the background / the phone is locked, we post a local
// notification instead – iOS vibrates for it (if sound/vibration is enabled
// for PiTrack in Settings > Notifications).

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

const PATTERNS = {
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
export async function buzz(pattern = 'tap', message = 'PiTrack') {
  try {
    if (AppState.currentState === 'active') {
      await (PATTERNS[pattern] || PATTERNS.tap)();
    } else {
      await Notifications.scheduleNotificationAsync({
        content: { title: 'PiTrack', body: message, sound: true },
        trigger: null,
      });
    }
  } catch (e) {
    console.warn('buzz failed', e);
  }
}
