import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import * as Device from 'expo-device';

/**
 * How much motion this phone gets (APP_REDESIGN.md §2.7):
 *   full     everything, including the first-launch dawn
 *   lite     crossfades only: the OS "reduce motion" setting, or a low-end phone
 */
export type MotionLevel = 'full' | 'lite';

/** Below this RAM, or before Android 10 (API 29), the phone is treated as low-end. */
const LOW_END_BYTES = 3 * 1024 ** 3;
const LOW_END_ANDROID_API = 29;

export function isLowEndDevice(info: {
  os: string;
  totalMemory: number | null;
  apiLevel: number | null;
}): boolean {
  if (info.totalMemory !== null && info.totalMemory > 0 && info.totalMemory < LOW_END_BYTES) return true;
  if (info.os === 'android' && info.apiLevel !== null && info.apiLevel < LOW_END_ANDROID_API) return true;
  return false;
}

export const LOW_END = isLowEndDevice({
  os: Platform.OS,
  totalMemory: Device.totalMemory ?? null,
  apiLevel: Device.platformApiLevel ?? null,
});

/** Follows the OS reduce-motion switch live, so turning it on mid-session takes effect at once. */
export function useMotionLevel(): MotionLevel {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => alive && setReduced(v));
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduced || LOW_END ? 'lite' : 'full';
}
