import Constants from 'expo-constants';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { Body, Button, Card, H1, Label, Screen } from '@/components/ui';
import { APP_INFO } from '@/legal/content';
import { useAuth } from '@/lib/auth';
import { useMyProfile } from '@/lib/profile';
import { errorMessage } from '@/lib/outings';
import { unregisterPush } from '@/lib/push';
import { supabase } from '@/lib/supabase';

export default function Profile() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const qc = useQueryClient();
  const me = session?.user.id;
  const [deleting, setDeleting] = useState(false);

  const profile = useMyProfile();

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
            const { error } = await supabase.rpc('delete_my_account');
            if (error) throw error;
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

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        <View style={{ alignItems: 'center', gap: 6, marginBottom: 8 }}>
          <Avatar name={profile.data?.display_name} url={profile.data?.avatar_url} seed={me} size={88} />
          <H1>{profile.data?.display_name ?? t('profile.guest')}</H1>
          {profile.data ? <Body muted>@{profile.data.username}</Body> : null}
          {session?.user.email ? <Body muted>{session.user.email}</Body> : null}
        </View>

        {me ? (
          <>
            <Card onPress={() => router.push('/history')} style={{ marginTop: 16 }}>
              <Body>🕘 {t('menu.history')}</Body>
            </Card>
            <Card onPress={() => router.push('/places')}>
              <Body>⭐ {t('saved.title')}</Body>
            </Card>
            <Card onPress={() => router.push('/settings')}>
              <Body>⚙️ {t('settings.title')}</Body>
            </Card>

            <Label>{t('profile.dangerZone')}</Label>
            <Button variant="danger" title={t('profile.deleteAccount')} onPress={confirmDelete} loading={deleting} />
          </>
        ) : null}

        <Body muted style={{ marginTop: 32, textAlign: 'center', fontSize: 12 }}>
          {APP_INFO.name} v{Constants.expoConfig?.version ?? '—'}
        </Body>
      </ScrollView>
    </Screen>
  );
}
