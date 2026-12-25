import { Q, type Database } from '@nozbe/watermelondb';
import { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { Body, Button, Door, Logo } from '../components/ui';
import { PHOTO_MISSING } from '../auth/api';
import { appVersion, STORE_URL } from '../config';
import { t } from '../i18n';
import { SYNC_TABLES } from '../sync/schema';

/**
 * F5: the changes and photos kept on this phone, whoever's they are, that are sent after the
 * update: a change waiting to go (not one in To check) and a photo the office lacks (not one gone
 * from the phone).
 */
export async function keptOnPhone(
  database: Database,
): Promise<{ changes: number; photos: number }> {
  const [changes, photos] = await Promise.all([
    database.get(SYNC_TABLES.outbox).query(Q.where('status', 'pending')).fetchCount(),
    database
      .get(SYNC_TABLES.photos)
      .query(Q.where('file_id', null), Q.where('last_reason', Q.notEq(PHOTO_MISSING)))
      .fetchCount(),
  ]);
  return { changes, photos };
}

/**
 * The update gate (FLD-03): below the oldest version the server serves, the app does no work and
 * sends the engineer to the Play Store. F5: it says what is kept on the phone and that it is sent
 * after the update (a Play Store update keeps the app's data).
 */
export function UpdateScreen({
  minimum,
  database,
}: {
  minimum?: string | undefined;
  database?: Database | undefined;
}) {
  const [kept, setKept] = useState<{ changes: number; photos: number } | undefined>(undefined);
  useEffect(() => {
    if (database === undefined) return;
    let live = true;
    void keptOnPhone(database).then((counts) => {
      if (live) setKept(counts);
    });
    return () => {
      live = false;
    };
  }, [database]);
  return (
    <Door mark={<Logo />} title={t('update.title')} intro={t('update.body')}>
      {minimum === undefined ? null : (
        <Body muted>{t('update.yours', { version: appVersion(), minimum })}</Body>
      )}
      {kept === undefined || kept.changes + kept.photos === 0 ? null : (
        <Body>{t('update.kept', { changes: kept.changes, photos: kept.photos })}</Body>
      )}
      <Button label={t('update.open')} onPress={() => void Linking.openURL(STORE_URL)} />
    </Door>
  );
}
