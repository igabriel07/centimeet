/**
 * Θολό φόντο πίσω από pop-ups: θολώνει την οθόνη από πίσω (iOS/web μόνο του, Android μέσω BlurRoot)
 * και τη σκουραίνει ελαφρά, ώστε να ξεχωρίζει καθαρά το περιεχόμενο του pop-up.
 */
import { BlurView } from 'expo-blur';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useBlurTarget } from '@/lib/blurTarget';
import { useColorMode } from './ui';

/**
 * overlay: χρώμα πάνω από το θόλωμα (προεπιλογή: ελαφρύ σκούρο για pop-ups).
 * inPage: μέσα στην ίδια σελίδα (όχι σε Modal). Στο Android το θόλωμα «φωτογραφίζει» τον στόχο στη ρίζα,
 * που τότε περιέχει το ίδιο το BlurView → κρασάρει η εφαρμογή. Εκεί δείχνουμε μόνο το ημιδιάφανο χρώμα
 * (inPageOverlay, πιο αδιαφανές ώστε να «σβήνει» το περιεχόμενο από πίσω).
 */
export function BlurBackdrop({
  onPress,
  intensity = 25,
  overlay,
  inPage,
  inPageOverlay,
}: {
  onPress?: () => void;
  intensity?: number;
  overlay?: string;
  inPage?: boolean;
  inPageOverlay?: string;
}) {
  const mode = useColorMode();
  const blurTarget = useBlurTarget();
  const noBlur = inPage && Platform.OS === 'android';
  const tint = (noBlur ? inPageOverlay : undefined) ?? overlay ?? (mode === 'dark' ? 'rgba(0,0,0,0.4)' : 'rgba(0,0,0,0.2)');
  const layers = (
    <>
      {noBlur ? null : (
        <BlurView
          intensity={intensity}
          tint={mode}
          blurTarget={blurTarget}
          blurMethod={blurTarget ? 'dimezisBlurViewSdk31Plus' : 'none'}
          style={StyleSheet.absoluteFill}
        />
      )}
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
