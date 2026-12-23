import { useState } from 'react';
import { Linking } from 'react-native';
import { useSession, useSessionState } from '../auth/session-context';
import { Body, Button, Notice, Screen } from '../components/ui';
import { appVersion, STORE_URL } from '../config';
import { t } from '../i18n';
import { unsavedWork } from '../jobs/unsaved-work';
import { AlertsPanel } from '../push/alerts-panel';
import { LookPanel } from './look-panel';
import { useMaybeSyncEngine } from '../sync/sync-context';
import { SyncStatusPanel } from '../sync/sync-status-panel';
import { UploadPanel } from '../uploads/upload-panel';

/**
 * How the app looks on this phone, who is signed in, the app's version (F5: and a newer one on the Play Store, which never blocks),
 * what waits to be sent, the photos and the alerts (F5), and signing this phone out, which first
 * names what is typed and not saved: it stays for this person's next sign-in here, 30 days at most.
 */
export function SettingsScreen() {
  const session = useSession();
  const state = useSessionState();
  const [pending, setPending] = useState(false);
  const engine = useMaybeSyncEngine();
  const [unsaved, setUnsaved] = useState<readonly string[]>([]);
  const person = state.status === 'ready' ? state.person : null;
  const newer = state.status === 'ready' ? state.newerVersion : undefined;
  return (
    <Screen title={t('settings.title')}>
      <LookPanel />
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
      {unsaved.length === 0 ? null : (
        <>
          <Notice>{t('settings.unsaved', { work: unsaved.join('; ') })}</Notice>
          <Button
            label={t('settings.stay')}
            onPress={() => {
              setUnsaved([]);
            }}
          />
        </>
      )}
      <Body muted>{t('settings.signOutConfirm')}</Body>
      <Button
        variant="secondary"
        label={pending ? t('settings.signingOut') : t('settings.signOut')}
        pending={pending}
        onPress={() => {
          setPending(true);
          void (async () => {
            // Work that cannot be read cannot be named, and never keeps the person signed in.
            const work = engine === undefined ? [] : await unsavedWork(engine).catch(() => []);
            // Named already, and nothing more typed since: the person has chosen.
            if (work.every((name) => unsaved.includes(name))) {
              await session.signOut();
              return;
            }
            setUnsaved(work);
            setPending(false);
          })();
        }}
      />
    </Screen>
  );
}
