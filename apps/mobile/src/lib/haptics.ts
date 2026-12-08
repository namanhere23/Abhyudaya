import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

/**
 * Haptics confirm, never decorate (APP_REDESIGN.md §2.7). Silent on web and never throws: a phone
 * without a vibration motor simply feels nothing.
 */
const enabled = Platform.OS === 'ios' || Platform.OS === 'android';

function run(fn: () => Promise<void>) {
  if (!enabled) return;
  fn().catch(() => undefined);
}

export const haptic = {
  /** A choice was made: a chip, a tab, a keypad digit. */
  select: () => run(() => Haptics.selectionAsync()),
  /** Something was saved or sent. */
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** Something was refused (wrong PIN, rejected change). */
  warn: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  /** A real milestone: a personal best, the sun clearing the horizon on first launch. */
  milestone: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)),
};
