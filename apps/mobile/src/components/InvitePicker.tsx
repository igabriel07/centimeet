/**
 * Pop-up πρόσκλησης (Φίλοι / Ομάδες), χωρισμένο στα δύο:
 *  - πάνω: η λίστα, με «+» δίπλα σε κάθε όνομα
 *  - κάτω: «Πρόσκληση» — όσοι πάτησες «+», με «−» για αφαίρεση
 * Με «OK» επιστρέφει όλη την επιλογή.
 * «Όλους» / «Κανέναν» για γρήγορη επιλογή· προαιρετικά πάτημα στη γραμμή (onItemPress, π.χ. μέλη ομάδας).
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useMemo, useState, type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { radius, space, typeScale } from '@/theme';
import { SearchBar } from './SearchBar';
import { BlurBackdrop } from './BlurBackdrop';
import { AppText as Text, Button, useTheme } from './ui';

/** Ύψος γραμμής· η «Πρόσκληση» δείχνει ως 5 και μετά κάνει scroll */
const ROW_H = 54;
const INVITED_VISIBLE = 5;

export type InviteItem = { id: string; title: string; subtitle?: string; emoji: string };

export function InvitePicker({
  visible,
  title,
  items,
  selected,
  loading,
  emptyText,
  searchPlaceholder,
  onItemPress,
  onClose,
  onConfirm,
}: {
  visible: boolean;
  title: string;
  items: InviteItem[];
  /** Τρέχουσα επιλογή (ids) — με αυτήν ανοίγει */
  selected: string[];
  loading?: boolean;
  /** Όταν δεν υπάρχει κανένα στοιχείο (π.χ. «Δεν έχεις φίλους ακόμα») */
  emptyText: string;
  /** Κείμενο της αναζήτησης (π.χ. «Αναζήτηση φίλων…») */
  searchPlaceholder?: string;
  /** Πάτημα στο όνομα (όχι στο +/−) — π.χ. ομάδα → επιλογή μελών. Παίρνει την τρέχουσα επιλογή και τρόπο να την αλλάξει */
  onItemPress?: (id: string, picked: string[], setPicked: (ids: string[]) => void) => void;
  onClose: () => void;
  onConfirm: (ids: string[]) => void;
}) {
  const { t } = useTranslation();
  const c = useTheme();
  const [picked, setPicked] = useState<string[]>(selected);
  const [query, setQuery] = useState('');

  // Κάθε άνοιγμα ξεκινά από την τρέχουσα επιλογή
  useEffect(() => {
    if (visible) {
      setPicked(selected);
      setQuery('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const norm = (s: string) =>
    s
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase();
  const q = norm(query.trim());
  const available = items.filter((i) => !picked.includes(i.id) && (!q || norm(`${i.title} ${i.subtitle ?? ''}`).includes(q)));
  const chosen = picked.map((id) => byId.get(id)).filter((i): i is InviteItem => !!i);

  const add = (id: string) => setPicked((p) => (p.includes(id) ? p : [...p, id]));
  const remove = (id: string) => setPicked((p) => p.filter((x) => x !== id));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={st.backdrop}>
        <BlurBackdrop onPress={onClose} />
        <Pressable style={[st.card, { backgroundColor: c.card }]} onPress={() => {}}>
          <View style={st.header}>
            <Text style={{ color: c.text, fontSize: typeScale.title, fontWeight: '700', flex: 1 }}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="close">
              <Ionicons name="close" size={22} color={c.muted} />
            </Pressable>
          </View>

          {loading ? (
            <ActivityIndicator style={{ marginVertical: space.xl }} />
          ) : items.length === 0 ? (
            <Text style={{ color: c.muted, textAlign: 'center', paddingVertical: space.xl }}>{emptyText}</Text>
          ) : (
            <>
              {/* Πάνω: λίστα με + */}
              <SearchBar value={query} onChangeText={setQuery} placeholder={searchPlaceholder ?? t('invite.search')} style={{ marginBottom: space.sm }} />
              {available.length > 0 ? (
                <TextButton label={t('invite.selectAll')} icon="checkmark-done" onPress={() => setPicked([...picked, ...available.map((i) => i.id)])} />
              ) : null}
              <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} style={st.half} keyboardShouldPersistTaps="handled">
                {available.length === 0 ? (
                  <Text style={{ color: c.muted, textAlign: 'center', paddingVertical: space.md }}>{q ? t('invite.noMatch') : t('invite.allAdded')}</Text>
                ) : (
                  available.map((i) => (
                    <Row
                      key={i.id}
                      item={i}
                      action="add"
                      onPress={() => add(i.id)}
                      onOpen={onItemPress ? () => onItemPress(i.id, picked, setPicked) : undefined}
                    />
                  ))
                )}
              </ScrollView>

              {/* Κάτω: πρόσκληση με − */}
              <View style={[st.divider, { borderTopColor: c.border, flexDirection: 'row', alignItems: 'center' }]}>
                <Text style={[st.section, { color: c.muted, flex: 1 }]}>{t('invite.invitation', { count: chosen.length })}</Text>
                {chosen.length > 0 ? <TextButton label={t('invite.clearAll')} icon="close-circle-outline" danger onPress={() => setPicked([])} /> : null}
              </View>
              <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} style={st.invited}>
                {chosen.length === 0 ? (
                  <Text style={{ color: c.muted, textAlign: 'center', paddingVertical: space.md }}>{t('invite.tapPlus')}</Text>
                ) : (
                  chosen.map((i) => (
                    <Row
                      key={i.id}
                      item={i}
                      action="remove"
                      onPress={() => remove(i.id)}
                      onOpen={onItemPress ? () => onItemPress(i.id, picked, setPicked) : undefined}
                    />
                  ))
                )}
              </ScrollView>
            </>
          )}

          <View style={{ marginTop: space.md }}>
            <Button title={t('invite.ok')} onPress={() => onConfirm(picked)} disabled={loading} />
          </View>
        </Pressable>
      </View>
    </Modal>
  );
}

/** Μικρό κουμπί-κείμενο («Όλους» / «Κανέναν») */
function TextButton({ label, icon, danger, onPress }: { label: string; icon: ComponentProps<typeof Ionicons>['name']; danger?: boolean; onPress: () => void }) {
  const c = useTheme();
  const color = danger ? c.danger : c.primary;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end', paddingVertical: 4, opacity: pressed ? 0.6 : 1 })}
    >
      <Ionicons name={icon} size={16} color={color} />
      <Text style={{ color, fontWeight: '600', fontSize: typeScale.small }}>{label}</Text>
    </Pressable>
  );
}

function Row({ item, action, onPress, onOpen }: { item: InviteItem; action: 'add' | 'remove'; onPress: () => void; onOpen?: () => void }) {
  const { t } = useTranslation();
  const c = useTheme();
  const add = action === 'add';
  const label = `${add ? t('invite.add') : t('invite.remove')}: ${item.title}`;
  const circle = (
    <View style={[st.action, { backgroundColor: add ? c.primary : c.chip }]}>
      <Ionicons name={add ? 'add' : 'remove'} size={20} color={add ? c.primaryText : c.danger} />
    </View>
  );
  const body = (
    <>
      <Text style={{ fontSize: 22 }}>{item.emoji}</Text>
      <View style={{ flex: 1 }}>
        <Text style={{ color: c.text, fontWeight: '600' }} numberOfLines={1}>
          {item.title}
        </Text>
        {item.subtitle ? (
          <Text style={{ color: c.muted, fontSize: typeScale.small }} numberOfLines={1}>
            {item.subtitle}
          </Text>
        ) : null}
      </View>
    </>
  );
  // Χωρίς onOpen: όλη η γραμμή κάνει +/−
  if (!onOpen) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => [st.row, { backgroundColor: pressed ? c.chip : 'transparent' }]}
      >
        {body}
        {circle}
      </Pressable>
    );
  }
  // Με onOpen: το όνομα ανοίγει λεπτομέρειες (π.χ. μέλη ομάδας), ο κύκλος κάνει +/−
  return (
    <View style={st.row}>
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`${t('invite.pickMembers')}: ${item.title}`}
        style={({ pressed }) => ({
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          alignSelf: 'stretch',
          borderRadius: radius.md,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        {body}
        <Ionicons name="chevron-forward" size={18} color={c.muted} />
      </Pressable>
      <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" accessibilityLabel={label}>
        {circle}
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  card: { width: '100%', maxWidth: 420, maxHeight: '88%', borderRadius: radius.lg, padding: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.md },
  half: { maxHeight: 220, flexGrow: 0 },
  invited: { maxHeight: ROW_H * INVITED_VISIBLE, flexGrow: 0 },
  divider: { borderTopWidth: 1, marginTop: space.sm, paddingTop: space.sm },
  section: { fontSize: typeScale.small, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, height: ROW_H, paddingHorizontal: 6, borderRadius: radius.md },
  action: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
