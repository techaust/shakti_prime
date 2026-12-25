import * as Crypto from 'expo-crypto';
import type { Position, TakenPhoto } from '../capture/capture';
import type { SyncEngine } from '../sync/engine';
import type { PhotoPurpose } from '../sync/models';
import { whileKeeping } from '../sync/photo-folder';
import { SYNC_TABLES } from '../sync/schema';
import type { PhotoFiles } from './photo-files';
import { encodeGreyPng, rasterize, type Stroke } from './png';

/**
 * F3's work on the phone (docs/03-roadmap-appendix/phase4.md §8.4, PRD FLD-01): each task kept as
 * a command in the outbox, and each photo as a photo on the phone with its place and time, so the
 * whole day works with no signal. A command that names a photo waits until the photo is uploaded
 * (F4's pipeline) and is sent with the office's file id, inside a checklist's answers too. The
 * office decides; a refusal goes to Changes to check.
 */

const extension = (contentType: string) => (contentType === 'image/png' ? 'png' : 'jpg');

/**
 * Where a photo was taken: known (undefined: the phone cannot say), or asked for as it is taken.
 */
type PhotoPlace = Position | undefined | (() => Promise<Position | undefined>);

const placed = (position: Position | undefined) =>
  position === undefined
    ? {}
    : {
        lat: position.lat,
        lng: position.lng,
        accuracyM: Math.min(100_000, Math.max(0, position.accuracyM)),
      };

/**
 * A field photo kept on the phone with its time and its place; answers its local id. The photo is
 * kept at once, however long the phone looks for the place, and has it when it comes.
 */
export async function keepFieldPhoto(
  engine: SyncEngine,
  args: {
    purpose: Extract<PhotoPurpose, 'survey_photo' | 'qc_photo' | 'arrival_photo' | 'signature'>;
    entityId: number;
    photo: TakenPhoto;
    position: PhotoPlace;
    at: string;
    /** The file is already in the app's documents folder (a drawn signature). */
    kept?: boolean;
  },
): Promise<string> {
  const coming = typeof args.position === 'function' ? args.position() : undefined;
  const id = await engine.addPhoto({
    ...(args.kept === true ? { kept: true } : {}),
    purpose: args.purpose,
    entityId: args.entityId,
    uri: args.photo.uri,
    name: `${args.purpose.replace('_', '-')}-${args.at.slice(0, 10)}.${extension(args.photo.contentType)}`,
    contentType: args.photo.contentType,
    size: args.photo.size,
    sha256: args.photo.sha256,
    takenAt: args.at,
    ...(typeof args.position === 'function' ? { placeComing: true } : placed(args.position)),
  });
  void coming
    ?.then((position) => engine.placePhoto(id, placed(position)))
    // No place, or a full phone: the photo goes without one once its wait is over.
    .catch(() => undefined);
  return id;
}

/**
 * The survey's answers the person changed (`edited`), null where they emptied one, merged at the
 * office field by field (`projects.survey.save`). A first save starts the survey under the id the phone gives it.
 */
export function saveSurveyAnswers(
  engine: SyncEngine,
  args: {
    entityId: number;
    projectId: string;
    surveyId: string;
    answers: Record<string, unknown>;
    edited: readonly string[];
    /** When each was typed, on the phone's clock; one not named here: now. */
    editedAt?: Readonly<Record<string, number>>;
  },
): Promise<string> {
  return engine.enqueue({
    recordId: args.surveyId,
    collection: 'surveys',
    name: 'projects.survey.save',
    input: {
      entityId: args.entityId,
      projectId: args.projectId,
      surveyId: args.surveyId,
      answers: Object.fromEntries(args.edited.map((field) => [field, args.answers[field]])),
    },
    edited: args.edited,
    ...(args.editedAt === undefined ? {} : { editedAt: args.editedAt }),
  });
}

export function submitSurvey(
  engine: SyncEngine,
  args: { entityId: number; projectId: string; surveyId: string },
): Promise<string> {
  return engine.enqueue({
    recordId: args.surveyId,
    collection: 'surveys',
    name: 'projects.survey.submit',
    input: { entityId: args.entityId, projectId: args.projectId, surveyId: args.surveyId },
  });
}

/**
 * A survey photo just taken, kept on the phone, and its addition to the survey queued; answers the
 * survey photo's id and the photo's own on the phone.
 */
export async function addSurveyPhoto(
  engine: SyncEngine,
  args: {
    entityId: number;
    projectId: string;
    surveyId: string;
    photo: TakenPhoto;
    position: PhotoPlace;
    at: string;
    sitePhoto: boolean;
  },
): Promise<{ photoId: string; local: string }> {
  const local = await keepFieldPhoto(engine, { ...args, purpose: 'survey_photo' });
  const photoId = engine.newRecordId();
  await engine.enqueue({
    recordId: photoId,
    collection: 'survey_photos',
    name: 'projects.survey.photo.add',
    input: {
      entityId: args.entityId,
      projectId: args.projectId,
      surveyId: args.surveyId,
      photoId,
      fileId: local,
      ...(args.sitePhoto ? { requirementCode: 'site_photos' } : {}),
    },
    photos: [local],
    // The survey's submit waits until the photo has joined it (or the person has seen why not).
    parentId: args.surveyId,
  });
  return { photoId, local };
}

export function removeSurveyPhoto(
  engine: SyncEngine,
  args: { entityId: number; projectId: string; surveyId: string; photoId: string },
): Promise<string> {
  return engine.enqueue({
    recordId: args.photoId,
    collection: 'survey_photos',
    name: 'projects.survey.photo.remove',
    input: { ...args },
    parentId: args.surveyId,
  });
}

/** An answer of the checklist as the form keeps it: a photo item's local photo ids. */
export type ChecklistAnswer = boolean | number | string | string[];

/**
 * A step's checklist sent for sign-off (J6's `projects.qc.submit`), naming the local ids of the
 * photos taken for it; it waits until each is uploaded and is sent with the office's ids, inside
 * each photo item's list.
 */
export function submitChecklist(
  engine: SyncEngine,
  args: {
    entityId: number;
    projectId: string;
    milestoneId: string;
    milestoneKey: string;
    checklistId: string;
    answers: { key: string; value: ChecklistAnswer }[];
    /** Photos of an earlier check named again: the office has them, so nothing waits for them. */
    atOffice?: readonly string[];
  },
): Promise<string> {
  const photos = args.answers
    .flatMap((a) => (Array.isArray(a.value) ? a.value : []))
    .filter((id) => args.atOffice?.includes(id) !== true);
  return engine.enqueue({
    recordId: args.milestoneId,
    collection: 'qc_inspections',
    name: 'projects.qc.submit',
    input: {
      entityId: args.entityId,
      projectId: args.projectId,
      milestoneKey: args.milestoneKey,
      checklistId: args.checklistId,
      answers: args.answers,
    },
    photos,
  });
}

/** The material of a delivery arrived at the site, with the photo of it kept on the phone. */
export function recordArrival(
  engine: SyncEngine,
  args: {
    entityId: number;
    projectId: string;
    dispatchId: string;
    photoId: string;
  },
): Promise<string> {
  return engine.enqueue({
    recordId: args.dispatchId,
    collection: 'material_issues',
    name: 'inventory.dispatch.arrive',
    input: {
      entityId: args.entityId,
      projectId: args.projectId,
      dispatchId: args.dispatchId,
      arrivalPhotoFileId: args.photoId,
    },
    photos: [args.photoId],
  });
}

/** A visit the person was on, marked done (J5's `projects.slot.done`). */
export function markVisitDone(
  engine: SyncEngine,
  args: { entityId: number; slotId: string },
): Promise<string> {
  return engine.enqueue({
    recordId: args.slotId,
    collection: 'schedule_slots',
    name: 'projects.slot.done',
    input: { entityId: args.entityId, slotId: args.slotId, note: null },
  });
}

/** A step marked done (J1's `projects.milestone.complete`). */
export function markStepDone(
  engine: SyncEngine,
  args: { entityId: number; projectId: string; milestoneId: string; milestoneKey: string },
): Promise<string> {
  return engine.enqueue({
    recordId: args.milestoneId,
    collection: 'project_milestones',
    name: 'projects.milestone.complete',
    input: { entityId: args.entityId, projectId: args.projectId, milestoneKey: args.milestoneKey },
  });
}

const SIGN = 'projects.handover.sign';

/** The size of the signature's picture: wide enough to read, far under the 1 MB limit. */
export const SIGNATURE_SIZE = { width: 600, height: 240 } as const;

const hex = (buffer: ArrayBuffer) =>
  Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * The customer's signature: the strokes drawn on the pad, drawn into a greyscale PNG and written
 * into the app's documents folder, kept as a photo with its place and time, and recorded on the
 * project's handover step (`projects.handover.sign`), with the signer's name. One signature is one
 * command: one already kept under this id is done, however often it is accepted.
 */
export async function recordSignature(
  engine: SyncEngine,
  files: PhotoFiles,
  args: {
    entityId: number;
    projectId: string;
    /** The signature's id, made on the phone. */
    signatureId: string;
    handoverStepId: string;
    strokes: readonly Stroke[];
    pad: { width: number; height: number };
    signerName: string;
    /** Asked for at the press, the signature is kept at once and has its place when it comes. */
    position: PhotoPlace;
    at: string;
  },
): Promise<void> {
  const { signatureId } = args;
  const kept = await engine.unseenCommands();
  if (kept.some((c) => c.name === SIGN && c.input.signatureId === signatureId)) return;
  const png = encodeGreyPng(
    SIGNATURE_SIZE.width,
    SIGNATURE_SIZE.height,
    rasterize(args.strokes, SIGNATURE_SIZE, args.pad),
  );
  const local = await whileKeeping(files, async () => {
    // Each try has a file of its own: the photo of one cut short goes to the office by itself, and
    // the file it names goes with it.
    const uri = await files.write(png, `signature-${signatureId}-${engine.newRecordId()}.png`);
    const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, png);
    return keepFieldPhoto(engine, {
      purpose: 'signature',
      entityId: args.entityId,
      photo: { uri, contentType: 'image/png', size: png.byteLength, sha256: hex(digest) },
      position: args.position,
      at: args.at,
      kept: true,
    });
  });
  const signerName = args.signerName.trim();
  await engine.enqueue(
    {
      recordId: args.handoverStepId,
      collection: 'project_milestones',
      name: SIGN,
      input: {
        entityId: args.entityId,
        projectId: args.projectId,
        signatureId,
        fileId: local,
        signerName,
      },
      photos: [local],
    },
    // What the job shows of it until the office has it.
    () => [
      engine.database.get(SYNC_TABLES.signatures).prepareCreate((row) => {
        row._setRaw('owner', engine.owner);
        row._setRaw('project_id', args.projectId);
        row._setRaw('signer_name', signerName);
        row._setRaw('photo_id', local);
        row._setRaw('recorded_at', args.at);
      }),
    ],
  );
}
