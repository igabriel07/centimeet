/**
 * Πάνω μπάρα των καρτελών: λογότυπο + «CentiMeet» αριστερά, εικόνα προφίλ δεξιά.
 * Το εικονίδιο προφίλ ανοίγει το μενού λογαριασμού (ProfileMenu): η μπάρα μένει ορατή
 * (με ✕ στη θέση της εικόνας) και το υπόλοιπο της εφαρμογής θολώνει από πίσω.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import { BlurView } from 'expo-blur';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Animated, Easing, Image, Linking, Modal, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { APP_INFO } from '@/legal/content';
import { useAuth } from '@/lib/auth';
import { useBlurTarget } from '@/lib/blurTarget';
import { useMyProfile } from '@/lib/profile';
import { useSignOut } from '@/lib/useSignOut';
import { space, typeScale } from '@/theme';
import { Avatar } from './Avatar';
import { AppText as Text, useColorMode, useTheme } from './ui';

type IconName = ComponentProps<typeof Ionicons>['name'];

const BAR_HEIGHT = 56;
/** Web σε υπολογιστή: η εφαρμογή είναι σε στήλη 520px στη μέση (βλ. WebFrame στο _layout) */
const WEB_FRAME = 520;

function useFrameWidth() {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= 760 ? WEB_FRAME : undefined;
}

/** Λογότυπο + όνομα εφαρμογής (προσωρινό λογότυπο: το εικονίδιο της εφαρμογής) */
function Brand() {
  const c = useTheme();
  return (
    <View style={st.brand} accessibilityRole="header">
      <Image source={require('../../assets/icon.png')} style={st.logo} accessibilityIgnoresInvertColors />
      <Text style={{ color: c.text, fontSize: 20, fontWeight: '700', letterSpacing: -0.3 }}>{APP_INFO.name}</Text>
    </View>
  );
}

function Bar({ right }: { right: React.ReactNode }) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top, backgroundColor: c.bg }}>
      <View style={st.bar}>
        <Brand />
        {right}
      </View>
    </View>
  );
}

export function AppHeader() {
  const { t } = useTranslation();
  const c = useTheme();
  const { session } = useAuth();
  const profile = useMyProfile();
  const [open, setOpen] = useState(false);
  return (
    <>
      <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border }}>
        <Bar
          right={
            <Pressable
              onPress={() => setOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={t('menu.account')}
              hitSlop={8}
              style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
            >
              {session ? (
                <Avatar name={profile.data?.display_name} url={profile.data?.avatar_url} seed={session.user.id} size={34} />
              ) : (
                <Ionicons name="person-circle-outline" size={34} color={c.text} />
              )}
            </Pressable>
          }
        />
      </View>
      <ProfileMenu visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

function ProfileMenu({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const c = useTheme();
  const mode = useColorMode();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const frame = useFrameWidth();
  const { session } = useAuth();
  const profile = useMyProfile();
  const signOut = useSignOut();
  const blurTarget = useBlurTarget();
  const panelWidth = Math.min(320, (frame ?? width) * 0.85);

  const x = useRef(new Animated.Value(panelWidth)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(visible);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      x.setValue(panelWidth);
      Animated.parallel([
        Animated.timing(x, { toValue: 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: Platform.OS !== 'web' }),
      ]).start();
    } else if (mounted) {
      Animated.parallel([
        Animated.timing(x, { toValue: panelWidth, duration: 180, easing: Easing.in(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(fade, { toValue: 0, duration: 180, useNativeDriver: Platform.OS !== 'web' }),
      ]).start(() => setMounted(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  /** Κλείνει πρώτα το μενού και μετά ανοίγει την οθόνη (ομαλή μετάβαση) */
  const go = (fn: () => void) => {
    onClose();
    setTimeout(fn, 190);
  };

  const confirmSignOut = () => {
    const doIt = () => go(signOut);
    if (Platform.OS === 'web') {
      // Το Alert με κουμπιά δεν υποστηρίζεται στον browser
      if (globalThis.confirm?.(`${t('menu.signOutTitle')}\n${t('menu.signOutBody')}`)) doIt();
      return;
    }
    Alert.alert(t('menu.signOutTitle'), t('menu.signOutBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('profile.signOut'), style: 'destructive', onPress: doIt },
    ]);
  };

  const items: { icon: IconName; label: string; onPress: () => void }[] = [
    { icon: 'person-outline', label: t('tabs.profile'), onPress: () => router.push('/profile') },
    { icon: 'calendar-outline', label: t('calendar.title'), onPress: () => router.push('/calendar') },
    { icon: 'time-outline', label: t('history.title'), onPress: () => router.push('/history') },
    { icon: 'star-outline', label: t('saved.title'), onPress: () => router.push('/places') },
    { icon: 'settings-outline', label: t('settings.title'), onPress: () => router.push('/settings') },
  ];
  const links: { label: string; onPress: () => void }[] = [
    { label: t('profile.terms'), onPress: () => router.push({ pathname: '/legal/[doc]', params: { doc: 'terms' } }) },
    { label: t('menu.privacyShort'), onPress: () => router.push({ pathname: '/legal/[doc]', params: { doc: 'privacy' } }) },
    { label: t('menu.contact'), onPress: () => Linking.openURL(`mailto:${APP_INFO.contactEmail}`).catch(() => {}) },
  ];

  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      {/* Θολό φόντο σε όλη την οθόνη */}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade }]}>
        <BlurView
          intensity={30}
          tint={mode}
          blurTarget={blurTarget}
          blurMethod={blurTarget ? 'dimezisBlurViewSdk31Plus' : 'none'}
          style={StyleSheet.absoluteFill}
        />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: mode === 'dark' ? 'rgba(0,0,0,0.35)' : 'rgba(0,0,0,0.15)' }]} />
      </Animated.View>

      <View style={{ flex: 1, width: '100%', maxWidth: frame, alignSelf: 'center', overflow: 'hidden' }}>
        {/* Η πάνω μπάρα μένει ορατή — ✕ στη θέση του προφίλ */}
        <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border }}>
          <Bar
            right={
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={t('common.close')}
                hitSlop={8}
                style={({ pressed }) => [st.close, { backgroundColor: pressed ? c.chip : 'transparent' }]}
              >
                <Ionicons name="close" size={28} color={c.text} />
              </Pressable>
            }
          />
        </View>

        <View style={{ flex: 1 }}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('common.close')} />
          <Animated.View
            style={[
              st.panel,
              {
                width: panelWidth,
                backgroundColor: c.card,
                borderLeftColor: c.border,
                paddingBottom: insets.bottom + space.md,
                transform: [{ translateX: x }],
              },
            ]}
          >
            {/* Ποιος είμαι */}
            {session ? (
              <Pressable
                onPress={() => go(() => router.push('/profile'))}
                accessibilityRole="button"
                style={({ pressed }) => [st.me, { backgroundColor: pressed ? c.chip : 'transparent' }]}
              >
                <Avatar name={profile.data?.display_name} url={profile.data?.avatar_url} seed={session.user.id} size={48} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: c.text, fontWeight: '700', fontSize: typeScale.title }} numberOfLines={1}>
                    {profile.data?.display_name ?? ''}
                  </Text>
                  {profile.data?.username ? (
                    <Text style={{ color: c.muted, fontSize: typeScale.small }} numberOfLines={1}>
                      @{profile.data.username}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            ) : null}
            <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.border, marginVertical: space.sm }} />

            {items.map((it) => (
              <Pressable
                key={it.label}
                onPress={() => go(it.onPress)}
                accessibilityRole="button"
                style={({ pressed }) => [st.item, { backgroundColor: pressed ? c.chip : 'transparent' }]}
              >
                <Ionicons name={it.icon} size={22} color={c.text} />
                <Text style={{ flex: 1, color: c.text, fontSize: typeScale.body, fontWeight: '500' }}>{it.label}</Text>
                <Ionicons name="chevron-forward" size={18} color={c.muted} />
              </Pressable>
            ))}

            <View style={{ flex: 1 }} />

            {/* Κάτω: διακριτικά οι όροι/απόρρητο/επικοινωνία · αποσύνδεση κάτω δεξιά */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', paddingTop: space.md, paddingHorizontal: space.xs }}>
              {links.map((l, i) => (
                <View key={l.label} style={{ flexDirection: 'row', alignItems: 'center' }}>
                  {i ? <Text style={{ color: c.muted, fontSize: 12, marginHorizontal: 6 }}>·</Text> : null}
                  <Pressable onPress={() => go(l.onPress)} accessibilityRole="link" hitSlop={6}>
                    <Text style={{ color: c.muted, fontSize: 12 }}>{l.label}</Text>
                  </Pressable>
                </View>
              ))}
            </View>
            <View style={st.footer}>
              <Text style={{ flex: 1, color: c.muted, fontSize: 11, opacity: 0.8 }}>
                {APP_INFO.name} v{Constants.expoConfig?.version ?? '—'}
              </Text>
              {session ? (
                <Pressable
                  onPress={confirmSignOut}
                  accessibilityRole="button"
                  hitSlop={8}
                  style={({ pressed }) => [st.signOut, { borderColor: c.border, backgroundColor: pressed ? c.chip : 'transparent' }]}
                >
                  <Ionicons name="log-out-outline" size={18} color={c.danger} />
                  <Text style={{ color: c.danger, fontWeight: '600', fontSize: 14 }}>{t('profile.signOut')}</Text>
                </Pressable>
              ) : null}
            </View>
          </Animated.View>
        </View>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  bar: { height: BAR_HEIGHT, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 30, height: 30, borderRadius: 8 },
  close: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  panel: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    paddingTop: space.md,
    paddingHorizontal: space.md,
    borderLeftWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 12,
  },
  me: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm, borderRadius: 12 },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 13, paddingHorizontal: space.sm, borderRadius: 12 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingTop: space.sm, paddingHorizontal: space.xs },
  signOut: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1 },
});
