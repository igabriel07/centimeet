/** Η σειρά με τα κουτάκια δραστηριοτήτων (Σημείο, Καφές, Φαγητό…) — ίδια στην αρχική και στη Νέα συνάντηση */
import { ACTIVITIES, type Activity } from '@centimeet/shared';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { ACTIVITY_EMOJI } from '@/lib/outings';
import { AppText as Text, useTheme } from './ui';

export function ActivityTiles({ selected, onPress }: { selected?: Activity; onPress: (a: Activity) => void }) {
  const { t } = useTranslation();
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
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
              flex: 1,
              alignItems: 'center',
              paddingVertical: 8,
              borderRadius: 12,
              borderWidth: isSel ? 1.5 : StyleSheet.hairlineWidth,
              borderColor: isSel ? c.primary : c.border,
              backgroundColor: isSel || pressed ? c.chip : c.card,
            })}
          >
            <Text style={{ fontSize: 20, color: isSel ? c.primary : undefined }}>{ACTIVITY_EMOJI[a]}</Text>
            <Text style={{ color: isSel ? c.primary : c.text, fontWeight: isSel ? '700' : '600', fontSize: 11, marginTop: 2 }} numberOfLines={1}>
              {t(`activity.${a}`)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
