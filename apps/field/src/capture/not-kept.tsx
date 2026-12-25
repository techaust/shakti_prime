import { useEffect, useState } from 'react';
import { Button, Notice } from '../components/ui';
import { t } from '../i18n';
import type { SyncEngine } from '../sync/engine';
import { useSyncStatus } from '../sync/sync-context';
import { formWasLost, lostFormRead } from './draft-people';
import type { Draft } from './drafts';

/** Says that what is typed is not on the phone yet, for as long as the last write is refused. */
export function NotKept({ draft }: { draft: Pick<Draft<object>, 'unkept'> }) {
  return draft.unkept ? <Notice>{t('drafts.notKept')}</Notice> : null;
}

/**
 * Tells a person who comes back after 30 days signed out that a form they had not saved is gone,
 * until they have read it. Looked at again after each sync.
 */
export function FormLost({ engine }: { engine: SyncEngine }) {
  const { database, owner } = engine;
  const { lastSyncedAt } = useSyncStatus(engine);
  const [lost, setLost] = useState(false);
  useEffect(() => {
    let live = true;
    void formWasLost(database, owner).then((was) => {
      if (live) setLost(was);
    });
    return () => {
      live = false;
    };
  }, [database, owner, lastSyncedAt]);
  if (!lost) return null;
  return (
    <>
      <Notice>{t('drafts.lost')}</Notice>
      <Button
        variant="secondary"
        label={t('drafts.lostRead')}
        onPress={() => {
          setLost(false);
          void lostFormRead(database, owner);
        }}
      />
    </>
  );
}
