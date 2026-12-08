/**
 * 👥 Φίλοι — καρτέλες: Φίλοι · Ομάδες · Αιτήματα · Προσθήκη
 *  - Φίλος: πάτημα → Μήνυμα / Νέα έξοδος / Αναφορά · σύρσιμο αριστερά → 🗑 (με επιβεβαίωση)
 *  - Παρατεταμένο πάτημα → επιλογή πολλών (✓) → κάτω «Νέα ομάδα» / «Νέα έξοδος»
 *  - Ομάδες φίλων (ιδιωτικές λίστες για γρήγορη πρόσκληση): δημιουργία, επεξεργασία, διαγραφή
 */
import type { FriendGroup } from '@centimeet/shared';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Avatar, AvatarStack } from '@/components/Avatar';
import { FriendGroupSheet } from '@/components/FriendGroupSheet';
import { SearchBar } from '@/components/SearchBar';
import { Sheet } from '@/components/Sheet';
import { SwipeRow } from '@/components/SwipeRow';
import { AppText as Text, Body, Button, Input, Screen, useTheme } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { confirmAction } from '@/lib/confirm';
import { acceptedFriends, deleteFriendGroup, removeFriendship, useFriendships, useMyGroups, type Profile } from '@/lib/friends';
import { openModerationMenu } from '@/lib/moderation';
import { matches } from '@/lib/search';
import { errorMessage } from '@/lib/outings';
import { useMyProfile } from '@/lib/profile';
import { APP_INVITE_URL, inviteToApp } from '@/lib/share';
import { supabase } from '@/lib/supabase';
import { useOuting } from '@/store/outing';
import { PullRefresh } from '@/components/PullRefresh';

type Tab = 'friends' | 'groups' | 'requests' | 'add';
const TABS: Tab[] = ['friends', 'groups', 'requests', 'add'];
type IconName = ComponentProps<typeof Ionicons>['name'];

export default function Friends() {
  const { t } = useTranslation();
  const c = useTheme();
  const { session } = useAuth();
  const me = session?.user.id;
  const qc = useQueryClient();
  const outing = useOuting();
  const [tab, setTab] = useState<Tab>('friends');
  /** 🔍 Ανά καρτέλα (καθαρίζει όταν αλλάζεις καρτέλα) */
  const [query, setQuery] = useState('');
  const friendships = useFriendships(me);
  const groups = useMyGroups(me);

  // Φίλοι: ένα ανοιχτό 🗑 τη φορά · επιλογή πολλών · pop-up ενεργειών
  const [swiped, setSwiped] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[] | null>(null);
  const [actionFor, setActionFor] = useState<Profile | null>(null);
  // Ομάδες: δημιουργία/επεξεργασία · pop-up ενεργειών
  const [groupEdit, setGroupEdit] = useState<{ group?: FriendGroup; members?: string[] } | null>(null);
  const [groupAction, setGroupAction] = useState<FriendGroup | null>(null);

  if (!me) {
    return (
      <Screen style={{ padding: 20 }}>
        <Body muted>{t('friends.signInFirst')}</Body>
      </Screen>
    );
  }

  const rows = friendships.data ?? [];
  const friends = acceptedFriends(rows, me).sort((a, b) => a.display_name.localeCompare(b.display_name, 'el'));
  const incoming = rows.filter((r) => r.status === 'pending' && r.addressee_id === me);
  const outgoing = rows.filter((r) => r.status === 'pending' && r.requester_id === me);
  const refresh = () => qc.invalidateQueries({ queryKey: ['friendships'] });
  const allGroups = groups.data ?? [];
  const requests = [...incoming.map((r) => ({ dir: 'in' as const, p: r.requester })), ...outgoing.map((r) => ({ dir: 'out' as const, p: r.addressee }))];
  const shownFriends = friends.filter((f) => matches(query, f.display_name, f.username));
  const shownGroups = allGroups.filter((g) => matches(query, g.name, g.members.map((m) => m.display_name).join(' ')));
  const shownRequests = requests.filter((r) => matches(query, r.p.display_name, r.p.username));
  const shownIncoming = shownRequests.filter((r) => r.dir === 'in').length;
  /** Σε όλες τις καρτέλες εκτός από «Προσθήκη» (εκείνη έχει τη δική της αναζήτηση username) */
  const searchable = tab !== 'add';
  const noResults = query.trim() ? (
    <Body muted style={{ padding: 20 }}>
      {t('search.noResults', { q: query.trim() })}
    </Body>
  ) : undefined;

  /** Νέα έξοδος με προσκεκλημένους φίλους ή ομάδες */
  const newOuting = (people: Profile[], withGroups: FriendGroup[] = []) => {
    outing.reset();
    outing.setInvites(people, withGroups, me);
    router.push('/outing/new');
  };

  async function openChat(friendId: string) {
    const { data, error } = await supabase.rpc('get_or_create_direct_conversation', { other: friendId });
    if (error) return Alert.alert(t('common.error'), error.message);
    router.push(`/chat/${data as string}`);
  }

  const askRemove = (f: Profile) =>
    confirmAction({
      title: t('friends.removeTitle', { name: f.display_name }),
      body: t('friends.removeBody'),
      confirm: t('friends.remove'),
      destructive: true,
      onCancel: () => setSwiped(null),
      onConfirm: () => {
        setSwiped(null);
        removeFriendship(me, f.id).then(refresh, (e) => Alert.alert(t('common.error'), errorMessage(e)));
      },
    });

  const toggleSelect = (id: string) =>
    setSelected((s) => {
      const next = s?.includes(id) ? s.filter((x) => x !== id) : [...(s ?? []), id];
      return next.length ? next : null;
    });
  const selectedProfiles = friends.filter((f) => selected?.includes(f.id));

  return (
    <Screen>
      {/* Καρτέλες */}
      <View style={[st.bar, { borderBottomColor: c.border }]} accessibilityRole="tablist">
        {TABS.map((k) => {
          const on = k === tab;
          const n = k === 'requests' ? incoming.length : 0;
          return (
            <Pressable
              key={k}
              onPress={() => {
                setTab(k);
                setQuery('');
                setSelected(null);
                setSwiped(null);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={({ pressed }) => [st.tab, { opacity: pressed ? 0.7 : 1 }]}
            >
              <View style={st.tabInner}>
                <Text style={{ color: on ? c.primary : c.muted, fontWeight: on ? '700' : '600', fontSize: 14 }} numberOfLines={1}>
                  {t(`friends.tab_${k}`)}
                </Text>
                {n ? (
                  <View style={[st.badge, { backgroundColor: c.danger }]}>
                    <Text style={{ color: '#fff', fontWeight: '700', fontSize: 11 }}>{n}</Text>
                  </View>
                ) : null}
              </View>
              <View style={[st.underline, { backgroundColor: on ? c.primary : 'transparent' }]} />
            </Pressable>
          );
        })}
      </View>

      {searchable ? (
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder={t(tab === 'groups' ? 'search.groups' : tab === 'requests' ? 'search.requests' : 'search.friends')}
          style={{ marginHorizontal: 16, marginTop: 10 }}
        />
      ) : null}

      {tab === 'friends' ? (
        <>
          <FlatList
            showsVerticalScrollIndicator={false}
            showsHorizontalScrollIndicator={false}
            refreshControl={<PullRefresh />}
            data={shownFriends}
            keyboardShouldPersistTaps="handled"
            keyExtractor={(f) => f.id}
            contentContainerStyle={{ paddingVertical: 8, paddingBottom: selected ? 110 : 24 }}
            ListHeaderComponent={
              friends.length ? (
                <Body muted style={{ fontSize: 12, paddingHorizontal: 16, paddingBottom: 6 }}>
                  {selected ? t('friends.selected', { count: selected.length }) : t('friends.hint')}
                </Body>
              ) : undefined
            }
            ListEmptyComponent={
              friendships.isLoading ? undefined : friends.length ? (
                noResults
              ) : (
                <Empty icon="people-outline" text={t('friends.empty')} action={t('friends.tab_add')} onAction={() => setTab('add')} />
              )
            }
            renderItem={({ item }) => {
              const on = !!selected?.includes(item.id);
              return (
                <SwipeRow
                  open={swiped === item.id}
                  onOpenChange={(o) => setSwiped(o ? item.id : swiped === item.id ? null : swiped)}
                  onDelete={() => askRemove(item)}
                  deleteLabel={t('friends.remove')}
                  disabled={!!selected}
                >
                  <PersonRow
                    profile={item}
                    selected={selected ? on : undefined}
                    onPress={() => {
                      if (swiped) return setSwiped(null);
                      if (selected) return toggleSelect(item.id);
                      setActionFor(item);
                    }}
                    onLongPress={() => {
                      setSwiped(null);
                      toggleSelect(item.id);
                    }}
                  />
                </SwipeRow>
              );
            }}
            ListFooterComponent={friendships.isError ? <Button title={t('common.retry')} onPress={() => friendships.refetch()} /> : undefined}
          />
          {/* Επιλογή πολλών → ενέργειες κάτω */}
          {selected ? (
            <View style={[st.selectBar, { backgroundColor: c.card, borderTopColor: c.border }]}>
              <Pressable
                onPress={() => setSelected(null)}
                accessibilityRole="button"
                accessibilityLabel={t('common.cancel')}
                hitSlop={8}
                style={{ padding: 6 }}
              >
                <Ionicons name="close" size={24} color={c.text} />
              </Pressable>
              <Text style={{ color: c.text, fontWeight: '700', marginRight: 'auto' }}>{selected.length}</Text>
              <ActionPill icon="people-circle-outline" label={t('friends.newGroup')} onPress={() => setGroupEdit({ members: selected })} />
              <ActionPill
                icon="add-circle"
                label={t('wizard.newOuting')}
                primary
                onPress={() => {
                  const people = selectedProfiles;
                  setSelected(null);
                  newOuting(people);
                }}
              />
            </View>
          ) : null}
        </>
      ) : null}

      {tab === 'groups' ? (
        <>
          <FlatList
            showsVerticalScrollIndicator={false}
            showsHorizontalScrollIndicator={false}
            refreshControl={<PullRefresh />}
            data={shownGroups}
            keyboardShouldPersistTaps="handled"
            keyExtractor={(g) => g.id}
            contentContainerStyle={{ paddingVertical: 8, paddingBottom: 96 }}
            ListHeaderComponent={
              (groups.data ?? []).length ? (
                <Body muted style={{ fontSize: 12, paddingHorizontal: 16, paddingBottom: 6 }}>
                  {t('friends.groupsHint')}
                </Body>
              ) : undefined
            }
            ListEmptyComponent={
              groups.isLoading ? undefined : allGroups.length ? (
                noResults
              ) : (
                <Empty icon="people-circle-outline" text={t('friends.groupsEmpty')} action={t('friends.newGroup')} onAction={() => setGroupEdit({})} />
              )
            }
            renderItem={({ item }) => (
              <Pressable
                onPress={() => setGroupAction(item)}
                accessibilityRole="button"
                style={({ pressed }) => [st.row, { backgroundColor: pressed ? c.chip : 'transparent' }]}
              >
                {item.members.length ? (
                  <AvatarStack people={item.members.map((m) => ({ id: m.id, name: m.display_name, url: m.avatar_url }))} size={48} />
                ) : (
                  <View style={[st.groupIcon, { backgroundColor: c.chip }]}>
                    <Ionicons name="people" size={24} color={c.muted} />
                  </View>
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: c.text, fontWeight: '600', fontSize: 16 }} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={{ color: c.muted, fontSize: 13 }} numberOfLines={1}>
                    {item.members.length ? item.members.map((m) => m.display_name).join(', ') : t('invite.emptyGroup')}
                  </Text>
                </View>
              </Pressable>
            )}
          />
          <Pressable
            onPress={() => setGroupEdit({})}
            accessibilityRole="button"
            accessibilityLabel={t('friends.newGroup')}
            style={({ pressed }) => [st.fab, { backgroundColor: c.primary, opacity: pressed ? 0.85 : 1 }]}
          >
            <Ionicons name="add" size={30} color="#fff" />
          </Pressable>
        </>
      ) : null}

      {tab === 'requests' ? (
        <FlatList
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          refreshControl={<PullRefresh />}
          data={shownRequests}
          keyboardShouldPersistTaps="handled"
          keyExtractor={(r) => `${r.dir}:${r.p.id}`}
          contentContainerStyle={{ paddingVertical: 8 }}
          ListEmptyComponent={
            friendships.isLoading ? undefined : requests.length ? noResults : <Empty icon="mail-open-outline" text={t('friends.noRequests')} />
          }
          renderItem={({ item, index }) => {
            const header = index === 0 || (item.dir === 'out' && index === shownIncoming);
            return (
              <>
                {header ? <SectionLabel>{item.dir === 'in' ? t('friends.requests') : t('friends.sentRequests')}</SectionLabel> : null}
                <View style={st.row}>
                  <Avatar name={item.p.display_name} url={item.p.avatar_url} seed={item.p.id} size={48} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ color: c.text, fontWeight: '600', fontSize: 16 }} numberOfLines={1}>
                      {item.p.display_name}
                    </Text>
                    <Text style={{ color: c.muted, fontSize: 13 }}>@{item.p.username}</Text>
                  </View>
                  {item.dir === 'in' ? (
                    <RequestButtons me={me} from={item.p.id} onDone={refresh} />
                  ) : (
                    <SmallButton label={t('friends.cancelRequest')} onPress={() => removeFriendship(me, item.p.id).then(refresh)} />
                  )}
                </View>
              </>
            );
          }}
        />
      ) : null}

      {tab === 'add' ? <AddFriend me={me} knownIds={new Set(rows.flatMap((r) => [r.requester_id, r.addressee_id]))} onSent={refresh} /> : null}

      {/* Πάτημα σε φίλο → ενέργειες */}
      <Sheet visible={!!actionFor} title={actionFor?.display_name ?? ''} onClose={() => setActionFor(null)}>
        {actionFor ? (
          <View style={{ gap: 4 }}>
            <View style={{ alignItems: 'center', gap: 4, marginBottom: 8 }}>
              <Avatar name={actionFor.display_name} url={actionFor.avatar_url} seed={actionFor.id} size={64} />
              <Text style={{ color: c.muted }}>@{actionFor.username}</Text>
            </View>
            <SheetAction
              icon="chatbubble-outline"
              label={t('friends.message')}
              onPress={() => {
                const f = actionFor;
                setActionFor(null);
                openChat(f.id);
              }}
            />
            <SheetAction
              icon="add-circle-outline"
              label={t('wizard.newOuting')}
              onPress={() => {
                const f = actionFor;
                setActionFor(null);
                newOuting([f]);
              }}
            />
            <SheetAction
              icon="flag-outline"
              label={t('friends.reportBlock')}
              onPress={() => {
                const f = actionFor;
                setActionFor(null);
                openModerationMenu({ id: f.id, name: f.display_name }, { onBlocked: refresh });
              }}
            />
            <SheetAction
              icon="person-remove-outline"
              label={t('friends.remove')}
              danger
              onPress={() => {
                const f = actionFor;
                setActionFor(null);
                askRemove(f);
              }}
            />
          </View>
        ) : null}
      </Sheet>

      {/* Πάτημα σε ομάδα → ενέργειες */}
      <Sheet visible={!!groupAction} title={groupAction?.name ?? ''} onClose={() => setGroupAction(null)}>
        {groupAction ? (
          <View style={{ gap: 4 }}>
            <SheetAction
              icon="add-circle-outline"
              label={t('wizard.newOuting')}
              onPress={() => {
                const g = groupAction;
                setGroupAction(null);
                newOuting([], [g]);
              }}
            />
            <SheetAction
              icon="create-outline"
              label={t('friends.editGroup')}
              onPress={() => {
                const g = groupAction;
                setGroupAction(null);
                setGroupEdit({ group: g });
              }}
            />
            <SheetAction
              icon="trash-outline"
              label={t('friends.deleteGroup')}
              danger
              onPress={() => {
                const g = groupAction;
                setGroupAction(null);
                confirmAction({
                  title: t('friends.deleteGroupTitle', { name: g.name }),
                  body: t('friends.deleteGroupBody'),
                  confirm: t('friends.deleteGroup'),
                  destructive: true,
                  onConfirm: () =>
                    deleteFriendGroup(g.id).then(
                      () => qc.invalidateQueries({ queryKey: ['friend-groups'] }),
                      (e) => Alert.alert(t('common.error'), errorMessage(e)),
                    ),
                });
              }}
            />
          </View>
        ) : null}
      </Sheet>

      <FriendGroupSheet
        visible={!!groupEdit}
        me={me}
        group={groupEdit?.group}
        initialMembers={groupEdit?.members}
        onClose={() => setGroupEdit(null)}
        onSaved={() => {
          setSelected(null);
          setTab('groups');
        }}
      />
    </Screen>
  );
}

/** Γραμμή φίλου: avatar · όνομα · @username (· ✓ σε λειτουργία επιλογής) */
function PersonRow({ profile, selected, onPress, onLongPress }: { profile: Profile; selected?: boolean; onPress: () => void; onLongPress: () => void }) {
  const c = useTheme();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole={selected === undefined ? 'button' : 'checkbox'}
      accessibilityState={selected === undefined ? undefined : { checked: selected }}
      accessibilityLabel={profile.display_name}
      style={({ pressed }) => [st.row, { backgroundColor: selected ? `${c.primary}1A` : pressed ? c.chip : c.bg }]}
    >
      {selected !== undefined ? <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={selected ? c.primary : c.muted} /> : null}
      <Avatar name={profile.display_name} url={profile.avatar_url} seed={profile.id} size={48} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: c.text, fontWeight: '600', fontSize: 16 }} numberOfLines={1}>
          {profile.display_name}
        </Text>
        <Text style={{ color: c.muted, fontSize: 13 }} numberOfLines={1}>
          @{profile.username}
        </Text>
      </View>
    </Pressable>
  );
}

function RequestButtons({ me, from, onDone }: { me: string; from: string; onDone: () => void }) {
  const { t } = useTranslation();
  const respond = useMutation({
    mutationFn: async (accept: boolean) => {
      const { error } = await supabase
        .from('friendships')
        .update({ status: accept ? 'accepted' : 'declined', responded_at: new Date().toISOString() })
        .eq('requester_id', from)
        .eq('addressee_id', me);
      if (error) throw error;
    },
    onSuccess: onDone,
    onError: (e) => Alert.alert(t('common.error'), errorMessage(e)),
  });
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      <SmallButton label={t('friends.accept')} primary onPress={() => respond.mutate(true)} />
      <SmallButton label={t('friends.decline')} onPress={() => respond.mutate(false)} />
    </View>
  );
}

/** Καρτέλα «Προσθήκη»: αναζήτηση με username + πρόσκληση στην εφαρμογή */
function AddFriend({ me, knownIds, onSent }: { me: string; knownIds: Set<string>; onSent: () => void }) {
  const { t } = useTranslation();
  const c = useTheme();
  const profile = useMyProfile();
  const [search, setSearch] = useState('');
  const [copied, setCopied] = useState(false);
  const term = search.trim().replace(/^@/, '').toLowerCase();
  const results = useQuery({
    queryKey: ['profile-search', term],
    enabled: term.length >= 3,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_url')
        .ilike('username', `${term}%`)
        .neq('id', me)
        .limit(15);
      if (error) throw error;
      return data as Profile[];
    },
  });
  const request = useMutation({
    mutationFn: async (to: string) => {
      const { error } = await supabase.from('friendships').insert({ requester_id: me, addressee_id: to });
      if (error) throw error;
    },
    onSuccess: onSent,
    onError: (e) => Alert.alert(t('common.error'), errorMessage(e)),
  });

  async function invite() {
    const username = profile.data?.username;
    const message = [t('wizard.inviteMessage'), username ? t('wizard.inviteAddMe', { username }) : null, APP_INVITE_URL || null].filter(Boolean).join('\n\n');
    if ((await inviteToApp(message)) === 'copied') {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  }

  return (
    <FlatList
      showsVerticalScrollIndicator={false}
      showsHorizontalScrollIndicator={false}
      data={term.length >= 3 ? (results.data ?? []) : []}
      keyExtractor={(p) => p.id}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingVertical: 12 }}
      ListHeaderComponent={
        <View style={{ paddingHorizontal: 16, paddingBottom: 8, gap: 6 }}>
          <Input clearable value={search} onChangeText={setSearch} placeholder={t('friends.search')} autoCapitalize="none" autoCorrect={false} />
          {profile.data?.username ? (
            <Body muted style={{ fontSize: 12 }}>
              {t('friends.myUsername', { username: profile.data.username })}
            </Body>
          ) : null}
          {term.length > 0 && term.length < 3 ? (
            <Body muted style={{ fontSize: 12 }}>
              {t('friends.min3')}
            </Body>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        term.length >= 3 && results.data && !results.isLoading ? (
          <Body muted style={{ paddingHorizontal: 16 }}>
            {t('friends.noResults')}
          </Body>
        ) : undefined
      }
      renderItem={({ item }) => (
        <View style={st.row}>
          <Avatar name={item.display_name} url={item.avatar_url} seed={item.id} size={44} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ color: c.text, fontWeight: '600' }} numberOfLines={1}>
              {item.display_name}
            </Text>
            <Text style={{ color: c.muted, fontSize: 13 }}>@{item.username}</Text>
          </View>
          {knownIds.has(item.id) ? (
            <Text style={{ color: c.muted, fontSize: 13 }}>{t('friends.already')}</Text>
          ) : (
            <SmallButton label={t('friends.add')} primary onPress={() => request.mutate(item.id)} />
          )}
        </View>
      )}
      ListFooterComponent={
        <View style={{ padding: 16, gap: 8, marginTop: 8 }}>
          <Body muted style={{ fontSize: 13 }}>
            {t('friends.notOnApp')}
          </Body>
          <Button variant="secondary" title={copied ? t('wizard.inviteCopied') : t('wizard.inviteToApp')} onPress={invite} />
        </View>
      }
    />
  );
}

function SectionLabel({ children }: { children: ReactNode }) {
  const c = useTheme();
  return (
    <Text
      style={{
        color: c.muted,
        fontWeight: '700',
        fontSize: 12,
        letterSpacing: 0.6,
        textTransform: 'uppercase',
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: 4,
      }}
    >
      {children}
    </Text>
  );
}

function Empty({ icon, text, action, onAction }: { icon: IconName; text: string; action?: string; onAction?: () => void }) {
  const c = useTheme();
  return (
    <View style={{ alignItems: 'center', padding: 32, gap: 12 }}>
      <Ionicons name={icon} size={48} color={c.muted} />
      <Body muted style={{ textAlign: 'center' }}>
        {text}
      </Body>
      {action && onAction ? <SmallButton label={action} primary onPress={onAction} /> : null}
    </View>
  );
}

function SmallButton({ label, onPress, primary }: { label: string; onPress: () => void; primary?: boolean }) {
  const c = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        paddingVertical: 7,
        paddingHorizontal: 14,
        borderRadius: 999,
        backgroundColor: primary ? c.primary : c.chip,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Text style={{ color: primary ? c.primaryText : c.text, fontWeight: '600', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

function ActionPill({ icon, label, onPress, primary }: { icon: IconName; label: string; onPress: () => void; primary?: boolean }) {
  const c = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 10,
        paddingHorizontal: 14,
        borderRadius: 999,
        backgroundColor: primary ? c.primary : c.chip,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <Ionicons name={icon} size={18} color={primary ? c.primaryText : c.text} />
      <Text style={{ color: primary ? c.primaryText : c.text, fontWeight: '700', fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

function SheetAction({ icon, label, onPress, danger }: { icon: IconName; label: string; onPress: () => void; danger?: boolean }) {
  const c = useTheme();
  const color = danger ? c.danger : c.text;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        paddingVertical: 13,
        paddingHorizontal: 6,
        borderRadius: 10,
        backgroundColor: pressed ? c.chip : 'transparent',
      })}
    >
      <Ionicons name={icon} size={22} color={color} />
      <Text style={{ color, fontWeight: '600', fontSize: 16 }}>{label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  bar: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, alignItems: 'center' },
  tabInner: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 12, paddingHorizontal: 2 },
  badge: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  underline: { height: 3, borderRadius: 2, alignSelf: 'stretch', marginHorizontal: 12, marginBottom: -StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 16 },
  groupIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  selectBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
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
});
