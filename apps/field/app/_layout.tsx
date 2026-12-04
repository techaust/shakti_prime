import '../global.css';
import { Tabs } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createApi } from '../src/auth/api';
import { SessionProvider, useSession, useSessionState } from '../src/auth/session-context';
import { t } from '../src/i18n';
import { SignInScreen } from '../src/screens/sign-in-screen';
import { UnlockScreen } from '../src/screens/unlock-screen';
import { UpdateScreen } from '../src/screens/update-screen';
import { startSentry } from '../src/observability/sentry';
import { devicePhotoFiles } from '../src/jobs/photo-files';
import { createSyncEngine } from '../src/sync/engine';
import { phoneDatabase } from '../src/sync/native-database';
import { sessionTransport, SyncProvider, useSyncStatus } from '../src/sync/sync-context';
import { ThemeRoot } from '../src/theme';

startSentry();

/**
 * The app's frame: the theme, the session and the gate. Until the person is signed in, has opened
 * the app with their PIN or fingerprint and runs a version the server still serves, the gate shows
 * that step instead of the tabs.
 */
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeRoot>
        <SessionProvider>
          <Gate />
        </SessionProvider>
      </ThemeRoot>
    </SafeAreaProvider>
  );
}

function Gate() {
  const state = useSessionState();
  switch (state.status) {
    case 'loading':
      return (
        <View className="flex-1 items-center justify-center bg-bg">
          <ActivityIndicator accessibilityLabel={t('app.name')} />
        </View>
      );
    case 'signedOut':
      return <SignInScreen notice={state.notice} />;
    case 'locked':
      return <UnlockScreen key={String(state.hasPin)} hasPin={state.hasPin} />;
    case 'updateRequired':
      return <UpdateScreen minimum={state.minimum} />;
    case 'ready':
      return <ReadyApp owner={state.person?.email} />;
  }
}

/**
 * The app once open: the tabs, with the sync engine on the phone's own store (F2). The store
 * belongs to the person signed in; another person's is emptied before the first sync.
 */
function ReadyApp({ owner }: { owner: string | undefined }) {
  const session = useSession();
  const [engine] = useState(() =>
    createSyncEngine(phoneDatabase(), sessionTransport(createApi(), session), {
      ...(owner === undefined || owner === '' ? {} : { owner }),
      // F3: photos kept in the app's documents folder until the office has them.
      files: devicePhotoFiles,
    }),
  );
  return (
    <SyncProvider engine={engine}>
      <AppTabs />
    </SyncProvider>
  );
}

function AppTabs() {
  const status = useSyncStatus();
  return (
    <Tabs screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" options={{ title: t('tabs.today') }} />
      <Tabs.Screen name="check-in" options={{ title: t('tabs.checkIn') }} />
      <Tabs.Screen name="expenses" options={{ title: t('tabs.expenses') }} />
      <Tabs.Screen
        name="conflicts"
        options={{
          title: t('tabs.conflicts'),
          ...(status.toCheck === 0 ? {} : { tabBarBadge: status.toCheck }),
        }}
      />
      <Tabs.Screen name="settings" options={{ title: t('tabs.settings') }} />
      {/* F3: a job and its work, opened from Today, never tabs of their own. */}
      <Tabs.Screen name="job/[id]" options={{ href: null }} />
      <Tabs.Screen name="job/survey/[id]" options={{ href: null }} />
      <Tabs.Screen name="job/checklist/[id]" options={{ href: null }} />
      <Tabs.Screen name="job/material/[id]" options={{ href: null }} />
      <Tabs.Screen name="job/signature/[id]" options={{ href: null }} />
    </Tabs>
  );
}
