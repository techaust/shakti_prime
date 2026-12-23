import { Q } from '@nozbe/watermelondb';
import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { PHOTO_MISSING } from '../auth/api';
import { Body, Icon } from '../components/ui';
import { t } from '../i18n';
import type { PhotoModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { useMaybeSyncEngine } from '../sync/sync-context';
import { useUploadStatus } from './upload-context';

/** Where one photo stands: still on the phone, on its way, or with the office. */
export type PhotoStage =
  { kind: 'waiting' } | { kind: 'sending'; percent: number } | { kind: 'sent' };

/** What the phone's own store holds of a photo. */
interface Held {
  fileId: string | null;
  /** The picture's file, while the phone still has it: it goes once the office has the photo. */
  uri: string | undefined;
  takenAt: string | undefined;
}

/** A photo as the phone has it now. */
export interface PhotoNow {
  stage: PhotoStage;
  uri: string | undefined;
  takenAt: string | undefined;
}

/** A photo's row, and where the photo stands; undefined until the row has been read. */
export function usePhoto(photoId: string): PhotoNow | undefined {
  const engine = useMaybeSyncEngine();
  const status = useUploadStatus();
  const [held, setHeld] = useState<Held | undefined>(undefined);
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
      .then(([row]) => {
        if (!live) return;
        setHeld(
          row === undefined
            ? // No row: the id is the office's own, so the photo is there.
              { fileId: photoId, uri: undefined, takenAt: undefined }
            : {
                fileId: row.fileId,
                uri:
                  row.fileId === null && row.lastReason !== PHOTO_MISSING ? row.uri : undefined,
                takenAt: row.takenAt,
              },
        );
      });
    return () => {
      live = false;
    };
  }, [engine, photoId, sendingHere, landedHere]);
  if (held === undefined && engine !== undefined) return undefined;
  const stage: PhotoStage =
    held !== undefined && held.fileId !== null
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
  return { stage, uri: held?.uri, takenAt: held?.takenAt };
}

/** Where a photo stands, in words. */
export const stageWords = (stage: PhotoStage): string =>
  stage.kind === 'sent'
    ? t('uploads.sent')
    : stage.kind === 'sending'
      ? t('uploads.sending', { percent: stage.percent })
      : t('uploads.waiting');

/**
 * F5: one line beside a photo saying where it stands, in words (docs/runs/phase4/
 * f5-uploads-push.md point 5): waiting to send, sending with how much is sent, or sent. `photoId`
 * is the photo's local id while it waits, or the office's file id once a record came back with it;
 * a photo the phone no longer keeps is with the office.
 */
export function PhotoState({ photoId }: { photoId: string }) {
  const photo = usePhoto(photoId);
  return photo === undefined ? null : <Body muted>{stageWords(photo.stage)}</Body>;
}

/** The picture alone, filling its box. */
export function KeptPicture({ photoId, label }: { photoId: string; label: string }) {
  return <Picture photo={usePhoto(photoId)} label={label} fit="contain" />;
}

/**
 * The picture itself while the phone still has it; once the office has it the phone's copy is gone,
 * and a camera stands in its place.
 */
export function Picture({
  photo,
  label,
  fit,
}: {
  photo: PhotoNow | undefined;
  /** What the picture is of, for a screen reader. */
  label: string;
  fit: 'contain' | 'cover';
}) {
  if (photo?.uri === undefined) {
    return (
      <View className="h-full w-full items-center justify-center bg-surface-2">
        {photo === undefined ? null : <Icon name="photo" color="text-muted" size={24} />}
      </View>
    );
  }
  return (
    <Image
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      source={{ uri: photo.uri }}
      resizeMode={fit}
      style={{ width: '100%', height: '100%' }}
    />
  );
}
