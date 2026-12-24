import type { SyncEngine } from '../sync/engine';
import { extension, type Position, type TakenPhoto } from './capture';
import type { CheckInDraft } from './draft-kinds';
import { changeDraft, keptDrafts } from './drafts';

/**
 * A check-in or check-out, kept on the phone from the shutter on: the photo, then the check-in as a
 * draft while the phone finds the place, then the command, which takes the draft away. An app
 * closed or locked meanwhile loses nothing: the check-in goes when the person next opens it, with
 * the time of the photo and no place, since a place found later is not where they were.
 */

const formOf = (id: string) => ({ kind: `check-in:${id}`, projectId: null });

/** The check-ins this run of the app is still finding the place of. */
const beingPlaced = new Set<string>();

type Engine = Pick<SyncEngine, 'database' | 'owner' | 'now' | 'enqueue'>;

/** Keeps the check-in's command, which waits for its photo, and takes its draft away. */
async function send(
  engine: Engine,
  { id, type, entityId, at, photoId, visit }: CheckInDraft,
  position: Position | undefined,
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
      ...(position === undefined
        ? {}
        : {
            geo: {
              lat: position.lat,
              lng: position.lng,
              accuracyM: Math.min(10_000, Math.max(0, position.accuracyM)),
            },
          }),
      selfieFileId: photoId,
      ...(visit === undefined ? {} : { projectId: visit.projectId, siteId: visit.siteId }),
    },
    photos: [photoId],
  });
  changeDraft(engine, formOf(id), () => undefined);
}

/**
 * A check-in made now, at the place the phone is finding. A site check-in names the visit's project
 * and site. With location off there is no place: the check-in goes without one and the office
 * marks it for review.
 */
export async function recordCheckIn(
  engine: SyncEngine,
  args: Omit<CheckInDraft, 'id' | 'photoId'> & {
    photo: TakenPhoto;
    position: Position | undefined | Promise<Position | undefined>;
  },
): Promise<string> {
  const { photo, position, ...made } = args;
  const id = engine.newRecordId();
  beingPlaced.add(id);
  try {
    const photoId = await engine.addPhoto({
      purpose: 'attendance_selfie',
      entityId: made.entityId,
      uri: photo.uri,
      name: `check-in-${made.at.slice(0, 10)}.${extension(photo.contentType)}`,
      contentType: photo.contentType,
      size: photo.size,
      sha256: photo.sha256,
      takenAt: made.at,
    });
    const draft: CheckInDraft = { ...made, id, photoId };
    changeDraft(engine, formOf(id), () => draft);
    // A place that cannot be read is no place: the check-in still goes.
    const place = await Promise.resolve(position).catch(() => undefined);
    try {
      await send(engine, draft, place);
    } catch (error) {
      // The screen still holds the selfie, for another press: this one is not sent beside it later.
      changeDraft(engine, formOf(id), () => undefined);
      throw error;
    }
    return id;
  } finally {
    beingPlaced.delete(id);
  }
}

/** Sends the check-ins the app was closed on while it found their place; answers how many. */
export async function sendLeftCheckIns(engine: Engine): Promise<number> {
  let sent = 0;
  for (const { kind, value } of await keptDrafts(engine)) {
    const draft = value as CheckInDraft;
    if (!kind.startsWith('check-in:') || beingPlaced.has(draft.id)) continue;
    beingPlaced.add(draft.id);
    try {
      await send(engine, draft, undefined);
      sent += 1;
    } finally {
      beingPlaced.delete(draft.id);
    }
  }
  return sent;
}
