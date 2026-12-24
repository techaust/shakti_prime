import { useState } from 'react';
import { Linking, View } from 'react-native';
import { useSession, useSessionState } from '../auth/session-context';
import { Button, Fact, Facts, Notice, Page, Question, Section } from '../components/ui';
import { appVersion, STORE_URL } from '../config';
import { t } from '../i18n';
import { unsavedWork } from '../jobs/unsaved-work';
import { useMaybeSyncEngine, useSyncStatus } from '../sync/sync-context';
import { useUploadStatus } from '../uploads/upload-context';
import { LookPanel } from './look-panel';
import { OfficePanel } from './office-panel';

/**
 * How the app looks on this phone, what of the person's work has reached the office, the app's
 * version (F5: and a newer one on the Play Store, which never blocks), and signing this phone out.
 * Signing out asks first, and names what is typed and not saved and what is not sent yet: both stay
 * for this person's next sign-in here, the first for 30 days at most.
 */
export function SettingsScreen({ onOpenKept }: { onOpenKept?: (() => void) | undefined }) {
  const session = useSession();
  const state = useSessionState();
  const engine = useMaybeSyncEngine();
  const changes = useSyncStatus(engine);
  const photos = useUploadStatus();
  /** What a sign-out leaves behind, while it is asked. */
  const [asked, setAsked] = useState<{ unsaved: readonly string[] } | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const person = state.status === 'ready' ? state.person : null;
  const newer = state.status === 'ready' ? state.newerVersion : undefined;

  const ask = () => {
    void (async () => {
      // Work that cannot be read cannot be named, and never keeps the person signed in.
      const unsaved = engine === undefined ? [] : await unsavedWork(engine).catch(() => []);
      setAsked({ unsaved });
    })();
  };
  const left = [
    asked === undefined || asked.unsaved.length === 0
      ? undefined
      : t('settings.unsavedShort', { work: asked.unsaved.join('; ') }),
    keptWords(changes.waiting, photos.waiting),
    t('settings.signOutConfirm'),
  ].filter((line) => line !== undefined);

  return (
    <Page title={t('settings.title')} sub={person?.name}>
      <LookPanel />
      <OfficePanel onOpenKept={onOpenKept} />
      <Section title={t('settings.phone')}>
        <Facts>
          {person === null || person.email === '' ? null : (
            <Fact label={t('settings.name')} long>
              {person.email}
            </Fact>
          )}
          <Fact label={t('settings.versionLabel')}>{appVersion()}</Fact>
        </Facts>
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
        <View className="flex-row">
          <Button variant="secondary" icon="signOut" label={t('settings.signOut')} onPress={ask} />
        </View>
      </Section>
      <Question
        open={asked !== undefined}
        title={t('settings.askSignOut')}
        detail={left.join(' ')}
        confirmLabel={t('settings.signOutYes')}
        keepLabel={t('settings.stay')}
        pending={pending}
        onConfirm={() => {
          setPending(true);
          void session.signOut().finally(() => {
            setPending(false);
          });
        }}
        onClose={() => {
          setAsked(undefined);
        }}
      />
    </Page>
  );
}

/** What is not sent yet and stays on the phone, or nothing when everything has gone. */
function keptWords(changes: number, photos: number): string | undefined {
  if (changes > 0 && photos > 0) return t('settings.keptBoth', { changes, photos });
  if (changes > 0) return t('settings.keptChanges', { count: changes });
  return photos > 0 ? t('settings.keptPhotos', { count: photos }) : undefined;
}
