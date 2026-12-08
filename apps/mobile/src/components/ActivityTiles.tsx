/**
 * Η σειρά με τα κουτάκια δραστηριοτήτων (Σημείο, Καφές, Φαγητό…) — ίδια στην αρχική και στη Νέα συνάντηση.
 * Φαίνονται 5 στο ίδιο μέγεθος με πριν· οι υπόλοιπες (Παιχνίδι, Άθληση) με οριζόντιο scroll.
 * Διακριτικό βελάκι δεξιά όταν υπάρχουν κι άλλες, αριστερά όταν έχεις πάει δεξιά.
 */
import { ACTIVITIES, type Activity } from '@centimeet/shared';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ACTIVITY_EMOJI } from '@/lib/outings';
import { AppText as Text, useTheme } from './ui';

const VISIBLE = 5;
const GAP = 6;
/** Περιθώριο δεξιά-αριστερά για τα βελάκια, ώστε να μην πέφτουν πάνω στα εικονίδια */
const INSET = 14;
const ARROW = 20;

export function ActivityTiles({ selected, onPress, resetKey }: { selected?: Activity; onPress: (a: Activity) => void; resetKey?: number }) {
  const { t } = useTranslation();
  const c = useTheme();
  const [outerW, setOuterW] = useState(0);
  const width = outerW ? outerW - INSET * 2 : 0;
  const [x, setX] = useState(0);
  const [contentW, setContentW] = useState(0);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const tileW = width ? (width - GAP * (VISIBLE - 1)) / VISIBLE : 0;
  const canLeft = x > 4;
  const canRight = contentW - width - x > 4;

  // Η επιλεγμένη (π.χ. Άθληση) να φαίνεται, αν είναι πέρα από τα 5 πρώτα
  useEffect(() => {
    const i = selected ? ACTIVITIES.indexOf(selected) : -1;
    if (tileW && i >= VISIBLE) scroll.current?.scrollTo({ x: (i - VISIBLE + 1) * (tileW + GAP), animated: false });
  }, [selected, tileW]);

  // Π.χ. pull-to-refresh στην αρχική → πίσω στην αρχική θέση
  useEffect(() => {
    if (resetKey) scroll.current?.scrollTo({ x: 0, animated: true });
  }, [resetKey]);

  /** Βελάκι πάνω από την άκρη (με ημιδιάφανο φόντο ώστε να ξεχωρίζει) — πάτημα = μετακίνηση κατά μία σελίδα */
  const arrow = (side: 'left' | 'right') => (
    <Pressable
      onPress={() => scroll.current?.scrollTo({ x: side === 'right' ? x + width - tileW : Math.max(0, x - width + tileW), animated: true })}
      accessibilityRole="button"
      accessibilityLabel={side === 'right' ? '›' : '‹'}
      hitSlop={6}
      style={[st.arrow, side === 'right' ? { right: -10 } : { left: -10 }, { backgroundColor: c.bg + 'E6', borderColor: c.border }]}
    >
      <MaterialCommunityIcons name={side === 'right' ? 'chevron-right' : 'chevron-left'} size={14} color={c.muted} />
    </Pressable>
  );

  return (
    <View style={{ marginTop: 8 }} onLayout={(e) => setOuterW(e.nativeEvent.layout.width)}>
      <ScrollView
        ref={scroll}
        horizontal
        style={{ marginHorizontal: INSET }}
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(e) => setX(e.nativeEvent.contentOffset.x)}
        onContentSizeChange={(w) => setContentW(w)}
        // «Κουμπώνει» σε κουτάκι, ώστε να μη μένει μισό στην άκρη
        snapToInterval={tileW ? tileW + GAP : undefined}
        decelerationRate="fast"
        contentContainerStyle={{ gap: GAP }}
      >
        {ACTIVITIES.map((a) => {
          const isSel = a === selected;
          return (
            <Pressable
              key={a}
              onPress={() => onPress(a)}
              accessibilityRole="button"
              accessibilityLabel={t(`activity.${a}`)}
              accessibilityState={selected ? { selected: isSel } : undefined}
              style={({ pressed }) => ({
                width: tileW || undefined,
                alignItems: 'center',
                paddingVertical: 8,
                borderRadius: 12,
                borderWidth: isSel ? 1.5 : StyleSheet.hairlineWidth,
                borderColor: isSel ? c.primary : c.border,
                backgroundColor: isSel || pressed ? c.chip : c.card,
              })}
            >
              <Text style={{ fontSize: 18, color: isSel ? c.primary : undefined }}>{ACTIVITY_EMOJI[a]}</Text>
              <Text style={{ color: isSel ? c.primary : c.text, fontWeight: isSel ? '700' : '600', fontSize: 11, marginTop: 2 }} numberOfLines={1}>
                {t(`activity.${a}`)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {canLeft ? arrow('left') : null}
      {canRight ? arrow('right') : null}
    </View>
  );
}

const st = StyleSheet.create({
  arrow: {
    position: 'absolute',
    top: '50%',
    marginTop: -ARROW / 2,
    width: ARROW,
    height: ARROW,
    borderRadius: ARROW / 2,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
