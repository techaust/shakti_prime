import { Q, type Database, type Model } from '@nozbe/watermelondb';
import { PHOTO_MISSING } from '../auth/api';
import { idsStillNamed } from '../capture/drafts';
import type { PhotoFiles } from '../jobs/photo-files';
import type { PhotoModel } from './models';
import { SYNC_TABLES } from './schema';

/*
 * What of the photos taken stays on the phone, and until when. Each has a file in the app's own
 * folder and a row in the store, written one after the other, so an app closed between the two, or
 * between the office's yes and the file's removal, leaves a file no row speaks for: a face, a
 * signature, a bill. Looked through as the app starts and once a day.
 */

export const TIDY_EVERY_MS = 24 * 60 * 60_000;

/** How many files each folder is being given whose row is not kept yet. */
const beingKept = new WeakMap<PhotoFiles, number>();

/** Work that writes a file into the folder and then its row: the folder is not tidied meanwhile. */
export async function whileKeeping<T>(
  files: PhotoFiles | undefined,
  work: () => Promise<T>,
): Promise<T> {
  if (files === undefined) return work();
  beingKept.set(files, (beingKept.get(files) ?? 0) + 1);
  try {
    return await work();
  } finally {
    beingKept.set(files, (beingKept.get(files) ?? 1) - 1);
  }
}

/** A photo that begins again with a new file at the office, and nothing sent of it yet. */
export const sendAnew = (randomUUID: () => string): Record<string, string | boolean | null> => ({
  upload_key: randomUUID(),
  complete_key: randomUUID(),
  upload_file_id: null,
  expires_at: null,
  began_at: null,
  sent: false,
});

const nameOf = (uri: string) => uri.slice(uri.lastIndexOf('/') + 1);

/**
 * A receipt's own copy stays after the office has the photo, until the claim that names it is there
 * too: the office clears a photo that no record names after 60 days, and a claim can be filled for
 * longer. Any other photo's record is made as it is taken, or soon after.
 */
const staysUntilNamed = (photo: PhotoModel) => photo.purpose === 'expense_receipt';

/** Whether the phone's copy of a photo has done its work, once the office has the photo. */
export const doneWithCopy = (photo: PhotoModel): boolean => !staysUntilNamed(photo);

/**
 * How long ago a receipt began its way to the office for a refusal of it to be the office's own
 * clearing: half its 60 days, for a phone whose clock is off. One its checks refuse is refused
 * within the hour, and would be again.
 */
const MAY_BE_CLEARED_MS = 30 * 24 * 60 * 60_000;

/** The office's refusals of a claim whose receipt it does not have. */
const NOT_KEPT: ReadonlySet<string> = new Set(['expense_receipt_missing', 'file_unused']);

/**
 * The receipts of a claim refused for want of one, that the office had long enough to clear and
 * whose own copy is still here: they go again, and the claim after them, with nothing asked of the
 * person. Each once: sent again it is new, and refused then it is theirs to put right.
 */
export async function receiptsToSendAgain(
  database: Database,
  files: PhotoFiles | undefined,
  refused: { reason: string | undefined; photos: readonly string[]; now: number },
): Promise<PhotoModel[]> {
  if (files === undefined || !NOT_KEPT.has(refused.reason ?? '')) return [];
  const here = new Set(files.list().map(nameOf));
  const photos = await database
    .get<PhotoModel>(SYNC_TABLES.photos)
    .query(Q.where('id', Q.oneOf([...refused.photos])))
    .fetch();
  return photos.filter(
    (photo) =>
      staysUntilNamed(photo) &&
      photo.fileId !== null &&
      here.has(nameOf(photo.uri)) &&
      (photo.beganAt === null || refused.now - photo.beganAt >= MAY_BE_CLEARED_MS),
  );
}

/**
 * Takes away the files of the folder that no photo waits to send, but the receipts of a claim not
 * at the office yet, and the rows of photos the person took off that nothing names any more, with
 * their time and place. Answers whether it could: not while a photo is being kept.
 */
export async function tidyPhotos(database: Database, files: PhotoFiles): Promise<boolean> {
  if ((beingKept.get(files) ?? 0) > 0) return false;
  // Listed first: a photo kept from here on is not in the list, and one kept before has its row.
  const inFolder = files.list();
  const named = await idsStillNamed(database);
  const photos = await database.get<PhotoModel>(SYNC_TABLES.photos).query().fetch();
  const wanted = photos.filter((photo) =>
    photo.fileId === null
      ? photo.lastReason !== PHOTO_MISSING
      : staysUntilNamed(photo) && named.has(photo.id),
  );
  const stay = new Set(wanted.map((photo) => nameOf(photo.uri)));
  for (const uri of inFolder) if (!stay.has(nameOf(uri))) files.drop(uri);
  await database.write(async () => {
    await database.batch(...(await takenOff(database, named)));
  });
  return true;
}

/** The rows of photos taken off the phone that no work here names, to go. */
export async function takenOff(database: Database, named: ReadonlySet<string>): Promise<Model[]> {
  const rows = await database
    .get<PhotoModel>(SYNC_TABLES.photos)
    .query(Q.where('last_reason', PHOTO_MISSING))
    .fetch();
  return rows.filter((row) => !named.has(row.id)).map((row) => row.prepareDestroyPermanently());
}
