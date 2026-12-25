import type { SyncEngine } from '../sync/engine';
import { extension, type Position, type TakenPhoto } from './capture';
import type { CheckInDraft } from './draft-kinds';
import { changeDraft, keptDrafts } from './drafts';

/**
 * A check-in or check-out, kept on the phone from the shutter on: the photo, then the check-in as a
 * draft while the phone finds the place, then the command, which takes the draft away. An app
 * closed or locked meanwhile, or a phone too full to keep the command, loses nothing: the check-in
 * goes when the person next comes to the app, with the time of the photo and the place found then,
 * or none, since a place found later is not where they were.
 */

const formOf = (id: string) => ({ kind: `check-in:${id}`, projectId: null });

/** The check-ins this run of the app is still finding the place of. */
const beingPlaced = new Set<string>();

type Engine = Pick<SyncEngine, 'database' | 'owner' | 'now' | 'enqueue'>;

const geoOf = ({ lat, lng, accuracyM }: Position) => ({
  lat,
  lng,
  accuracyM: Math.min(10_000, Math.max(0, accuracyM)),
});

/** Keeps the check-in's command, which waits for its photo, and takes its draft away. */
async function send(
  engine: Engine,
  { id, type, entityId, at, deviceAt, photoId, visit, position }: CheckInDraft,
): Promise<void> {
  await engine.enqueue({
    recordId: id,
    collection: 'attendance_sites',
    name: 'hr.attendance.check_in',
    input: {
      id,
      entityId,
      type,
      at,
      ...(deviceAt === undefined ? {} : { deviceAt }),
      ...(position === undefined ? {} : { geo: geoOf(position) }),
      selfieFileId: photoId,
      ...(visit === undefined ? {} : { projectId: visit.projectId }),
      ...(visit === undefined || visit.siteId === null ? {} : { siteId: visit.siteId }),
    },
    photos: [photoId],
  });
  changeDraft(engine, formOf(id), () => undefined);
}

/**
 * A check-in made now, at the place the phone is finding, `at` the time on the phone's clock: it is
 * recorded at the office's time, as every edit is, with the phone's beside it. A site check-in names
 * the visit's project, and its site when the office has one. With location off there is no place: the check-in goes without one
 * and the office marks it for review. It ends with an error only when nothing of it was kept.
 */
export async function recordCheckIn(
  engine: SyncEngine,
  args: Omit<CheckInDraft, 'id' | 'photoId' | 'deviceAt' | 'position'> & {
    photo: TakenPhoto;
    position: Position | undefined | Promise<Position | undefined>;
  },
): Promise<string> {
  const { photo, position, at: deviceAt, ...made } = args;
  const id = engine.newRecordId();
  beingPlaced.add(id);
  try {
    const at = new Date(await engine.officeTime(Date.parse(deviceAt))).toISOString();
    const photoId = await engine.addPhoto({
      purpose: 'attendance_selfie',
      entityId: made.entityId,
      uri: photo.uri,
      name: `check-in-${at.slice(0, 10)}.${extension(photo.contentType)}`,
      contentType: photo.contentType,
      size: photo.size,
      sha256: photo.sha256,
      takenAt: deviceAt,
    });
    const draft: CheckInDraft = { ...made, id, at, deviceAt, photoId };
    changeDraft(engine, formOf(id), () => draft);
    // A place that cannot be read is no place: the check-in still goes.
    const place = await Promise.resolve(position).catch(() => undefined);
    const placed = place === undefined ? draft : { ...draft, position: place };
    changeDraft(engine, formOf(id), () => placed);
    // One the phone cannot keep as a command (it is full, or the app must be updated) stays the
    // draft it is, which the page shows, and goes when it can (`sendLeftCheckIns`).
    await send(engine, placed).catch(() => undefined);
    return id;
  } finally {
    beingPlaced.delete(id);
  }
}

/** Sends the check-ins that are drafts still, each as it was left; answers how many. */
export async function sendLeftCheckIns(engine: Engine): Promise<number> {
  let sent = 0;
  for (const { kind, value } of await keptDrafts(engine)) {
    const draft = value as CheckInDraft;
    if (!kind.startsWith('check-in:') || beingPlaced.has(draft.id)) continue;
    beingPlaced.add(draft.id);
    try {
      await send(engine, draft);
      sent += 1;
    } finally {
      beingPlaced.delete(draft.id);
    }
  }
  return sent;
}
