import { useState } from 'react';
import { useSession } from '../auth/session-context';
import { Body, Button, Fact, Facts, Notice, Section } from '../components/ui';
import { whenOf } from '../dates';
import { t } from '../i18n';
import { useAlerts } from '../push/alerts-context';
import { useMaybeSyncEngine, useSyncStatus } from '../sync/sync-context';
import { useMaybeUploads, useUploadStatus } from '../uploads/upload-context';

/** How long ago, in plain words: minutes under two hours, then hours under two days, then days. */
export function ageOf(
  fromIso: string,
  now: number,
): { key: 'minutes' | 'hours' | 'days'; count: number } {
  const minutes = Math.max(0, Math.floor((now - Date.parse(fromIso)) / 60_000));
  if (minutes < 120) return { key: 'minutes', count: minutes };
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return { key: 'hours', count: hours };
  return { key: 'days', count: Math.floor(hours / 24) };
}

const ALERTS = {
  on: 'settings.alertsOn',
  off: 'settings.alertsOff',
  unavailable: 'settings.alertsNotSetUp',
} as const;

/**
 * What of this phone's work has reached the office, as four facts: the changes, the photos, when
 * something was last sent, and whether this phone gets alerts. One Send now sends the changes and
 * the photos both, at once.
 */
export function OfficePanel({ now = () => new Date() }: { now?: () => Date }) {
  const engine = useMaybeSyncEngine();
  const uploads = useMaybeUploads();
  const session = useSession();
  const changes = useSyncStatus(engine);
  const photos = useUploadStatus();
  const alerts = useAlerts();
  const [asked, setAsked] = useState(false);
  const sending = asked || changes.running || photos.sending !== null;
  const age =
    photos.oldestTakenAt === null ? undefined : ageOf(photos.oldestTakenAt, now().getTime());
  const waiting = (count: number) =>
    count === 0 ? t('settings.allSent') : t('settings.waiting', { count });
  const send = () => {
    if (engine === undefined) return;
    setAsked(true);
    uploads?.kick(true);
    void engine
      .syncOnce()
      .then((outcome) => {
        if (outcome.kind === 'refused') void session.refused(outcome.reason);
      })
      .finally(() => {
        setAsked(false);
      });
  };
  return (
    <Section title={t('settings.office')}>
      {changes.offline ? <Notice tone="info">{t('sync.offline')}</Notice> : null}
      <Facts>
        <Fact label={t('settings.changes')}>{waiting(changes.waiting)}</Fact>
        <Fact label={t('settings.photos')}>{waiting(photos.waiting)}</Fact>
        <Fact label={t('settings.lastSent')}>
          {changes.lastSyncedAt === null
            ? t('settings.neverSent')
            : whenOf(changes.lastSyncedAt, now())}
        </Fact>
        {alerts.state.kind === 'unknown' ? null : (
          <Fact label={t('settings.alerts')}>{t(ALERTS[alerts.state.kind])}</Fact>
        )}
      </Facts>
      {age === undefined ? null : (
        <Body muted>{t(`uploads.oldest.${age.key}`, { count: age.count })}</Body>
      )}
      {changes.toCheck === 0 ? null : (
        <Body muted>{t('sync.toCheck', { count: changes.toCheck })}</Body>
      )}
      {changes.othersWaiting === 0 ? null : (
        <Body muted>{t('sync.othersWaiting', { count: changes.othersWaiting })}</Body>
      )}
      {engine === undefined ? null : (
        <Button
          variant="secondary"
          label={t(sending ? 'sync.sending' : 'sync.retry')}
          pending={sending}
          onPress={send}
        />
      )}
      {alerts.state.kind === 'off' ? (
        <>
          <Body muted>{t('alerts.why')}</Body>
          <Button variant="secondary" label={t('alerts.turnOn')} onPress={alerts.turnOn} />
        </>
      ) : alerts.state.kind === 'unavailable' ? (
        <Body muted>{t('alerts.notSetUp')}</Body>
      ) : null}
    </Section>
  );
}
