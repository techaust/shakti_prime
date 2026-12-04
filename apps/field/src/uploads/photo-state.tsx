import { Q } from '@nozbe/watermelondb';
import { useEffect, useState } from 'react';
import { Body } from '../components/ui';
import { t } from '../i18n';
import type { PhotoModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { useMaybeSyncEngine } from '../sync/sync-context';
import { useUploadStatus } from './upload-context';

/** Where one photo stands: still on the phone, on its way, or with the office. */
export type PhotoStage =
  { kind: 'waiting' } | { kind: 'sending'; percent: number } | { kind: 'sent' };

/**
 * F5: one line beside a photo saying where it stands, in words (docs/runs/phase4/
 * f5-uploads-push.md point 5): waiting to send, sending with how much is sent, or sent. `photoId`
 * is the photo's local id while it waits, or the office's file id once a record came back with it;
 * a photo the phone no longer keeps is with the office.
 */
export function PhotoState({ photoId }: { photoId: string }) {
  const engine = useMaybeSyncEngine();
  const status = useUploadStatus();
  const [fileId, setFileId] = useState<string | null | undefined>(undefined);
  // The row is read again only when this photo's own sending starts or ends or it lands, not at
  // each byte of any photo's progress.
  const sendingHere = status.sending?.photoId === photoId;
  const landedHere = status.landed.has(photoId);
  useEffect(() => {
    if (engine === undefined) return;
    let live = true;
    void engine.database
      .get<PhotoModel>(SYNC_TABLES.photos)
      .query(Q.where('id', photoId))
      .fetch()
      .then((rows) => {
        // No row: the id is the office's own, so the photo is there.
        if (live) setFileId(rows[0] === undefined ? photoId : rows[0].fileId);
      });
    return () => {
      live = false;
    };
  }, [engine, photoId, sendingHere, landedHere]);
  const stage: PhotoStage =
    fileId !== null && fileId !== undefined
      ? { kind: 'sent' }
      : status.sending?.photoId === photoId
        ? {
            kind: 'sending',
            percent:
              status.sending.total > 0
                ? Math.min(100, Math.floor((status.sending.sent / status.sending.total) * 100))
                : 0,
          }
        : { kind: 'waiting' };
  if (fileId === undefined && engine !== undefined) return null;
  return (
    <Body muted>
      {stage.kind === 'sent'
        ? t('uploads.sent')
        : stage.kind === 'sending'
          ? t('uploads.sending', { percent: stage.percent })
          : t('uploads.waiting')}
    </Body>
  );
}
