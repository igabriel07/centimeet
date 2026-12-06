import { CITIES, TRANSPORT_MODES } from '@centimeet/shared';
import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import type { ComponentProps, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { AppText as Text, Body, Chip, Row, Screen, useTheme } from '@/components/ui';
import { APP_INFO } from '@/legal/content';
import { registerForPush, unregisterPush } from '@/lib/push';
import { useAuth } from '@/lib/auth';
import { DEFAULT_PREFS, useMyPrefs, useSetPref } from '@/lib/prefs';
import { DEFAULT_SETTINGS, useSettings, type LanguagePref, type ThemePref } from '@/lib/settings';
import { radius, space } from '@/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** ⚙️ Ρυθμίσεις: εμφάνιση, γλώσσα, προεπιλογές νέας εξόδου, ειδοποιήσεις, σχετικά */
export default function SettingsScreen() {
  const { t } = useTranslation();
  const c = useTheme();
  const s = useSettings();
  const { session } = useAuth();
  const prefs = useMyPrefs();
  const setPref = useSetPref();
  const p = prefs.data ?? DEFAULT_PREFS;

  const themes: { key: ThemePref; icon: IconName }[] = [
    { key: 'system', icon: 'phone-portrait-outline' },
    { key: 'light', icon: 'sunny-outline' },
    { key: 'dark', icon: 'moon-outline' },
  ];
  const languages: LanguagePref[] = ['system', 'el', 'en'];

  async function toggleNotifications(on: boolean) {
    s.set('notifications', on);
    if (on) {
      const token = await registerForPush();
      if (!token && Platform.OS !== 'web') Alert.alert(t('settings.notificationsOff'), t('settings.notificationsHelp'));
    } else {
      await unregisterPush().catch(() => {});
    }
  }

  function resetAll() {
    const doIt = () => (Object.keys(DEFAULT_SETTINGS) as (keyof typeof DEFAULT_SETTINGS)[]).forEach((k) => s.set(k, DEFAULT_SETTINGS[k] as never));
    if (Platform.OS === 'web') return globalThis.confirm?.(t('settings.resetBody')) && doIt();
    Alert.alert(t('settings.reset'), t('settings.resetBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('settings.resetConfirm'), style: 'destructive', onPress: doIt },
    ]);
  }

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: 20, paddingBottom: 48 }}>
        <Section title={t('settings.appearance')}>
          <View style={[st.segment, { backgroundColor: c.chip }]} accessibilityRole="radiogroup">
            {themes.map(({ key, icon }) => {
              const on = s.theme === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => s.set('theme', key)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  style={[st.segItem, on && { backgroundColor: c.card, ...st.segShadow }]}
                >
                  <Ionicons name={icon} size={18} color={on ? c.primary : c.muted} />
                  <Text style={{ color: on ? c.text : c.muted, fontWeight: on ? '700' : '500', fontSize: 13 }}>{t(`settings.theme_${key}`)}</Text>
                </Pressable>
              );
            })}
          </View>
          <Hint>{t('settings.themeHint')}</Hint>
        </Section>

        <Section title={t('settings.language')}>
          <Row>
            {languages.map((l) => (
              <Chip key={l} label={t(`settings.lang_${l}`)} selected={s.language === l} onPress={() => s.set('language', l)} />
            ))}
          </Row>
        </Section>

        <Section title={t('settings.newOuting')}>
          <Body style={{ fontWeight: '600', marginBottom: 6 }}>{t('settings.defaultCity')}</Body>
          <Row>
            {CITIES.map((ct) => (
              <Chip key={ct} label={t(`city.${ct}`)} selected={s.defaultCity === ct} onPress={() => s.set('defaultCity', ct)} />
            ))}
          </Row>
          <Body style={{ fontWeight: '600', marginTop: 14, marginBottom: 6 }}>{t('settings.defaultMode')}</Body>
          <Row>
            <Chip label={t('settings.noDefault')} selected={s.defaultMode === null} onPress={() => s.set('defaultMode', null)} />
            {TRANSPORT_MODES.map((m) => (
              <Chip key={m} label={t(`mode.${m}`)} selected={s.defaultMode === m} onPress={() => s.set('defaultMode', m)} />
            ))}
          </Row>
        </Section>

        {/* Συναντήσεις: ποιοι μπορούν να με βάλουν κατευθείαν (αποθηκεύεται στον λογαριασμό, όχι στη συσκευή) */}
        {session ? (
          <Section title={t('settings.meets')}>
            <ToggleRow
              icon="person-add-outline"
              label={t('settings.friendsDirect')}
              hint={t('settings.friendsDirectHint')}
              value={p.friendsDirectAdd}
              onChange={(v) => setPref.mutate({ friendsDirectAdd: v })}
            />
            <ToggleRow
              icon="people-outline"
              label={t('settings.groupsDirect')}
              hint={t('settings.groupsDirectHint')}
              value={p.groupsDirectAdd}
              onChange={(v) => setPref.mutate({ groupsDirectAdd: v })}
            />
          </Section>
        ) : null}

        <Section title={t('settings.privacyPerms')}>
          <ToggleRow
            icon="notifications-outline"
            label={t('settings.notifications')}
            hint={t('settings.notificationsHint')}
            value={s.notifications}
            onChange={toggleNotifications}
          />
          {Platform.OS !== 'web' ? (
            <LinkRow
              icon="location-outline"
              label={t('settings.locationPerm')}
              hint={t('settings.locationPermHint')}
              onPress={() => Linking.openSettings().catch(() => {})}
            />
          ) : null}
        </Section>

        <Section title={t('profile.about')}>
          <LinkRow
            icon="document-text-outline"
            label={t('profile.terms')}
            onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'terms' } })}
          />
          <LinkRow
            icon="shield-checkmark-outline"
            label={t('profile.privacy')}
            onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'privacy' } })}
          />
          <LinkRow
            icon="mail-outline"
            label={t('menu.contact')}
            hint={APP_INFO.contactEmail}
            onPress={() => Linking.openURL(`mailto:${APP_INFO.contactEmail}`).catch(() => {})}
          />
          <Hint>{t('settings.osm')}</Hint>
        </Section>

        <Pressable onPress={resetAll} accessibilityRole="button" style={{ alignSelf: 'center', marginTop: 8, padding: 8 }}>
          <Text style={{ color: c.muted, fontSize: 13, textDecorationLine: 'underline' }}>{t('settings.reset')}</Text>
        </Pressable>
        <Body muted style={{ marginTop: 8, textAlign: 'center', fontSize: 12 }}>
          {APP_INFO.name} v{Constants.expoConfig?.version ?? '—'}
        </Body>
      </ScrollView>
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const c = useTheme();
  return (
    <View style={{ marginBottom: 22 }}>
      <Text style={{ color: c.muted, fontWeight: '700', fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: 8 }}>{title}</Text>
      <View style={[st.card, { backgroundColor: c.card, borderColor: c.border }]}>{children}</View>
    </View>
  );
}

function Hint({ children }: { children: ReactNode }) {
  return (
    <Body muted style={{ fontSize: 12, marginTop: 8 }}>
      {children}
    </Body>
  );
}

function ToggleRow({ icon, label, hint, value, onChange }: { icon: IconName; label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  const c = useTheme();
  return (
    <View style={st.row}>
      <Ionicons name={icon} size={22} color={c.text} />
      <View style={{ flex: 1 }}>
        <Body style={{ fontWeight: '600' }}>{label}</Body>
        {hint ? (
          <Body muted style={{ fontSize: 12 }}>
            {hint}
          </Body>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: c.primary, false: c.border }}
        thumbColor="#fff"
        {...(Platform.OS === 'web' ? ({ activeThumbColor: '#fff', activeTrackColor: c.primary } as object) : {})}
        accessibilityLabel={label}
      />
    </View>
  );
}

function LinkRow({ icon, label, hint, onPress }: { icon: IconName; label: string; hint?: string; onPress: () => void }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [st.row, { opacity: pressed ? 0.6 : 1 }]}>
      <Ionicons name={icon} size={22} color={c.text} />
      <View style={{ flex: 1 }}>
        <Body style={{ fontWeight: '600' }}>{label}</Body>
        {hint ? (
          <Body muted style={{ fontSize: 12 }}>
            {hint}
          </Body>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={c.muted} />
    </Pressable>
  );
}

const st = StyleSheet.create({
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.md },
  segment: { flexDirection: 'row', borderRadius: radius.md, padding: 3 },
  segItem: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 9, borderRadius: radius.md - 2 },
  segShadow: { shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10 },
});
