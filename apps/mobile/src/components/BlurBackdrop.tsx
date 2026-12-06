/**
 * Θολό φόντο πίσω από pop-ups: θολώνει την οθόνη από πίσω (iOS/web μόνο του, Android μέσω BlurRoot)
 * και τη σκουραίνει ελαφρά, ώστε να ξεχωρίζει καθαρά το περιεχόμενο του pop-up.
 */
import { BlurView } from 'expo-blur';
import { Pressable, StyleSheet, View } from 'react-native';
import { useBlurTarget } from '@/lib/blurTarget';
import { useColorMode } from './ui';

export function BlurBackdrop({ onPress, intensity = 25 }: { onPress?: () => void; intensity?: number }) {
  const mode = useColorMode();
  const blurTarget = useBlurTarget();
  const tint = mode === 'dark' ? 'rgba(0,0,0,0.4)' : 'rgba(0,0,0,0.2)';
  const layers = (
    <>
      <BlurView
        intensity={intensity}
        tint={mode}
        blurTarget={blurTarget}
        blurMethod={blurTarget ? 'dimezisBlurViewSdk31Plus' : 'none'}
        style={StyleSheet.absoluteFill}
      />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: tint }]} />
    </>
  );
  return onPress ? (
    <Pressable style={StyleSheet.absoluteFill} onPress={onPress} accessibilityLabel="close">
      {layers}
    </Pressable>
  ) : (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {layers}
    </View>
  );
}
