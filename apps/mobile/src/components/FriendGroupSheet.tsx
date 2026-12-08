/**
 * Ομάδα φίλων (π.χ. «Παρέα σχολής»): όνομα + ✓ στα μέλη από τη λίστα φίλων.
 * Δημιουργία (κενό ή με προεπιλεγμένους φίλους από την πολλαπλή επιλογή) ή επεξεργασία.
 */
import type { FriendGroup } from '@centimeet/shared';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, View } from 'react-native';
import { acceptedFriends, saveFriendGroup, useFriendships } from '@/lib/friends';
import { errorMessage } from '@/lib/outings';
import { matches } from '@/lib/search';
import { space } from '@/theme';
import { Avatar } from './Avatar';
import { SearchBar } from './SearchBar';
import { Sheet } from './Sheet';
import { AppText as Text, Button, Input, useTheme } from './ui';

export function FriendGroupSheet({
  visible,
  me,
  group,
  initialMembers,
  onClose,
  onSaved,
}: {
  visible: boolean;
  me?: string;
  /** Επεξεργασία υπάρχουσας ομάδας */
  group?: FriendGroup;
  /** Νέα ομάδα με ήδη επιλεγμένους φίλους */
  initialMembers?: string[];
  onClose: () => void;
  onSaved?: (id: string) => void;
}) {
  const { t } = useTranslation();
  const c = useTheme();
  const qc = useQueryClient();
  const friends = acceptedFriends(useFriendships(me).data, me).sort((a, b) => a.display_name.localeCompare(b.display_name, 'el'));
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!visible) return;
    setName(group?.name ?? '');
    setPicked(group?.members.map((m) => m.id) ?? initialMembers ?? []);
    setQuery('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  async function save() {
    if (!name.trim()) return Alert.alert(t('friends.groupNameNeeded'));
    setBusy(true);
    try {
      const id = await saveFriendGroup({ id: group?.id, name: name.trim(), members: picked });
      qc.invalidateQueries({ queryKey: ['friend-groups'] });
      onSaved?.(id);
      onClose();
    } catch (e) {
      Alert.alert(t('common.error'), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      title={group ? t('friends.editGroup') : t('friends.newGroup')}
      onClose={onClose}
      footer={<Button title={group ? t('common.save') : t('friends.createGroup')} onPress={save} loading={busy} disabled={!name.trim()} />}
    >
      <Input value={name} onChangeText={setName} placeholder={t('friends.groupName')} maxLength={40} autoFocus={!group} />
      <Text style={{ color: c.muted, fontSize: 12, marginTop: space.sm, marginBottom: 4 }}>{t('friends.groupPrivate')}</Text>
      {friends.length === 0 ? <Text style={{ color: c.muted, paddingVertical: space.md }}>{t('friends.empty')}</Text> : null}
      {friends.length ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: space.sm, marginBottom: 4 }}>
          <SearchBar value={query} onChangeText={setQuery} placeholder={t('search.friends')} style={{ flex: 1 }} />
          <Text style={{ color: picked.length ? c.primary : c.muted, fontWeight: '700' }}>✓ {picked.length}</Text>
        </View>
      ) : null}
      {friends.length && !friends.some((f) => matches(query, f.display_name, f.username)) ? (
        <Text style={{ color: c.muted, paddingVertical: space.md }}>{t('search.noResults', { q: query.trim() })}</Text>
      ) : null}
      {friends
        .filter((f) => matches(query, f.display_name, f.username))
        .map((f) => {
          const on = picked.includes(f.id);
          return (
            <Pressable
              key={f.id}
              onPress={() => toggle(f.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, opacity: pressed ? 0.7 : 1 })}
            >
              <Avatar name={f.display_name} url={f.avatar_url} seed={f.id} size={36} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '600' }}>{f.display_name}</Text>
                <Text style={{ color: c.muted, fontSize: 12 }}>@{f.username}</Text>
              </View>
              <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={on ? c.primary : c.muted} />
            </Pressable>
          );
        })}
    </Sheet>
  );
}
