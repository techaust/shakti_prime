import '../global.css';
import { Tabs } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createApi } from '../src/auth/api';
import { endsSession, type SessionState } from '../src/auth/session';
import { SessionProvider, useSession, useSessionState } from '../src/auth/session-context';
import { phoneStores } from '../src/auth/empty-phone';
import { useOfficeCheck, useSignedOutWork } from '../src/auth/signed-out-work';
import { CoveredContext } from '../src/components/overlay';
import { t, type MessageKey } from '../src/i18n';
import { CodeAgainScreen } from '../src/screens/code-again-screen';
import { SignInScreen } from '../src/screens/sign-in-screen';
import { UnlockScreen } from '../src/screens/unlock-screen';
import { UpdateScreen } from '../src/screens/update-screen';
import { startSentry } from '../src/observability/sentry';
import { devicePhotoFiles, phoneFiles } from '../src/jobs/photo-files';
import { createSyncEngine } from '../src/sync/engine';
import { phoneDatabase, phoneStoreInside } from '../src/sync/native-database';
import { sessionPhotoTransport, sessionTransport, SyncProvider } from '../src/sync/sync-context';
import { listenForAlertTaps } from '../src/push/alert-taps';
import { AlertsProvider, sessionAlertsDeps } from '../src/push/alerts-context';
import { appUploader } from '../src/uploads/app-uploader';
import { UploadProvider } from '../src/uploads/upload-context';
import { createUploader } from '../src/uploads/uploader';
import { BarProvider, BarSlot, FieldTabBar } from '../src/navigation/tab-bar';
import { ThemeRoot, useColors } from '../src/theme';

startSentry();

/** What the phone removes when the office orders it emptied. */
const stores = phoneStores({
  database: phoneDatabase,
  inside: phoneStoreInside,
  files: phoneFiles,
});

/**
 * The app's frame: the theme, the session and the gate. Until the person is signed in, has opened
 * the app with their PIN or fingerprint and runs a version the server still serves, the gate shows
 * that step instead of the tabs.
 */
export default function RootLayout() {
  // F5: an alert's tap is kept from the app's start, opened once the person has unlocked.
  useEffect(() => listenForAlertTaps(), []);
  return (
    <SafeAreaProvider>
      <ThemeRoot>
        <SessionProvider stores={stores}>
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
        <View className="flex-1 items-center justify-center bg-surface">
          <Opening />
        </View>
      );
    case 'signedOut':
      return <SignedOut notice={state.notice} />;
    case 'locked':
      return <Locked key={String(state.hasPin)} hasPin={state.hasPin} />;
    case 'updateRequired':
      return <UpdateFirst minimum={state.minimum} />;
    case 'ready':
    case 'codeDue':
      return <OpenApp state={state} />;
  }
}

function Opening() {
  const colors = useColors();
  return <ActivityIndicator color={colors.accent} accessibilityLabel={t('app.name')} />;
}

/** The sign-in screen, while the phone does what a sign-out still asks of it. */
function SignedOut({ notice }: { notice: MessageKey | undefined }) {
  useSignedOutWork(phoneDatabase(), devicePhotoFiles);
  return <SignInScreen notice={notice} />;
}

/** The unlock screen, where a phone the office signed out hears of it with no PIN typed. */
function Locked({ hasPin }: { hasPin: boolean }) {
  useOfficeCheck();
  return <UnlockScreen hasPin={hasPin} />;
}

/** The update screen, which hears of it too; F5: with what is kept, sent after the update. */
function UpdateFirst({ minimum }: { minimum: string | undefined }) {
  useOfficeCheck();
  return <UpdateScreen minimum={minimum} database={phoneDatabase()} />;
}

/** Asks the office on a screen that has no question of its own. */
function AsksOffice() {
  useOfficeCheck();
  return null;
}

/**
 * The app once open, and (SR1-M1) the authenticator code asked again over it: the tabs stay where
 * they were beneath the code screen, hidden from the screen reader, and the sync loop goes on, so
 * the app is back where it was once the code is accepted. A code asked at the unlock, before the
 * app first opened, shows the code screen alone.
 */
function OpenApp({ state }: { state: Extract<SessionState, { status: 'ready' | 'codeDue' }> }) {
  const [opened, setOpened] = useState<{ owner: string } | null>(null);
  if (state.status === 'ready' && opened === null) setOpened({ owner: state.userId });
  const codeDue = state.status === 'codeDue';
  return (
    <View className="flex-1 bg-surface">
      {opened === null ? null : (
        <View
          className="flex-1"
          accessibilityElementsHidden={codeDue}
          importantForAccessibility={codeDue ? 'no-hide-descendants' : 'auto'}
        >
          <CoveredContext value={codeDue}>
            <ReadyApp owner={opened.owner} />
          </CoveredContext>
        </View>
      )}
      {codeDue ? (
        <View className="absolute inset-0 bg-surface">
          {/* Over an open app the sync still hears the office; before that nothing else would. */}
          {opened === null ? <AsksOffice /> : null}
          <CodeAgainScreen />
        </View>
      ) : null}
    </View>
  );
}

/**
 * The app once open: the tabs, with the sync engine on the phone's own store (F2), and (F5) the
 * uploader beside it and the alerts. The store belongs to the person signed in; another person's
 * is emptied before the first sync. The uploader is the app's one for the person (`appUploader`),
 * kept across a lock, and sends nothing while the app is not open.
 */
function ReadyApp({ owner }: { owner: string }) {
  const session = useSession();
  const [parts] = useState(() => {
    const api = createApi();
    const blocked = () => session.getState().status === 'updateRequired';
    // F5: a photo kept starts the uploader at once (its loop hands back `kick` when it starts).
    let kick: (force?: boolean) => void = () => undefined;
    const engine = createSyncEngine(phoneDatabase(), sessionTransport(api, session), {
      owner,
      // F3: photos kept in the app's documents folder until the office has them.
      files: devicePhotoFiles,
      blocked,
      onPhotoKept: () => {
        kick();
      },
      // G4: F5's uploader queue, read before each pull for the office's Phones lines.
      photosWaiting: async () => {
        await uploader.refreshStatus();
        const { waiting, oldestTakenAt } = uploader.getStatus();
        return { waiting, oldestTakenAt };
      },
    });
    // F5: the photos go beside the engine; one landing nudges this opening's sync so its command
    // goes. A lock or a sign-out stops a run going at its next step.
    const uploader = appUploader(
      owner,
      () => {
        void engine.syncOnce().then((outcome) => {
          if (outcome.kind === 'refused') void session.refused(outcome.reason);
        });
      },
      (onLanded) =>
        createUploader(phoneDatabase(), sessionPhotoTransport(api, session), {
          owner,
          files: devicePhotoFiles,
          blocked: () => session.getState().status !== 'ready',
          endsSession,
          onLanded,
        }),
    );
    return {
      engine,
      uploader,
      alerts: sessionAlertsDeps(api, session),
      setKick: (next: (force?: boolean) => void) => {
        kick = next;
      },
    };
  });
  return (
    <SyncProvider engine={parts.engine}>
      <UploadProvider uploader={parts.uploader} onReady={parts.setKick}>
        <AlertsProvider engine={parts.engine} deps={parts.alerts}>
          <AppTabs />
        </AlertsProvider>
      </UploadProvider>
    </SyncProvider>
  );
}

/** The tabs under the app's own bar (vs-field), each on the theme's ground. */
function AppTabs() {
  const colors = useColors();
  return (
    <BarProvider>
      <Tabs
        tabBar={(props) => <FieldTabBar {...props} />}
        screenLayout={({ route, children }) => <BarSlot routeKey={route.key}>{children}</BarSlot>}
        screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.surface } }}
      >
        <Tabs.Screen name="index" options={{ title: t('tabs.today') }} />
        <Tabs.Screen name="check-in" options={{ title: t('tabs.checkIn') }} />
        <Tabs.Screen name="expenses" options={{ title: t('tabs.expenses') }} />
        <Tabs.Screen name="conflicts" options={{ title: t('tabs.conflicts') }} />
        <Tabs.Screen name="settings" options={{ title: t('tabs.settings') }} />
        <Tabs.Screen name="kept" options={{ href: null }} />
        {/* F3: a job and its work, opened from Today, which stays marked in the bar. */}
        <Tabs.Screen name="job/[id]" options={{ href: null }} />
        <Tabs.Screen name="job/survey/[id]" options={{ href: null }} />
        <Tabs.Screen name="job/checklist/[id]" options={{ href: null }} />
        <Tabs.Screen name="job/material/[id]" options={{ href: null }} />
        <Tabs.Screen name="job/signature/[id]" options={{ href: null }} />
      </Tabs>
    </BarProvider>
  );
}
