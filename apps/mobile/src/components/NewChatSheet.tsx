/**
 * «+» στα Μηνύματα: νέα συνομιλία από τη λίστα φίλων.
 *  - Συνομιλίες: πατάς έναν φίλο → ανοίγει η ιδιωτική συνομιλία (ή η υπάρχουσα)
 *  - Ομάδες: όνομα (προαιρετικό) + ✓ σε 2+ φίλους → «Δημιουργία»
 *  - Επεξεργασία (διαχειριστής ομάδας): ίδιο παράθυρο, με το τρέχον όνομα και τα μέλη ήδη τσεκαρισμένα
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';
import { space, typeScale } from '@/theme';
import type { ConvMember } from '@/lib/conversations';
import { acceptedFriends, useFriendships, type Profile } from '@/lib/friends';
import { supabase } from '@/lib/supabase';
import { Avatar } from './Avatar';
import { Sheet } from './Sheet';
import { SearchBar } from './SearchBar';
import { AppText as Text, Button, Input, useTheme } from './ui';

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

export function NewChatSheet({
  visible,
  mode,
  me,
  edit,
  onClose,
  onCreated,
}: {
  visible: boolean;
  mode: 'direct' | 'group';
  me?: string;
  /** Επεξεργασία υπάρχουσας ομάδας (αντί για δημιουργία) */
  edit?: { conversationId: string; title: string | null; members: ConvMember[] };
  onClose: () => void;
  /** Μετά τη δημιουργία/άνοιγμα (π.χ. ανανέωση λίστας) */
  onCreated?: () => void;
}) {
  const { t } = useTranslation();
  const c = useTheme();
  const q = useFriendships(me);
  // Στην επεξεργασία εμφανίζονται και τα τωρινά μέλη που δεν είναι (πια) φίλοι, ώστε να μπορούν να αφαιρεθούν
  const friendList = acceptedFriends(q.data, me);
  const extra: Profile[] = (edit?.members ?? [])
    .filter((m) => !friendList.some((f) => f.id === m.id))
    .map((m) => ({ id: m.id, username: '', display_name: m.name ?? '…' }));
  const friends = [...friendList, ...extra].sort((a, b) => a.display_name.localeCompare(b.display_name, 'el'));
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const group = mode === 'group' || !!edit;

  useEffect(() => {
    if (visible) {
      setQuery('');
      setName(edit?.title ?? '');
      setPicked(edit?.members.map((m) => m.id) ?? []);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const qn = norm(query.trim());
  const shown = friends.filter((f) => !qn || norm(`${f.display_name} ${f.username}`).includes(qn));

  async function openDirect(f: Profile) {
    setBusy(true);
    const { data, error } = await supabase.rpc('get_or_create_direct_conversation', { other: f.id });
    setBusy(false);
    if (error) return Alert.alert(t('common.error'), error.message);
    onCreated?.();
    onClose();
    router.push(`/chat/${data as string}`);
  }

  async function saveGroup() {
    if (!edit) return;
    setBusy(true);
    const { error } = await supabase.rpc('update_group_chat', { p_conversation: edit.conversationId, p_title: name.trim() || null, p_members: picked });
    setBusy(false);
    if (error) return Alert.alert(t('common.error'), error.message);
    onCreated?.();
    onClose();
  }

  async function createGroup() {
    setBusy(true);
    const { data, error } = await supabase.rpc('create_group_chat', { p_members: picked, p_title: name.trim() || null });
    setBusy(false);
    if (error) return Alert.alert(t('common.error'), error.message);
    onCreated?.();
    onClose();
    router.push(`/chat/${data as string}`);
  }

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <Sheet
      visible={visible}
      title={edit ? t('messages.editGroup') : group ? t('messages.newGroup') : t('messages.newChat')}
      onClose={onClose}
      footer={
        group && friends.length ? (
          <Button
            title={
              picked.length < 2
                ? t('messages.pickTwo')
                : edit
                  ? t('messages.saveGroup', { count: picked.length })
                  : t('messages.createGroup', { count: picked.length })
            }
            onPress={edit ? saveGroup : createGroup}
            disabled={picked.length < 2}
            loading={busy}
          />
        ) : undefined
      }
    >
      {q.isLoading ? (
        <ActivityIndicator style={{ marginVertical: space.xl }} />
      ) : friends.length === 0 ? (
        <Text style={{ color: c.muted, textAlign: 'center', paddingVertical: space.xl }}>{t('invite.noFriends')}</Text>
      ) : (
        <View style={{ gap: space.sm }}>
          {group ? <Input value={name} onChangeText={setName} placeholder={t('messages.groupName')} maxLength={60} /> : null}
          {friends.length >= 8 ? <SearchBar value={query} onChangeText={setQuery} placeholder={t('search.friends')} /> : null}
          {shown.length === 0 ? <Text style={{ color: c.muted, textAlign: 'center', paddingVertical: space.md }}>{t('invite.noMatch')}</Text> : null}
          {shown.map((f) => {
            const on = picked.includes(f.id);
            return (
              <Pressable
                key={f.id}
                disabled={busy}
                onPress={() => (group ? toggle(f.id) : openDirect(f))}
                accessibilityRole={group ? 'checkbox' : 'button'}
                accessibilityState={group ? { checked: on } : undefined}
                accessibilityLabel={f.display_name}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingVertical: 8,
                  paddingHorizontal: 6,
                  borderRadius: 12,
                  backgroundColor: pressed ? c.chip : 'transparent',
                })}
              >
                <Avatar name={f.display_name} seed={f.id} size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontWeight: '600' }} numberOfLines={1}>
                    {f.display_name}
                  </Text>
                  {f.username ? (
                    <Text style={{ color: c.muted, fontSize: typeScale.small }} numberOfLines={1}>
                      @{f.username}
                    </Text>
                  ) : null}
                </View>
                {group ? (
                  <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={on ? c.primary : c.muted} />
                ) : (
                  <Ionicons name="chatbubble-outline" size={20} color={c.primary} />
                )}
              </Pressable>
            );
          })}
        </View>
      )}
    </Sheet>
  );
}
