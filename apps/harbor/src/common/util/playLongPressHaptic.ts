import * as Haptics from 'expo-haptics';
import { isAndroid } from './platform';

export function playLongPressHaptic() {
  if (isAndroid) {
    void Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Long_Press);
  } else {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  }
}
