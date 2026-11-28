import { useState } from 'react';
import { Text, View } from 'react-native';
import { useSession } from '../auth/session-context';
import { Body, Button, Notice } from '../components/ui';
import { t } from '../i18n';
import type { SyncEngine } from './engine';
import { useMaybeSyncEngine, useSyncStatus } from './sync-context';

const when = (ms: number) =>
  new Date(ms).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  });

/** What the phone has sent and what waits, with Send now (Settings); nothing before sign-in. */
export function SyncStatusPanel() {
  const engine = useMaybeSyncEngine();
  return engine === undefined ? null : <Panel engine={engine} />;
}

function Panel({ engine }: { engine: SyncEngine }) {
  const session = useSession();
  const status = useSyncStatus(engine);
  const [sending, setSending] = useState(false);
  const busy = sending || status.running;
  return (
    <View className="gap-2 rounded-lg border border-border bg-surface p-4">
      <Text accessibilityRole="header" className="text-body-phone font-semibold text-text">
        {t('sync.heading')}
      </Text>
      {status.offline ? <Notice tone="info">{t('sync.offline')}</Notice> : null}
      <Body muted>
        {status.lastSyncedAt === null
          ? t('sync.neverSent')
          : t('sync.lastSent', { time: when(status.lastSyncedAt) })}
      </Body>
      <Body>
        {status.waiting === 0 ? t('sync.allSent') : t('sync.waiting', { count: status.waiting })}
      </Body>
      {status.toCheck === 0 ? null : <Body>{t('sync.toCheck', { count: status.toCheck })}</Body>}
      {status.othersWaiting === 0 ? null : (
        <Body muted>{t('sync.othersWaiting', { count: status.othersWaiting })}</Body>
      )}
      <Button
        variant="secondary"
        label={busy ? t('sync.sending') : t('sync.retry')}
        pending={busy}
        onPress={() => {
          setSending(true);
          void engine
            .syncOnce()
            .then((outcome) => {
              if (outcome.kind === 'refused') void session.refused(outcome.reason);
            })
            .finally(() => {
              setSending(false);
            });
        }}
      />
    </View>
  );
}
