/**
 * Περιγραφή «κλειστή» σε μία γραμμή (με «…») και μια τελεία στο χρώμα της εφαρμογής που αναβοσβήνει
 * μέχρι να ανοίξει ολόκληρη. Αν το κείμενο χωράει σε μία γραμμή: σκέτο κείμενο, χωρίς τελεία.
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Easing, Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { AppText as Text, useTheme } from './ui';

/** Όσες έχουν ήδη ανοιχτεί σε αυτή τη χρήση της εφαρμογής: η τελεία δεν ξαναναβοσβήνει */
const opened = new Set<string>();

export function CollapsibleText({ id, text }: { id: string; text: string }) {
  const { t } = useTranslation();
  const c = useTheme();
  const { height: winH } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(() => opened.has(id));
  // Ύψος σε μία γραμμή vs ολόκληρο (μετρημένο αόρατα στο ίδιο πλάτος) → χρειάζεται «…»;
  const [oneH, setOneH] = useState(0);
  const [fullH, setFullH] = useState(0);
  const long = oneH > 0 && fullH > oneH + 2;

  const blink = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!long || seen) return;
    const native = Platform.OS !== 'web';
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(blink, { toValue: 0.15, duration: 650, easing: Easing.inOut(Easing.ease), useNativeDriver: native }),
        Animated.timing(blink, { toValue: 1, duration: 650, easing: Easing.inOut(Easing.ease), useNativeDriver: native }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [long, seen, blink]);

  const toggle = () => {
    setOpen((o) => !o);
    opened.add(id);
    setSeen(true);
  };

  const textStyle = { color: c.text, fontSize: 16, lineHeight: 22 };
  return (
    <Pressable
      onPress={long ? toggle : undefined}
      disabled={!long}
      accessibilityRole={long ? 'button' : undefined}
      accessibilityState={long ? { expanded: open } : undefined}
      accessibilityHint={long ? (open ? t('details.showLess') : t('details.showMore')) : undefined}
      style={({ pressed }) => ({ alignSelf: 'stretch', backgroundColor: c.chip, borderRadius: 12, padding: 12, marginTop: 6, opacity: pressed ? 0.8 : 1 })}
    >
      <View style={{ flexDirection: 'row', alignItems: open ? 'flex-start' : 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          {open ? (
            // Ολόκληρη: με όριο ύψους ώστε μια μεγάλη περιγραφή να μη βγάζει τα κουμπιά εκτός οθόνης
            <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} style={{ maxHeight: Math.round(winH * 0.4) }} nestedScrollEnabled>
              <Text keepEmoji style={textStyle}>
                {text}
              </Text>
            </ScrollView>
          ) : (
            <Text keepEmoji style={textStyle} numberOfLines={1} onLayout={(e) => setOneH(e.nativeEvent.layout.height)}>
              {text}
            </Text>
          )}
          {/* Αόρατη μέτρηση του πλήρους κειμένου */}
          <Text
            keepEmoji
            style={[textStyle, { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0 }]}
            onLayout={(e) => setFullH(e.nativeEvent.layout.height)}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            pointerEvents="none"
          >
            {text}
          </Text>
        </View>
        {long && !open ? <Animated.View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: c.primary, opacity: seen ? 1 : blink }} /> : null}
      </View>
    </Pressable>
  );
}
