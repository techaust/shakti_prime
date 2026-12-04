import { useState } from 'react';
import { Linking } from 'react-native';
import { useSession, useSessionState } from '../auth/session-context';
import { Body, Button, Notice, Screen } from '../components/ui';
import { appVersion, STORE_URL } from '../config';
import { t } from '../i18n';
import { AlertsPanel } from '../push/alerts-panel';
import { SyncStatusPanel } from '../sync/sync-status-panel';
import { UploadPanel } from '../uploads/upload-panel';

/**
 * Who is signed in, the app's version (F5: and a newer one on the Play Store, which never blocks),
 * what waits to be sent, the photos and the alerts (F5), and signing this phone out.
 */
export function SettingsScreen() {
  const session = useSession();
  const state = useSessionState();
  const [pending, setPending] = useState(false);
  const person = state.status === 'ready' ? state.person : null;
  const newer = state.status === 'ready' ? state.newerVersion : undefined;
  return (
    <Screen title={t('settings.title')}>
      {person === null ? null : <Body>{t('settings.signedInAs', { name: person.name })}</Body>}
      {person === null || person.email === '' ? null : <Body muted>{person.email}</Body>}
      <Body muted>{t('settings.version', { version: appVersion() })}</Body>
      {newer === undefined ? null : (
        <>
          <Notice tone="info">{t('settings.newer', { version: newer })}</Notice>
          <Button
            variant="secondary"
            label={t('settings.openStore')}
            onPress={() => void Linking.openURL(STORE_URL)}
          />
        </>
      )}
      <SyncStatusPanel />
      <UploadPanel />
      <AlertsPanel />
      <Body muted>{t('settings.signOutConfirm')}</Body>
      <Button
        variant="secondary"
        label={pending ? t('settings.signingOut') : t('settings.signOut')}
        pending={pending}
        onPress={() => {
          setPending(true);
          void session.signOut();
        }}
      />
    </Screen>
  );
}
