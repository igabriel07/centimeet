/**
 * Μικρό pop-up επιλογής κατηγορίας (π.χ. Φαγητό → Εστιατόρια → Ταβέρνα…) με «Όλα» πρώτο.
 * Πάτημα = μία κατηγορία (κλείνει αμέσως). Παρατεταμένο πάτημα = πολλαπλή επιλογή: διαλέγεις όσες θέλεις
 * (και από διαφορετικές ομάδες) και πατάς OK. Η επιλογή επιστρέφεται ως 'pizza' ή 'pizza,sushi'.
 * Χρησιμοποιείται στην αρχική (πάτημα σε δραστηριότητα) και στη φόρμα εξόδου (dropdown).
 */
import {
  CATEGORY_EMOJI,
  CATEGORY_GROUPS,
  groupOf,
  isCategoryGroup,
  joinCategories,
  MAX_CATEGORIES,
  parseCategories,
  topCategoriesFor,
  type Activity,
  type ActivityCategory,
  type CategorySelection,
} from '@centimeet/shared';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { activityTitle, ACTIVITY_EMOJI } from '@/lib/outings';
import { radius, space, typeScale } from '@/theme';
import { BlurBackdrop } from './BlurBackdrop';
import { AppText, Button, useTheme } from './ui';

/** Προσθήκη/αφαίρεση· ομάδα και υποκατηγορίες της δεν συνυπάρχουν (η ομάδα τις καλύπτει ήδη) */
function toggle(list: ActivityCategory[], id: ActivityCategory): ActivityCategory[] {
  if (list.includes(id)) return list.filter((x) => x !== id);
  const kids = CATEGORY_GROUPS[id] ?? [];
  const parent = groupOf(id);
  const next = [...list.filter((x) => !kids.includes(x) && x !== parent), id];
  return next.length > MAX_CATEGORIES ? list : next;
}

export function CategoryPicker({
  activity,
  visible,
  selected,
  onSelect,
  onClose,
}: {
  activity: Activity;
  visible: boolean;
  /** Τρέχουσα επιλογή (undefined = «Όλα») — για επισήμανση */
  selected?: CategorySelection;
  onSelect: (category: CategorySelection | undefined) => void;
  onClose: () => void;
}) {
  const c = useTheme();
  const { t } = useTranslation();
  const current = parseCategories(selected);
  const [multi, setMulti] = useState(current.length > 1);
  const [picked, setPicked] = useState<ActivityCategory[]>(current);
  // Ομάδα που είναι «ανοιχτή» (υποκατηγορίες) — ξεκινάει από εκεί που ανήκει η τρέχουσα (μία) επιλογή
  const only = current.length === 1 ? current[0] : undefined;
  const initialGroup = only ? (isCategoryGroup(only) ? only : groupOf(only)) : undefined;
  const [group, setGroup] = useState<ActivityCategory | undefined>(initialGroup);
  useEffect(() => {
    if (!visible) return;
    const list = parseCategories(selected);
    setMulti(list.length > 1);
    setPicked(list);
    setGroup(initialGroup);
  }, [visible, selected, initialGroup]);

  const shown = multi ? picked : current;
  const startMulti = (id: ActivityCategory) => {
    setMulti(true);
    setPicked((p) => toggle(multi ? p : current, id));
  };

  type Option = { id?: ActivityCategory; emoji: string; label: string; opensGroup?: boolean };
  const options: Option[] = group
    ? [
        // «Όλα» μέσα σε ομάδα = η ίδια η ομάδα
        { id: group, emoji: CATEGORY_EMOJI[group], label: t('wizard.allCategories') },
        ...(CATEGORY_GROUPS[group] ?? []).map((id) => ({ id, emoji: CATEGORY_EMOJI[id], label: t(`category.${id}`) })),
      ]
    : [
        { id: undefined, emoji: ACTIVITY_EMOJI[activity], label: t('wizard.allCategories') },
        ...topCategoriesFor(activity).map((id) => ({ id, emoji: CATEGORY_EMOJI[id], label: t(`category.${id}`), opensGroup: isCategoryGroup(id) })),
      ];

  const press = (o: Option) => {
    if (o.opensGroup) return setGroup(o.id);
    if (!multi) return onSelect(o.id);
    if (o.id === undefined) return setPicked([]); // «Όλα» = καμία συγκεκριμένη
    setPicked((p) => toggle(p, o.id!));
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={st.backdrop}>
        <BlurBackdrop onPress={onClose} />
        {/* Το πάτημα μέσα στην κάρτα δεν την κλείνει */}
        <Pressable style={[st.card, { backgroundColor: c.card }]} onPress={() => {}}>
          <View style={st.header}>
            {group ? (
              <Pressable onPress={() => setGroup(undefined)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.back')}>
                <Ionicons name="chevron-back" size={22} color={c.text} />
              </Pressable>
            ) : null}
            <AppText style={{ color: c.text, fontSize: typeScale.title, fontWeight: '700', flex: 1 }}>
              {group
                ? `${CATEGORY_EMOJI[group]} ${t(`category.${group}`)}`
                : `${ACTIVITY_EMOJI[activity]} ${t(`activity.${activity}`)} · ${t('wizard.chooseCategory')}`}
            </AppText>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="close">
              <Ionicons name="close" size={22} color={c.muted} />
            </Pressable>
          </View>
          {multi ? (
            <AppText style={{ color: c.muted, fontSize: typeScale.small, marginTop: -6, marginBottom: space.sm }}>{t('wizard.multiSelected')}</AppText>
          ) : null}
          <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={st.grid}>
            {options.map((o) => {
              // Ομάδα στο πρώτο επίπεδο: επιλεγμένη αν διαλέχτηκε η ίδια ή κάτι μέσα της
              const inGroup = o.opensGroup ? shown.filter((x) => x === o.id || groupOf(x) === o.id).length : 0;
              const isSel = o.id === undefined ? shown.length === 0 : o.opensGroup ? inGroup > 0 : shown.includes(o.id);
              return (
                <Pressable
                  key={o.id ?? 'all'}
                  onPress={() => press(o)}
                  onLongPress={o.id ? () => startMulti(o.id!) : undefined}
                  delayLongPress={350}
                  accessibilityRole={multi && !o.opensGroup ? 'checkbox' : 'button'}
                  accessibilityState={multi && !o.opensGroup ? { checked: isSel } : { selected: isSel }}
                  style={({ pressed }) => [
                    st.option,
                    { borderColor: isSel ? c.primary : c.border, backgroundColor: isSel ? c.chip : pressed ? c.chip : c.card },
                  ]}
                >
                  <AppText style={{ fontSize: 22 }}>{o.emoji}</AppText>
                  <AppText style={{ color: c.text, fontSize: typeScale.small, fontWeight: isSel ? '700' : '500', textAlign: 'center' }}>{o.label}</AppText>
                  {/* Έχει υποκατηγορίες */}
                  {o.opensGroup ? <Ionicons name="chevron-forward" size={14} color={c.muted} style={st.more} /> : null}
                  {/* Πολλαπλή επιλογή: ✓ στις επιλεγμένες, πλήθος στις ομάδες */}
                  {multi && isSel && o.id ? (
                    <View style={[st.check, { backgroundColor: c.primary }]}>
                      {o.opensGroup ? (
                        <AppText style={{ color: c.primaryText, fontSize: 11, fontWeight: '700' }}>{inGroup}</AppText>
                      ) : (
                        <Ionicons name="checkmark" size={12} color={c.primaryText} />
                      )}
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>
          {multi ? (
            <View style={{ marginTop: space.md }}>
              <Button title={t('wizard.multiDone', { count: picked.length })} onPress={() => onSelect(joinCategories(picked))} />
            </View>
          ) : (
            <AppText style={{ color: c.muted, fontSize: typeScale.small, textAlign: 'center', marginTop: space.md }}>{t('wizard.multiHint')}</AppText>
          )}
        </Pressable>
      </View>
    </Modal>
  );
}

/** «Κατηγορία: 🍕 Πίτσα ▾» (ή «🍕 Πίτσα, Sushi +1») — ανοίγει το CategoryPicker */
export function CategoryDropdown({ activity, value, onPress }: { activity: Activity; value?: CategorySelection; onPress: () => void }) {
  const c = useTheme();
  const { t } = useTranslation();
  const label = value ? activityTitle(t, activity, value) : `${ACTIVITY_EMOJI[activity]} ${t('wizard.allCategories')}`;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [st.dropdown, { borderColor: c.border, backgroundColor: pressed ? c.chip : c.card }]}
    >
      <AppText style={{ color: c.muted, fontSize: typeScale.small }}>{t('wizard.category')}</AppText>
      <AppText style={{ color: c.text, fontWeight: '600', flex: 1 }} numberOfLines={1}>
        {label}
      </AppText>
      <Ionicons name="chevron-down" size={18} color={c.muted} />
    </Pressable>
  );
}

const st = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  card: { width: '100%', maxWidth: 380, maxHeight: '80%', borderRadius: radius.lg, padding: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'center' },
  more: { position: 'absolute', top: 6, right: 6 },
  check: {
    position: 'absolute',
    top: 5,
    left: 5,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  option: { width: 100, alignItems: 'center', gap: 4, paddingVertical: 10, paddingHorizontal: 4, borderWidth: 1, borderRadius: radius.md },
  dropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 12,
    marginTop: space.sm,
  },
});
