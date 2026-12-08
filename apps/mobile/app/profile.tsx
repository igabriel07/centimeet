import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import { useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type TextStyle } from 'react-native';
import { Avatar, avatarColor, AVATAR_COLORS, setChosenAvatarColor } from '@/components/Avatar';
import { BlurBackdrop } from '@/components/BlurBackdrop';
import { PullRefresh } from '@/components/PullRefresh';
import { AppText as Text, Button, Label, Screen, useTheme } from '@/components/ui';
import { APP_INFO } from '@/legal/content';
import { useAuth } from '@/lib/auth';
import { ACTIVITY_EMOJI, errorMessage } from '@/lib/outings';
import { updateMyProfile, USERNAME_RE, useMyProfile, useProfileStats } from '@/lib/profile';
import { unregisterPush } from '@/lib/push';
import { supabase } from '@/lib/supabase';
import { fonts, radius, space } from '@/theme';

/** web: χωρίς το μπλε περίγραμμα εστίασης του browser */
const noOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null;

export default function Profile() {
  const { t, i18n } = useTranslation();
  const c = useTheme();
  const { session } = useAuth();
  const qc = useQueryClient();
  const me = session?.user.id;
  const [deleting, setDeleting] = useState(false);

  const profile = useMyProfile();
  const stats = useProfileStats();
  const s = stats.data;
  const p = profile.data;

  // ---------- Επεξεργασία μέσα στη σελίδα (χωρίς pop-up) ----------
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [color, setColor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => setError(null), [name, username]);

  const startEdit = () => {
    if (!p) return;
    setName(p.display_name);
    setUsername(p.username);
    setColor(p.avatar_color);
    setError(null);
    setEditing(true);
  };

  const save = async () => {
    if (!me) return;
    const n = name.trim().replace(/\s+/g, ' ');
    const u = username.trim().toLowerCase();
    if (!n || n.length > 60) return setError(t('profile.nameInvalid'));
    if (!USERNAME_RE.test(u)) return setError(t('profile.usernameInvalid'));
    setSaving(true);
    try {
      await updateMyProfile(me, { display_name: n, username: u, avatar_color: color });
      setChosenAvatarColor(me, color);
      await qc.invalidateQueries({ queryKey: ['profile', me] });
      setEditing(false);
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      setError(msg === 'username_taken' ? t('profile.usernameTaken') : msg === 'invalid' ? t('profile.usernameInvalid') : errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  /** Απαιτείται από App Store & Google Play: οριστική διαγραφή μέσα από την εφαρμογή */
  function confirmDelete() {
    Alert.alert(t('profile.deleteTitle'), t('profile.deleteBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('profile.deleteConfirm'),
        style: 'destructive',
        onPress: async () => {
          setDeleting(true);
          try {
            await unregisterPush().catch(() => {});
            const { error: err } = await supabase.rpc('delete_my_account');
            if (err) throw err;
            await supabase.auth.signOut().catch(() => {});
            qc.clear();
            Alert.alert(t('profile.deleted'));
            router.replace('/(auth)/sign-in');
          } catch (e) {
            Alert.alert(t('common.error'), errorMessage(e));
          } finally {
            setDeleting(false);
          }
        },
      },
    ]);
  }

  const memberSince = s?.member_since ? new Date(s.member_since).toLocaleDateString(i18n.language, { month: 'long', year: 'numeric' }) : null;
  const autoColor = me ? avatarColor(me) : AVATAR_COLORS[0]!;

  return (
    <Screen>
      {/* Πάνω δεξιά: ✎ επεξεργασία · ✕ ακύρωση όσο επεξεργάζεσαι */}
      <Stack.Screen
        options={{
          headerRight: () =>
            me && p ? (
              <Pressable
                onPress={editing ? () => setEditing(false) : startEdit}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={editing ? t('common.cancel') : t('profile.edit')}
                style={{ paddingHorizontal: 4 }}
              >
                <Ionicons name={editing ? 'close' : 'create-outline'} size={24} color={c.text} />
              </Pressable>
            ) : null,
        }}
      />
      <ScrollView
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        refreshControl={editing ? undefined : <PullRefresh />}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16 }}
      >
        {/* ---------- Ταυτότητα ---------- */}
        <View style={{ alignItems: 'center' }}>
          <Avatar name={editing ? name : p?.display_name} url={p?.avatar_url} seed={me} size={112} color={editing ? color || autoColor : undefined} />

          {editing && !p?.avatar_url ? (
            // Χρώμα εικόνας
            <View style={st.swatches} accessibilityRole="radiogroup">
              {AVATAR_COLORS.map((col) => {
                const sel = (color || autoColor) === col;
                return (
                  <Pressable
                    key={col}
                    onPress={() => setColor(col === autoColor ? null : col)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: sel }}
                    hitSlop={4}
                    style={[st.swatchRing, { borderColor: sel ? c.text : 'transparent' }]}
                  >
                    <View style={[st.swatch, { backgroundColor: col }]}>{sel ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}</View>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {/* Όνομα */}
          {editing ? (
            <TextInput
              value={name}
              onChangeText={setName}
              maxLength={60}
              autoComplete="name"
              accessibilityLabel={t('profile.name')}
              placeholder={t('profile.name')}
              placeholderTextColor={c.muted}
              style={[st.nameInput, { color: c.text, borderColor: c.primary, fontFamily: fonts.bold }, noOutline]}
            />
          ) : (
            <Text style={[st.name, { color: c.text }]} numberOfLines={1}>
              {p?.display_name ?? t('profile.guest')}
            </Text>
          )}

          {/* «δημόσιο username» αριστερά · @username */}
          {p ? (
            <View style={st.userRow}>
              <View style={[st.badge, { backgroundColor: c.chip }]}>
                <Ionicons name="globe-outline" size={11} color={c.muted} />
                <Text style={{ color: c.muted, fontSize: 11, fontWeight: '600' }}>{t('profile.publicUsername')}</Text>
              </View>
              {editing ? (
                <View style={[st.userInputBox, { borderColor: c.primary }]}>
                  <Text style={{ color: c.muted, fontSize: 15 }}>@</Text>
                  <TextInput
                    value={username}
                    onChangeText={(v) => setUsername(v.toLowerCase().replace(/\s/g, ''))}
                    maxLength={24}
                    autoCapitalize="none"
                    autoCorrect={false}
                    accessibilityLabel={t('profile.username')}
                    style={[st.userInput, { color: c.text, fontFamily: fonts.medium }, noOutline]}
                  />
                </View>
              ) : (
                <Text style={{ color: c.muted, fontSize: 15 }}>@{p.username}</Text>
              )}
            </View>
          ) : null}

          {/* Email: δεν αλλάζει */}
          {session?.user.email ? (
            <View style={st.emailRow}>
              {editing ? <Ionicons name="lock-closed-outline" size={13} color={c.muted} /> : null}
              <Text style={{ color: c.muted, fontSize: 14 }}>{session.user.email}</Text>
            </View>
          ) : null}
          {editing ? (
            <Text style={{ color: c.muted, fontSize: 12, textAlign: 'center', marginTop: 6, paddingHorizontal: space.md }}>
              {t('profile.usernameHint')} {t('profile.emailLocked')}
            </Text>
          ) : null}
          {editing && error ? <Text style={{ color: c.danger, marginTop: space.sm, textAlign: 'center' }}>{error}</Text> : null}
        </View>

        {/* ---------- Στατιστικά (θολά όσο επεξεργάζεσαι) ---------- */}
        {me && s ? (
          <View style={{ marginTop: space.md }} pointerEvents={editing ? 'none' : 'auto'} accessibilityElementsHidden={editing}>
            <Label>{t('profile.stats.title')}</Label>
            <View style={st.grid}>
              <Stat value={s.created_count} label={t('profile.stats.created')} />
              <Stat value={s.joined_count} label={t('profile.stats.joined')} />
              <Stat value={s.total_count} label={t('profile.stats.total')} />
              <Stat value={s.friends_count} label={t('profile.stats.friends')} />
            </View>
            <View style={[st.list, { borderColor: c.border, backgroundColor: c.card }]}>
              {s.top_activity ? (
                <StatRow
                  icon="heart-outline"
                  label={t('profile.stats.topActivity')}
                  value={`${ACTIVITY_EMOJI[s.top_activity]} ${t(`activity.${s.top_activity}`)}`}
                />
              ) : null}
              {s.top_friend_name ? (
                <StatRow
                  icon="people-outline"
                  label={t('profile.stats.topFriend')}
                  value={s.top_friend_name}
                  sub={t('profile.stats.times', { count: s.top_friend_count ?? 0 })}
                />
              ) : null}
              {memberSince ? <StatRow icon="calendar-outline" label={t('profile.stats.memberSince')} value={memberSince} last /> : null}
            </View>
            {editing ? (
              <View style={[StyleSheet.absoluteFill, { borderRadius: radius.md, overflow: 'hidden' }]}>
                <BlurBackdrop inPage intensity={18} overlay={c.bg + 'B3'} inPageOverlay={c.bg + 'E0'} />
              </View>
            ) : null}
          </View>
        ) : null}

        {/* ---------- Τέρμα κάτω: Αποθήκευση (επεξεργασία) ή διαγραφή + έκδοση ---------- */}
        <View style={{ marginTop: 'auto', paddingTop: space.lg, alignItems: 'center', gap: space.sm }}>
          {editing ? (
            <View style={{ alignSelf: 'stretch' }}>
              <Button title={t('common.save')} onPress={save} loading={saving} />
            </View>
          ) : (
            <>
              {me ? (
                <Pressable
                  onPress={confirmDelete}
                  disabled={deleting}
                  accessibilityRole="button"
                  style={({ pressed }) => [st.delete, { borderColor: c.danger, opacity: deleting ? 0.5 : pressed ? 0.7 : 1 }]}
                >
                  {deleting ? <ActivityIndicator size="small" color={c.danger} /> : <Ionicons name="trash-outline" size={14} color={c.danger} />}
                  <Text style={{ color: c.danger, fontSize: 13, fontWeight: '600' }}>{t('profile.deleteAccount')}</Text>
                </Pressable>
              ) : null}
              <Text style={{ color: c.muted, fontSize: 11 }}>
                {APP_INFO.name} v{Constants.expoConfig?.version ?? '—'}
              </Text>
            </>
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  const c = useTheme();
  return (
    <View style={[st.stat, { borderColor: c.border, backgroundColor: c.card }]}>
      <Text style={{ color: c.primary, fontSize: 22, fontWeight: '700' }}>{value}</Text>
      <Text style={{ color: c.muted, fontSize: 11, textAlign: 'center' }} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

function StatRow({ icon, label, value, sub, last }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string; sub?: string; last?: boolean }) {
  const c = useTheme();
  return (
    <View style={[st.row, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border }]}>
      <Ionicons name={icon} size={16} color={c.icon} />
      <Text style={{ color: c.muted, flexShrink: 1 }}>{label}</Text>
      <View style={{ flex: 1, alignItems: 'flex-end' }}>
        <Text style={{ color: c.text, fontWeight: '600', textAlign: 'right' }} numberOfLines={1}>
          {value}
        </Text>
        {sub ? <Text style={{ color: c.muted, fontSize: 12 }}>{sub}</Text> : null}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  name: { fontSize: 24, fontWeight: '700', marginTop: 10, textAlign: 'center' },
  nameInput: {
    fontSize: 22,
    textAlign: 'center',
    marginTop: 10,
    borderBottomWidth: 1.5,
    paddingVertical: 4,
    paddingHorizontal: 8,
    width: 260,
    maxWidth: '100%',
  },
  userRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 6 },
  userInputBox: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1.5, paddingHorizontal: 4 },
  userInput: { fontSize: 15, paddingVertical: 2, paddingHorizontal: 2, width: 140 },
  emailRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 4 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginTop: 12, maxWidth: 300 },
  swatchRing: { borderWidth: 2, borderRadius: 999, padding: 2 },
  swatch: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', gap: 6 },
  stat: { flex: 1, alignItems: 'center', paddingVertical: 10, paddingHorizontal: 2, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md },
  list: { marginTop: space.sm, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, paddingHorizontal: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  delete: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 },
});
