import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Avatar, AvatarStack } from '@/components/Avatar';
import { NewChatSheet } from '@/components/NewChatSheet';
import { SearchBar } from '@/components/SearchBar';
import { AppText as Text, Body, Screen, useTheme } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { chatTime, clip } from '@/lib/chatTime';
import { convTitle, systemText, useConversations, type ConvRow } from '@/lib/conversations';
import { activityTitle } from '@/lib/outings';
import { matches } from '@/lib/search';
import { supabase } from '@/lib/supabase';
import { useOuting } from '@/store/outing';
import { PullRefresh } from '@/components/PullRefresh';

type ConvTab = 'direct' | 'groups' | 'outings';
const CONV_TABS: ConvTab[] = ['direct', 'groups', 'outings'];

const firstName = (name: string | null) => (name ?? '').trim().split(/\s+/)[0] ?? '';

/** 💬 Λίστα συνομιλιών τύπου Messenger: εικόνα · όνομα · τελευταίο μήνυμα · ώρα */
export default function Messages() {
  const { t, i18n } = useTranslation();
  const { session } = useAuth();
  const c = useTheme();
  const me = session?.user.id;
  const locale = i18n.language === 'en' ? 'en-US' : 'el-GR';
  const [tab, setTab] = useState<ConvTab>('direct');
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState('');
  const resetOuting = useOuting((s) => s.reset);

  const q = useConversations(me);

  // Ανανέωση όταν επιστρέφεις στη σελίδα (π.χ. μετά από μια συνομιλία) …
  useFocusEffect(
    useCallback(() => {
      if (me) q.refetch();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [me]),
  );
  // … και ζωντανά όταν έρχεται νέο μήνυμα (το RLS στέλνει μόνο τις δικές μου συνομιλίες)
  useEffect(() => {
    if (!me) return;
    const ch = supabase
      .channel(`conv-list:${me}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => q.refetch())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me]);

  if (!me) {
    return (
      <Screen style={{ padding: 20 }}>
        <Body muted>{t('friends.signInFirst')}</Body>
      </Screen>
    );
  }

  function preview(r: ConvRow): string {
    if (!r.last_at || !r.last_body) return t('messages.noMessages');
    const body = r.last_kind === 'location' ? t('messages.location') : r.last_body;
    if (r.last_kind === 'system' || !r.last_sender_id) return clip(systemText(t, me, body, r.last_meta));
    if (r.last_sender_id === me) return clip(`${t('messages.me')}: ${body}`);
    // Ομάδα: «Νίκος: …» · ιδιωτική: σκέτο το μήνυμα
    return r.kind === 'outing' || r.members.length > 1 ? clip(`${firstName(r.last_sender_name)}: ${body}`) : clip(body);
  }

  // Συνομιλίες (ιδιωτικές) · Ομάδες (ομαδικές με φίλους) · Έξοδοι (η συνομιλία κάθε εξόδου)
  const all = q.data ?? [];
  const byTab: Record<ConvTab, ConvRow[]> = {
    direct: all.filter((r) => r.kind === 'direct'),
    groups: all.filter((r) => r.kind !== 'direct' && r.kind !== 'outing'),
    outings: all.filter((r) => r.kind === 'outing'),
  };
  const unread = (k: ConvTab) => byTab[k].filter((r) => r.unread).length;
  // 🔍 Τίτλος · μέλη · τελευταίο μήνυμα
  const shown = byTab[tab].filter((r) => matches(query, convTitle(t, locale, r), r.members.map((m) => m.name).join(' '), preview(r)));

  return (
    <Screen>
      <View style={[st.bar, { borderBottomColor: c.border }]} accessibilityRole="tablist">
        {CONV_TABS.map((k) => {
          const on = k === tab;
          const n = unread(k);
          return (
            <Pressable
              key={k}
              onPress={() => setTab(k)}
              accessibilityRole="tab"
              accessibilityLabel={t(`messages.tab_${k}`)}
              accessibilityState={{ selected: on }}
              style={({ pressed }) => [st.tab, { opacity: pressed ? 0.7 : 1 }]}
            >
              <View style={st.tabInner}>
                <Text style={{ color: on ? c.primary : c.muted, fontWeight: on ? '700' : '600', fontSize: 15 }}>{t(`messages.tab_${k}`)}</Text>
                {n ? (
                  <View style={[st.badge, { backgroundColor: c.primary }]}>
                    <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>{n}</Text>
                  </View>
                ) : null}
              </View>
              <View style={[st.underline, { backgroundColor: on ? c.primary : 'transparent' }]} />
            </Pressable>
          );
        })}
      </View>
      <SearchBar
        value={query}
        onChangeText={setQuery}
        placeholder={t(tab === 'groups' ? 'search.groupChats' : tab === 'outings' ? 'search.outings' : 'search.chats')}
        style={{ marginHorizontal: 16, marginTop: 10 }}
      />
      <FlatList
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        refreshControl={<PullRefresh />}
        contentContainerStyle={{ paddingTop: 8, paddingBottom: 96 }}
        keyboardShouldPersistTaps="handled"
        data={shown}
        keyExtractor={(r) => r.conversation_id}
        ListEmptyComponent={
          q.isLoading ? undefined : query.trim() && byTab[tab].length ? (
            <Body muted style={{ padding: 20 }}>
              {t('search.noResults', { q: query.trim() })}
            </Body>
          ) : (
            <Body muted style={{ padding: 20 }}>
              {t(tab === 'groups' ? 'messages.emptyGroups' : tab === 'outings' ? 'messages.emptyOutings' : 'messages.empty')}
            </Body>
          )
        }
        renderItem={({ item }) => {
          const people = item.members.map((m) => ({ id: m.id, name: m.name, url: m.avatarUrl }));
          const title = convTitle(t, locale, item);
          return (
            <Pressable
              onPress={() => router.push(`/chat/${item.conversation_id}`)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                paddingVertical: 10,
                paddingHorizontal: 16,
                backgroundColor: pressed ? c.border : 'transparent',
              })}
              accessibilityRole="button"
              accessibilityLabel={title}
            >
              {item.kind === 'outing' ? <GroupAvatar row={item} people={people} /> : <AvatarStack people={people} size={52} />}
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                  <Text style={{ flex: 1, color: c.text, fontSize: 16, fontWeight: item.unread ? '800' : '600' }} numberOfLines={1}>
                    {title}
                  </Text>
                  {item.last_at ? (
                    <Text style={{ color: item.unread ? c.primary : c.muted, fontSize: 12, fontWeight: item.unread ? '700' : '400' }}>
                      {chatTime(item.last_at, locale)}
                    </Text>
                  ) : null}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}>
                  <Text
                    style={{ flex: 1, color: item.unread ? c.text : c.muted, fontSize: 14, fontWeight: item.unread ? '700' : '400' }}
                    numberOfLines={1}
                    keepEmoji={item.last_kind === 'text'}
                  >
                    {preview(item)}
                  </Text>
                  {item.unread ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.primary }} /> : null}
                </View>
              </View>
            </Pressable>
          );
        }}
      />

      {/* ➕ Νέα συνομιλία (Συνομιλίες) · νέα ομάδα (Ομάδες) από τη λίστα φίλων · νέα έξοδος (Έξοδοι) */}
      <Pressable
        onPress={() => {
          if (tab !== 'outings') return setCreating(true);
          resetOuting();
          router.push('/outing/new');
        }}
        accessibilityRole="button"
        accessibilityLabel={tab === 'groups' ? t('messages.newGroup') : tab === 'outings' ? t('messages.newOuting') : t('messages.newChat')}
        style={({ pressed }) => [st.fab, { backgroundColor: c.primary, opacity: pressed ? 0.85 : 1 }]}
      >
        <Ionicons name={tab === 'groups' ? 'people' : 'add'} size={tab === 'groups' ? 22 : 30} color="#fff" />
        {tab === 'groups' ? <Ionicons name="add" size={16} color="#fff" style={{ position: 'absolute', right: 9, top: 9 }} /> : null}
      </Pressable>
      <NewChatSheet visible={creating} mode={tab === 'groups' ? 'group' : 'direct'} me={me} onClose={() => setCreating(false)} onCreated={() => q.refetch()} />
    </Screen>
  );
}

const st = StyleSheet.create({
  bar: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  tab: { flex: 1, alignItems: 'center' },
  tabInner: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 12 },
  badge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  underline: { height: 3, borderRadius: 2, alignSelf: 'stretch', marginHorizontal: 24, marginBottom: -StyleSheet.hairlineWidth },
});

/** Ομάδα: κύκλος με το εικονίδιο της δραστηριότητας + μικρό avatar ενός μέλους κάτω δεξιά */
function GroupAvatar({ row, people }: { row: ConvRow; people: { id: string; name: string | null; url: string | null }[] }) {
  const { t } = useTranslation();
  const c = useTheme();
  const emoji = row.activity ? activityTitle(t, row.activity, row.category).split(' ')[0] : '👥';
  const p = people[0];
  return (
    <View style={{ width: 52, height: 52 }}>
      <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: `${c.primary}1A`, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 26 }}>{emoji}</Text>
      </View>
      {p ? (
        <Avatar name={p.name} url={p.url} seed={p.id} size={24} style={{ position: 'absolute', right: -2, bottom: -2, borderWidth: 2, borderColor: c.bg }} />
      ) : null}
    </View>
  );
}
