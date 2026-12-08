import '@/i18n';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, useFonts } from '@expo-google-fonts/inter';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, type ReactNode } from 'react';
import { Alert, Platform, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { useColorMode, useTheme } from '@/components/ui';
import { AuthProvider, useAuth } from '@/lib/auth';
import { BlurRoot } from '@/lib/blurTarget';
import { stripEmojiFromAlerts } from '@/lib/icons';
import { useSettings } from '@/lib/settings';
import { initMonitoring, reportError, wrapRoot } from '@/lib/monitoring';
import { registerForPush, useNotificationRouting } from '@/lib/push';
import { fonts } from '@/theme';

initMonitoring();
SplashScreen.preventAutoHideAsync().catch(() => {});

// Μονόχρωμη εμφάνιση: χωρίς πολύχρωμα emoji ούτε στα Alert
stripEmojiFromAlerts(Alert);

// Web: καμία ορατή μπάρα κύλισης πουθενά (όπως σε εφαρμογή κινητού) — η κύλιση γίνεται κανονικά με δάχτυλο/ροδέλα
if (Platform.OS === 'web' && typeof document !== 'undefined' && !document.getElementById('no-scrollbars')) {
  const style = document.createElement('style');
  style.id = 'no-scrollbars';
  style.textContent = '*{scrollbar-width:none;-ms-overflow-style:none}*::-webkit-scrollbar{display:none;width:0;height:0}';
  document.head.appendChild(style);
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 30_000 },
    mutations: { onError: (e) => reportError(e, { where: 'mutation' }) },
  },
});

/** Μετά τη σύνδεση: push token (αν δεν τις έκλεισε ο χρήστης στις Ρυθμίσεις) + άνοιγμα οθόνης από ειδοποίηση */
function PushSetup() {
  const { session } = useAuth();
  const notifications = useSettings((s) => s.notifications);
  useEffect(() => {
    if (session && notifications) registerForPush();
  }, [session, notifications]);
  useNotificationRouting(!!session);
  return null;
}

/** Η μπάρα κατάστασης ακολουθεί το θέμα της εφαρμογής (και την επιλογή στις Ρυθμίσεις) */
function ThemedStatusBar() {
  return <StatusBar style={useColorMode() === 'dark' ? 'light' : 'dark'} />;
}

function RootStack() {
  const c = useTheme();
  const { t } = useTranslation();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: c.bg },
        headerTintColor: c.text,
        headerTitleStyle: { fontFamily: fonts.semibold },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: c.bg },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="(auth)/sign-in" options={{ headerShown: false }} />
      <Stack.Screen name="(auth)/sign-up" options={{ headerShown: false }} />
      <Stack.Screen name="(auth)/forgot-password" options={{ headerShown: false }} />
      <Stack.Screen name="(auth)/email-code" options={{ headerShown: false }} />
      <Stack.Screen name="auth-callback" options={{ headerShown: false }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="outing/new" options={{ title: t('wizard.newOuting') }} />
      <Stack.Screen name="outing/[id]" options={{ title: '' }} />
      <Stack.Screen name="outing/results" options={{ title: t('results.title') }} />
      <Stack.Screen name="outing/venue/[venueId]" options={{ title: '' }} />
      <Stack.Screen name="chat/[conversationId]" options={{ title: t('messages.title') }} />
      <Stack.Screen name="legal/[doc]" options={{ title: '' }} />
      <Stack.Screen name="history" options={{ title: t('history.title') }} />
      <Stack.Screen name="calendar" options={{ title: t('calendar.title') }} />
      <Stack.Screen name="places" options={{ title: t('saved.title') }} />
      <Stack.Screen name="profile" options={{ title: t('tabs.profile') }} />
      <Stack.Screen name="settings" options={{ title: t('settings.title') }} />
    </Stack>
  );
}

/**
 * Web σε υπολογιστή: η εφαρμογή στη μέση της οθόνης με πλάτος κινητού/tablet (όχι απλωμένη σε όλη την οθόνη).
 * Στο κινητό (native ή μικρή οθόνη browser) δεν αλλάζει τίποτα.
 */
function WebFrame({ children }: { children: ReactNode }) {
  const c = useTheme();
  const { width } = useWindowDimensions();
  if (Platform.OS !== 'web' || width < 760) return <>{children}</>;
  return (
    <View style={{ flex: 1, backgroundColor: c.chip, alignItems: 'center' }}>
      <View
        style={{
          flex: 1,
          width: '100%',
          maxWidth: 520,
          backgroundColor: c.bg,
          borderLeftWidth: 1,
          borderRightWidth: 1,
          borderColor: c.border,
          overflow: 'hidden',
        }}
      >
        {children}
      </View>
    </View>
  );
}

function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  const ready = fontsLoaded || !!fontError; // αν αποτύχει η γραμματοσειρά, συνεχίζουμε με του συστήματος

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  if (!ready) return null;
  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <ThemedStatusBar />
            <PushSetup />
            <BlurRoot>
              <WebFrame>
                <RootStack />
              </WebFrame>
            </BlurRoot>
          </AuthProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}

export default wrapRoot(RootLayout);
