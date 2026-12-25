import { Q, type Database, type Model } from '@nozbe/watermelondb';
import {
  FIELD_STATUS_MAX_AGE_MINUTES,
  FIELD_STATUS_MAX_WAITING,
  isSyncRetryLater,
  SYNC_RECORD_SCHEMAS,
  type FieldStatus,
  type FileCompleteResponse,
  type SyncChange,
  type SyncCommand,
  type SyncCommandResult,
  type SyncPullResponse,
  type SyncPushResponse,
} from '@shakti/contracts';
import * as Crypto from 'expo-crypto';
import { PHOTO_MISSING, type ApiResult } from '../auth/api';
import { idsIn, noteIfDrafts } from '../capture/draft-people';
import { dropOldDrafts, idsStillNamed, settleDrafts, sweepDrafts } from '../capture/drafts';
import type { PhotoFiles } from '../jobs/photo-files';
import { forgetSignerNames, notSigned, noteTaken } from '../jobs/signed';
import { readRefusedAgain } from './database';
import type { OutboxModel, PhotoModel, PhotoPurpose } from './models';
import { AWAITING_PLACE, LAST_SYNC_KEY, OWNER_KEY, PLACE_WAIT_MS, SYNC_TABLES } from './schema';
import {
  receiptsToSendAgain,
  sendAnew,
  takenOff,
  TIDY_EVERY_MS,
  tidyPhotos,
  whileKeeping,
} from './photo-folder';
import { separateSurveyIds } from './survey-ids';
import { uuidv7 } from './uuid';

/**
 * The field app's side of the sync protocol (docs/03-roadmap-appendix/phase4.md §7.4, ADR 0012):
 * a pull of the changes since the stored cursor into the store, then a push of the outbox, the
 * commands made offline, in the order they were made.
 *
 * - A page's changes are written in one batch with the cursor that follows them, so an interrupted
 *   pull goes on from the last page it kept. A full pull (no cursor, or the server's
 *   `cursor_expired`) keeps its cursor only at its end and then removes every record it did not
 *   send: what the person no longer holds leaves the phone.
 * - A command is sent with the key it was given when it was made, however often it is sent, so an
 *   answer lost on a weak signal is answered again from the server's record of it and nothing
 *   happens twice. Once the server applied it (or had already) it is `sent`, and it leaves the outbox
 *   with the pull that brings what came of it, so the person's own work is always on the page.
 * - A change of a claim says what it began from, so the office never puts it over another made in the
 *   moment before it was sent: the two come back side by side, as after a pull.
 * - A conflict or a refusal stays in the outbox for the person, with the server's record, until
 *   they choose on the Conflicts screen. A later command for the same record waits behind it,
 *   and so do the later commands of the record it belongs to (F3: a survey behind its photos).
 *   A refusal for now (`isSyncRetryLater`) ends the round, so nothing made after it goes first.
 *   Nothing is discarded unseen.
 * - Each command is the person's who made it. A sign-out empties the records pulled for them
 *   (`forgetRecords`), and so does another person's sign-in on a shared phone, never their
 *   commands: those wait, unsent, until they sign in again.
 * - A command is dated on the office's clock as the phone last measured it (each answer's
 *   `serverTime`), so a phone whose own clock runs ahead never dates an edit after the office's.
 */

/**
 * F3: the phone's own rows a command carries until the office has it (the customer's signature,
 * with its signer's name), by the column naming the command's photo; they leave the phone with
 * the command, applied or discarded by the person.
 */
const KEPT_UNTIL_SENT: Readonly<Record<string, { table: string; photoColumn: string }>> = {
  'projects.handover.sign': { table: SYNC_TABLES.signatures, photoColumn: 'photo_id' },
};

/** Each collection's table, and the columns the screens look its records up by. */
const COLLECTION_TABLES = {
  projects: {
    table: SYNC_TABLES.projects,
    columns: (r: Record<string, unknown>) => ({ state: String(r.state) }),
  },
  project_milestones: {
    table: SYNC_TABLES.projectMilestones,
    columns: (r: Record<string, unknown>) => ({ project_id: String(r.projectId) }),
  },
  customer_sites: { table: SYNC_TABLES.customerSites, columns: () => ({}) },
  reference: {
    table: SYNC_TABLES.reference,
    columns: (r: Record<string, unknown>) => ({ kind: String(r.kind) }),
  },
  // F4 attendance and expense capture.
  attendance_sites: { table: SYNC_TABLES.attendanceSites, columns: () => ({}) },
  attendance_events: {
    table: SYNC_TABLES.attendanceEvents,
    columns: (r: Record<string, unknown>) => ({ occurred_at: String(r.occurredAt) }),
  },
  expense_claims: {
    table: SYNC_TABLES.expenseClaims,
    columns: (r: Record<string, unknown>) => ({ state: String(r.state) }),
  },
  // F3 field jobs in the app.
  schedule_slots: {
    table: SYNC_TABLES.scheduleSlots,
    columns: (r: Record<string, unknown>) => ({
      project_id: String(r.projectId),
      starts_at: String(r.startsAt),
    }),
  },
  checklists: { table: SYNC_TABLES.checklists, columns: () => ({}) },
  qc_inspections: {
    table: SYNC_TABLES.qcInspections,
    columns: (r: Record<string, unknown>) => ({ project_id: String(r.projectId) }),
  },
  surveys: {
    table: SYNC_TABLES.surveys,
    columns: (r: Record<string, unknown>) => ({ project_id: String(r.projectId) }),
  },
  survey_photos: {
    table: SYNC_TABLES.surveyPhotos,
    columns: (r: Record<string, unknown>) => ({ survey_id: String(r.surveyId) }),
  },
  material_issues: {
    table: SYNC_TABLES.materialIssues,
    columns: (r: Record<string, unknown>) => ({ project_id: String(r.projectId) }),
  },
} as const satisfies Record<
  keyof typeof SYNC_RECORD_SCHEMAS,
  { table: string; columns: (r: Record<string, unknown>) => Record<string, string> }
>;
type KeptCollection = keyof typeof COLLECTION_TABLES;
const isKept = (collection: string): collection is KeptCollection =>
  collection in COLLECTION_TABLES;

/** Why a whole pull or push failed, as the loop reads it. */
function failed(answer: { reason: string; retryAfterMs?: number }): SyncOutcome {
  if (answer.reason === 'offline') return { kind: 'offline' };
  return {
    kind: 'refused',
    reason: answer.reason,
    ...(answer.retryAfterMs === undefined ? {} : { retryAfterMs: answer.retryAfterMs }),
  };
}

/** The most commands in one push: the contract's batch. */
export const PUSH_BATCH = 100;
/** The changes asked for in one page of a pull. */
export const PULL_PAGE = 500;

const CURSOR_KEY = 'sync.cursor';
const SEQ_KEY = 'sync.outboxSeq';
/** The office's clock less the phone's, in milliseconds, as the last answer showed it. */
const CLOCK_OFFSET_KEY = 'sync.clockOffset';

/** F3: when and where a field photo was taken, as `/files/presign` takes it. */
export interface PhotoCapture {
  at: string;
  lat: number | null;
  lng: number | null;
  accuracyM: number | null;
}

/** A photo as the upload routes take it (F4): its local id is the upload's own key. */
export interface PhotoUpload {
  localId: string;
  purpose: PhotoPurpose;
  entityId: number;
  uri: string;
  name: string;
  contentType: string;
  size: number;
  sha256: string;
  /** F3: a field photo's place and time; none for F4's selfie and receipt. */
  capture?: PhotoCapture;
}

/** F4: where `/files/presign` said to send a photo's bytes, and (F5) until when. */
export interface SignedUpload {
  fileId: string;
  uploadUrl: string;
  headers: Record<string, string>;
  /** F5: when the address ends (ISO 8601). */
  expiresAt: string;
}

/**
 * F4: a photo's upload, call by call (docs/06-api.md §3.2a). F5's uploader (`uploads/uploader.ts`)
 * drives it beside the engine and keeps each step on the photo as it is answered, so a try after a
 * lost answer goes on from there: the bytes are never sent again once they reached the store, and
 * `complete` is sent with the photo's own key, so the office answers a repeat as it answered the
 * first.
 */
export interface PhotoTransport {
  /** `/files/presign`, keyed by `localId` (the upload key): the same file, with a fresh address. */
  presign(photo: PhotoUpload): Promise<ApiResult<SignedUpload>>;
  /**
   * The photo's bytes, from the file on the phone, to the signed address; `photo_missing` when the
   * phone no longer has them as they were taken. F5: `onProgress` hears how much is sent.
   */
  send(
    signed: SignedUpload,
    photo: Pick<PhotoUpload, 'uri' | 'size'>,
    onProgress?: (sent: number, total: number) => void,
  ): Promise<ApiResult<null>>;
  /** `/files/:id/complete` with the photo's own idempotency key; F5: how the file stands. */
  complete(
    fileId: string,
    purpose: PhotoUpload['purpose'],
    key: string,
  ): Promise<ApiResult<{ fileId: string; status: FileCompleteResponse['status'] }>>;
}

/** How the app reaches the two routes; `apps/field/src/sync/sync-context.tsx` binds the session. */
export interface SyncTransport {
  /** G4: `status` is what waits on the phone, sent beside the pull (`x-field-status`). */
  pull(
    since: string | undefined,
    limit: number,
    status?: FieldStatus,
  ): Promise<ApiResult<SyncPullResponse>>;
  push(batchKey: string, commands: readonly SyncCommand[]): Promise<ApiResult<SyncPushResponse>>;
}

/**
 * F5: the app is below the minimum version the office accepts (FLD-03, ADR 0012): no new work is
 * kept until it is updated, so nothing is ever sent with a retired contract. What waits stays.
 */
export class AppUpdateRequiredError extends Error {
  constructor() {
    super('the app must be updated before new work is kept');
    this.name = 'AppUpdateRequiredError';
  }
}

/** A photo just taken, with its place and time (F4). */
export interface NewPhoto {
  purpose: PhotoUpload['purpose'];
  entityId: number;
  uri: string;
  name: string;
  contentType: string;
  size: number;
  sha256: string;
  takenAt: string;
  lat?: number;
  lng?: number;
  /** F3: how far off the position may be, in metres. */
  accuracyM?: number;
  /** F3: the file is already the app's own (a drawn signature), so it is not copied again. */
  kept?: boolean;
  /** Its place is still being found: `placePhoto` adds it, and the uploader waits for that. */
  placeComing?: boolean;
}

export type SyncOutcome =
  | { kind: 'done'; changes: number; sent: number; toCheck: number }
  | { kind: 'offline' }
  | { kind: 'refused'; reason: string; retryAfterMs?: number }
  | { kind: 'busy' };

export interface SyncStatus {
  running: boolean;
  /** The last time a sync reached the office, in milliseconds on the phone's clock. */
  lastSyncedAt: number | null;
  offline: boolean;
  /** Commands waiting to be sent. */
  waiting: number;
  /** Conflicts and refusals waiting for the person's choice. */
  toCheck: number;
  /** Commands of someone else who used this phone, waiting for them to sign in again. */
  othersWaiting: number;
}

/** The commands whose edit merges field by field, so each names the fields the person changed. */
type MergeCommandName = 'crm.site.upsert' | 'projects.survey.save';
const MERGE_COMMANDS: ReadonlySet<string> = new Set<MergeCommandName>([
  'crm.site.upsert',
  // F3: a survey's answers.
  'projects.survey.save',
]);

interface CommandBase<N extends string> {
  /** The record the command touches, by its id (a UUIDv7 made here for a record made offline). */
  recordId: string;
  collection: KeptCollection;
  name: N;
  input: Record<string, unknown>;
  /**
   * F4: the local ids of the photos the input names in place of a file id (`addPhoto`). The
   * command waits in the outbox until each is uploaded, and is sent with the office's ids.
   */
  photos?: readonly string[];
  /**
   * F3: the record the command belongs to (a survey photo's survey). While it is in the outbox,
   * waiting for its photo, sent and not yet answered, or held for the person, that record's later
   * commands wait behind it: the survey's submit is never sent ahead of its photos.
   */
  parentId?: string;
  /**
   * What the office's record held when the person began a change that replaces it whole (a claim's
   * spends): when the office has another since, the person sees both before either is written over.
   * A change of a claim tells the office too (`seen`), which refuses it over another.
   */
  from?: Record<string, unknown>;
}

/**
 * A command made offline. An edit that merges field by field (`crm.site.upsert`) must name in
 * `edited` the fields the person changed, at least one: only those are dated (`editedAt`), so the
 * rest the input carries stay as the office holds them, and an edit naming none would change
 * nothing (the office refuses it, `site_edit_no_fields`). `enqueue` refuses one without them.
 */
export type NewCommand<N extends string = string> = CommandBase<N> &
  (N extends MergeCommandName
    ? {
        edited: readonly string[];
        /** When the person changed each field, on the phone's clock; one not named here: now. */
        editedAt?: Readonly<Record<string, number>>;
      }
    : { edited?: undefined; editedAt?: undefined });

export interface EngineOptions {
  /**
   * Whose work the store holds: the signed-in person's id, known from their sign-in on. The
   * records pulled for someone else, from an earlier sign-in on a shared phone, are emptied before
   * the first sync, so no one reads another's; their commands stay, unsent, until they sign in
   * again.
   */
  owner: string;
  /** The phone's clock, in milliseconds. */
  now?: () => number;
  randomUUID?: () => string;
  /**
   * F3: where photos are kept until the office has them (the app's documents folder on the
   * phone). Left out, a photo stays where it was taken.
   */
  files?: PhotoFiles;
  /** F5: true while the update gate is on; `enqueue()` and `addPhoto()` then refuse. */
  blocked?: () => boolean;
  /** F5: a photo was kept, placed or removed, with its local id; the uploader looks again. */
  onPhotoKept?: (photoId: string) => void;
  /**
   * G4: the person's photos waiting in F5's uploader queue, and when the oldest was taken (ISO
   * 8601), read before each pull so the office sees what waits on the phone. Left out, none.
   */
  photosWaiting?: () => Promise<{ waiting: number; oldestTakenAt: string | null }>;
}

/**
 * The person's choice on a change: the office's, theirs, or, for an edit whose fields someone else
 * changed later, theirs for the fields named and the office's for the rest.
 */
export type Choice = 'mine' | 'theirs' | { mine: readonly string[] };

/** The fields of an edit that the person keeps: those chosen, of the ones the office kept. */
function chosenFields(row: OutboxModel, choice: Choice): readonly string[] {
  if (choice === 'theirs') return [];
  const edited = Object.keys(row.input.editedAt ?? {});
  const asked = edited.filter((field) => row.kept.length === 0 || row.kept.includes(field));
  return choice === 'mine' ? asked : asked.filter((field) => choice.mine.includes(field));
}

/**
 * An edit with the fields chosen and no other of the person's, each changed at `clientTime`. What
 * the edit carries unnamed (its record, a site's required type) stays as it was.
 */
function onlyFields(
  input: Record<string, unknown>,
  fields: readonly string[],
  clientTime: string,
): Record<string, unknown> {
  const left = Object.keys(input.editedAt as Record<string, unknown>).filter(
    (field) => !fields.includes(field) && field !== 'type',
  );
  const without = (values: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(values).filter(([field]) => !left.includes(field)));
  const { answers } = input;
  return {
    ...without(input),
    ...(typeof answers === 'object' && answers !== null
      ? { answers: without(answers as Record<string, unknown>) }
      : {}),
    editedAt: Object.fromEntries(fields.map((field) => [field, clientTime])),
  };
}

/** How often each store was emptied since the app started, so a pull on its way can tell. */
const timesEmptied = new WeakMap<Database, number>();
const emptiedSoFar = (database: Database) => timesEmptied.get(database) ?? 0;

/** What of a claim's spends the person gives, to tell whether two of them say the same. */
const SPEND_FIELDS = [
  'id',
  'category',
  'spentOn',
  'amount',
  'description',
  'receiptFileId',
  'projectId',
] as const;

/** A claim's spends as they are compared, each photo by the office's id where it has one. */
function spendsOf(record: Record<string, unknown>, fileIds: ReadonlyMap<string, string>): string {
  const lines = (record.lines ?? []) as Record<string, unknown>[];
  const fileOf = (value: unknown) =>
    typeof value === 'string' ? (fileIds.get(value) ?? value) : null;
  return JSON.stringify(
    [...lines]
      .sort((a, b) => (a.id as string).localeCompare(b.id as string))
      .map((line) =>
        SPEND_FIELDS.map((f) => (f === 'receiptFileId' ? fileOf(line[f]) : (line[f] ?? null))),
      ),
  );
}
const CLAIM_CREATE = 'finance.expense.claim.create';
const CLAIM_UPDATE = 'finance.expense.claim.update';
const CLAIM_SUBMIT = 'finance.expense.claim.submit';
const CLAIM_SAVES = [CLAIM_CREATE, CLAIM_UPDATE];

/**
 * The claim a change began from, as the office is told it (`seen`): with another there by then, the
 * change is not made over it. What a line says, and nothing the office added to it.
 */
const claimSeen = (record: Record<string, unknown>) => ({
  lines: ((record.lines ?? []) as Record<string, unknown>[]).map((line) =>
    Object.fromEntries(SPEND_FIELDS.map((f) => [f, line[f] ?? null])),
  ),
});

/** Who marked a step done and who changed an answer, as an office's record names them. */
const COLLEAGUES = ['doneByName', 'answeredBy'] as const;

/** The office's record without the colleagues it names. */
const unnamed = (server: Record<string, unknown> | null) =>
  server === null
    ? null
    : Object.fromEntries(
        Object.entries(server).filter(
          ([name]) => !(COLLEAGUES as readonly string[]).includes(name),
        ),
      );

/**
 * A change waiting for the person's choice holds the office's record, and stays when they sign out:
 * the colleagues named in it do not. The next pull brings the record, with its names, again.
 */
async function withoutColleagues(database: Database): Promise<Model[]> {
  const waiting = await database
    .get<OutboxModel>(SYNC_TABLES.outbox)
    .query(Q.where('status', 'conflict'))
    .fetch();
  return waiting.flatMap((row) => {
    const { server } = row;
    if (server === null || !COLLEAGUES.some((name) => name in server)) return [];
    return [
      row.prepareUpdate((r) => {
        r._setRaw('server', JSON.stringify(unnamed(server)));
      }),
    ];
  });
}

/**
 * The records leave the phone, with the cursor that brought them, the rows of photos the office
 * has and no work here names any more, and the colleagues' names in the changes to check; inside a
 * write of the store. The person they were pulled for is noted as having left at `at`, from when
 * their unsaved forms wait 30 days for them.
 */
async function emptyRecords(database: Database, at: number): Promise<void> {
  timesEmptied.set(database, emptiedSoFar(database) + 1);
  // The cursor first: were the app closed halfway, the next pull must bring everything again.
  await database.localStorage.remove(CURSOR_KEY);
  await database.localStorage.remove(LAST_SYNC_KEY);
  // What the office has already stood only for its record.
  const sent = await database
    .get<OutboxModel>(SYNC_TABLES.outbox)
    .query(Q.where('status', 'sent'))
    .fetch();
  await database.batch(...sent.map((row) => row.prepareDestroyPermanently()));
  const holder = await database.localStorage.get<string>(OWNER_KEY);
  if (holder !== undefined) await noteIfDrafts(database, holder, at);
  const operations: Model[] = [];
  for (const { table } of Object.values(COLLECTION_TABLES)) {
    const rows = await database.get<Model>(table).query().fetch();
    for (const row of rows) operations.push(row.prepareDestroyPermanently());
  }
  const named = await idsStillNamed(database);
  const photos = await database.get<PhotoModel>(SYNC_TABLES.photos).query().fetch();
  for (const photo of photos) {
    const removed = photo.lastReason === PHOTO_MISSING;
    if (photo.fileId !== null && !removed && !named.has(photo.id)) {
      operations.push(photo.prepareDestroyPermanently());
    }
  }
  operations.push(...(await takenOff(database, named)));
  operations.push(...(await withoutColleagues(database)));
  await database.batch(...operations);
  await forgetSignerNames(database);
}

/**
 * The phone is signed out: the records pulled from the office leave it, whoever ended the sign-in.
 * What the office has not seen stays (the commands, their photos and signatures, and for 30 days
 * what was typed and not saved), each under its person, who alone sees and sends it once they sign
 * in again. The store then belongs to nobody, and a sync still on its way writes nothing into it.
 */
export async function forgetRecords(database: Database, at = Date.now()): Promise<void> {
  await database.write(async () => {
    await emptyRecords(database, at);
    await database.localStorage.remove(OWNER_KEY);
  });
}

/** The store was emptied while a sync was on its way. */
class StoreEmptiedError extends Error {
  constructor() {
    super('the store was emptied while a sync was on its way');
    this.name = 'StoreEmptiedError';
  }
}

export function createSyncEngine(
  database: Database,
  transport: SyncTransport,
  options: EngineOptions,
) {
  const now = options.now ?? (() => Date.now());
  const randomUUID = options.randomUUID ?? (() => Crypto.randomUUID());
  const outbox = database.get<OutboxModel>(SYNC_TABLES.outbox);
  const photoTable = database.get<PhotoModel>(SYNC_TABLES.photos);
  const { owner } = options;
  // Work kept under nobody's name would be lost, or go under the next person's.
  if (owner === '') throw new Error('the engine needs to know whose work it keeps');
  const mine = Q.where('owner', owner);
  const FOR_THE_PERSON = Q.where('status', Q.oneOf(['conflict', 'rejected']));
  let running = false;
  let status: SyncStatus = {
    running: false,
    lastSyncedAt: null,
    offline: false,
    waiting: 0,
    toCheck: 0,
    othersWaiting: 0,
  };
  const listeners = new Set<() => void>();

  async function refreshStatus(patch: Partial<SyncStatus> = {}): Promise<void> {
    const waiting = await outbox.query(mine, Q.where('status', 'pending')).fetchCount();
    const toCheck = await outbox.query(mine, FOR_THE_PERSON).fetchCount();
    const othersWaiting = await outbox
      .query(Q.where('owner', Q.notEq(owner)), Q.where('status', Q.notEq('sent')))
      .fetchCount();
    const lastSyncedAt = (await database.localStorage.get<number>(LAST_SYNC_KEY)) ?? null;
    status = { ...status, lastSyncedAt, ...patch, waiting, toCheck, othersWaiting, running };
    for (const listener of listeners) listener();
  }

  /**
   * G4 (point 3 of docs/runs/phase4/g4-phase4-exit.md): what waits on the phone for the office,
   * counts and an age only, sent with each pull for `field.uploads_pending` and Admin's Phones.
   */
  async function phoneStatus(): Promise<FieldStatus> {
    const commands = await outbox.query(mine, Q.where('status', 'pending')).fetchCount();
    const photos = (await options.photosWaiting?.()) ?? { waiting: 0, oldestTakenAt: null };
    const taken = photos.oldestTakenAt === null ? Number.NaN : Date.parse(photos.oldestTakenAt);
    const oldestPhotoMinutes =
      photos.waiting > 0 && Number.isFinite(taken)
        ? Math.min(FIELD_STATUS_MAX_AGE_MINUTES, Math.max(0, Math.floor((now() - taken) / 60_000)))
        : null;
    return {
      photos: Math.min(photos.waiting, FIELD_STATUS_MAX_WAITING),
      oldestPhotoMinutes,
      commands: Math.min(commands, FIELD_STATUS_MAX_WAITING),
    };
  }

  /** The office's clock less the phone's, from an answer's `serverTime`. */
  const offsetFrom = (serverTime: string): number => Date.parse(serverTime) - now();

  /** A time on the phone's clock read as the office's, by the offset the last answer showed. */
  async function officeTime(at: number): Promise<number> {
    return at + ((await database.localStorage.get<number>(CLOCK_OFFSET_KEY)) ?? 0);
  }
  const officeNow = async (): Promise<string> => new Date(await officeTime(now())).toISOString();

  /** `emptiedSoFar()` as this sync began, once the store was this person's. */
  let emptiedAtStart = 0;

  /** When this engine last looked through the photos' folder. */
  let tidiedAt: number | undefined;
  /** What no photo or claim here needs any more leaves the folder; never what a sync waits for. */
  async function tidy(): Promise<void> {
    if (options.files === undefined) return;
    const at = now();
    if (await tidyPhotos(database, options.files).catch(() => false)) tidiedAt = at;
  }
  /** As the app starts, once a day, and when the phone's clock was put back. */
  const tidyDue = () =>
    tidiedAt === undefined || now() < tidiedAt || now() - tidiedAt >= TIDY_EVERY_MS;

  /** A pull's write, which goes ahead only when nothing emptied the store since the sync began. */
  const writePulled = (work: () => Promise<void>): Promise<void> =>
    database.write(async () => {
      if (emptiedSoFar(database) !== emptiedAtStart) throw new StoreEmptiedError();
      await work();
    });

  /** Writes one page's changes, and the cursor after them when the round keeps it page by page. */
  async function applyPage(
    changes: readonly SyncChange[],
    seen: Map<string, Set<string>> | undefined,
    cursor: string | undefined,
    serverTime: string,
  ): Promise<number> {
    let applied = 0;
    await writePulled(async () => {
      const operations: Model[] = [];
      for (const change of changes) {
        if (!isKept(change.collection)) continue; // a collection a newer app keeps
        const { table, columns } = COLLECTION_TABLES[change.collection];
        const collection = database.get<Model>(table);
        const existing = await collection.query(Q.where('id', change.id)).fetch();
        if (change.op === 'delete') {
          for (const row of existing) operations.push(row.prepareDestroyPermanently());
          continue;
        }
        const parsed = SYNC_RECORD_SCHEMAS[change.collection].safeParse(change.record);
        if (!parsed.success) continue; // the contract guards the store
        seen?.get(table)?.add(change.id);
        const raw = {
          record: JSON.stringify(parsed.data),
          changed_at: change.updatedAt,
          ...columns(parsed.data),
        };
        const [row] = existing;
        operations.push(
          row === undefined
            ? collection.prepareCreate((created) => {
                created._raw.id = change.id;
                for (const [name, value] of Object.entries(raw)) created._setRaw(name, value);
              })
            : row.prepareUpdate((updated) => {
                for (const [name, value] of Object.entries(raw)) updated._setRaw(name, value);
              }),
        );
        applied += 1;
      }
      await database.batch(...operations);
      if (cursor !== undefined) await database.localStorage.set(CURSOR_KEY, cursor);
      await database.localStorage.set(CLOCK_OFFSET_KEY, offsetFrom(serverTime));
    });
    return applied;
  }

  /** After a full pull: every record it did not send leaves the phone. */
  async function dropUnseen(seen: Map<string, Set<string>>): Promise<void> {
    await writePulled(async () => {
      const operations: Model[] = [];
      for (const [table, ids] of seen) {
        const rows = await database.get<Model>(table).query().fetch();
        for (const row of rows)
          if (!ids.has(row.id)) operations.push(row.prepareDestroyPermanently());
      }
      await database.batch(...operations);
    });
  }

  /** The changes pulled, and whether the records of commands the office had taken came with them. */
  async function pull(): Promise<{ changes: number; settled: boolean } | SyncOutcome> {
    let cursor = await database.localStorage.get<string>(CURSOR_KEY);
    let restarted = false;
    let full = cursor === undefined;
    let seen = full ? newSeen() : undefined;
    let changes = 0;
    // What the office had before this pull began: its records of them are in it.
    const settled = await outbox.query(mine, Q.where('status', 'sent')).fetch();
    const phone = await phoneStatus();
    for (let page = 0; page < 10_000; page += 1) {
      const answer = await transport.pull(cursor, PULL_PAGE, phone);
      if (!answer.ok) {
        if (answer.reason === 'cursor_expired' && !restarted) {
          // The server cannot say what left the person's work since the cursor: start again.
          restarted = true;
          cursor = undefined;
          full = true;
          seen = newSeen();
          continue;
        }
        return failed(answer);
      }
      const { data } = answer;
      changes += await applyPage(
        data.changes,
        seen,
        full ? undefined : data.nextCursor,
        data.serverTime,
      );
      cursor = data.nextCursor;
      if (!data.hasMore) {
        if (full && seen !== undefined) {
          await dropUnseen(seen);
          await writePulled(() => database.localStorage.set(CURSOR_KEY, data.nextCursor));
        }
        await writePulled(() =>
          database.batch(...settled.map((row) => row.prepareDestroyPermanently())),
        );
        await seeOfficeNow();
        return { changes, settled: settled.length > 0 };
      }
    }
    return { kind: 'refused', reason: 'unexpected' };
  }

  /** The office's record a command is of, as the phone holds it now; null where it holds none. */
  async function recordNow(row: OutboxModel): Promise<Record<string, unknown> | null> {
    const { syncCollection } = row;
    if (!isKept(syncCollection)) return null;
    const table = database.get<Model>(COLLECTION_TABLES[syncCollection].table);
    const [found] =
      // A job has one survey, under the id of whoever began it first.
      syncCollection === 'surveys'
        ? await table.query(Q.where('project_id', String(row.input.projectId))).fetch()
        : await table.query(Q.where('id', row.recordId)).fetch();
    return found === undefined
      ? null
      : (JSON.parse(String(found._getRaw('record'))) as Record<string, unknown>);
  }

  /**
   * A change waiting for the person's choice is set beside what the phone knows of the office now,
   * not beside what the office had when it answered.
   */
  async function seeOfficeNow(): Promise<void> {
    const rows = await outbox.query(mine, Q.where('status', 'conflict')).fetch();
    const later: { row: OutboxModel; now: string }[] = [];
    for (const row of rows) {
      const { server } = row;
      const now = JSON.stringify(server === null ? null : await recordNow(row));
      if (now !== 'null' && now !== JSON.stringify(server)) later.push({ row, now });
    }
    if (later.length === 0) return;
    await writePulled(() =>
      database.batch(
        ...later.map(({ row, now }) =>
          row.prepareUpdate((r) => {
            r._setRaw('server', now);
          }),
        ),
      ),
    );
  }

  /**
   * A change of a claim replaces its spends whole. One the office changed since the person began
   * theirs is not sent: it waits for their choice, the two side by side, as they last had it. What
   * they have done to it on the phone is one change, and its sending for approval waits behind.
   * What the office has by one of the person's own changes, whose answer was lost, is no other's.
   */
  async function holdCrossedClaims(): Promise<void> {
    const rows = await outbox
      .query(
        mine,
        Q.where('name', Q.oneOf([...CLAIM_SAVES, CLAIM_SUBMIT])),
        Q.where('status', Q.oneOf(['pending', 'sent'])),
        Q.sortBy('seq', Q.asc),
      )
      .fetch();
    const byClaim = new Map<string, OutboxModel[]>();
    for (const row of rows.filter((r) => r.name !== CLAIM_SUBMIT)) {
      byClaim.set(row.recordId, [...(byClaim.get(row.recordId) ?? []), row]);
    }
    for (const saves of byClaim.values()) {
      const [first, ...later] = saves;
      // The person's own earlier change is what the office has, or is about to.
      if (first?.status !== 'pending') continue;
      const record = await recordNow(first);
      if (record?.state !== 'draft') continue;
      const { recordId, server } = first;
      if (server === null) {
        // The office has the claim of a first sending whose answer was lost: sent again it changes
        // nothing there, and only what comes behind it could write over the office's.
        const behind =
          later.length > 0 || rows.some((r) => r.name === CLAIM_SUBMIT && r.recordId === recordId);
        if (first.name !== CLAIM_CREATE || !behind) continue;
      }
      const began = server === null ? [] : [server];
      const named = [...began.flatMap((r) => idsIn(r)), ...saves.flatMap((r) => r.photos)];
      const photos = await photoTable.query(Q.where('id', Q.oneOf([...new Set(named)]))).fetch();
      const fileIds = new Map(photos.flatMap((p) => (p.fileId === null ? [] : [[p.id, p.fileId]])));
      const office = spendsOf(record, fileIds);
      const own = [...began, ...saves.map((r) => r.input)];
      if (own.some((version) => spendsOf(version, fileIds) === office)) continue;
      await database.write(() => database.batch(...crossed(first, later, record, ['lines'])));
    }
  }

  /**
   * The first change of a claim waits for the person's choice beside the office's `record`, as they
   * last had the claim: what they did to it in the `later` changes is in it, and those go.
   */
  function crossed(
    first: OutboxModel,
    later: readonly OutboxModel[],
    record: Record<string, unknown> | null,
    kept: readonly string[],
  ): Model[] {
    const { input, photos: named, clientTime } = later.at(-1) ?? first;
    return [
      first.prepareUpdate((r) => {
        // The office has the claim: whatever is chosen, it is changed and not made again.
        r._setRaw('name', CLAIM_UPDATE);
        r._setRaw('status', 'conflict');
        r._setRaw('reason', 'field_newer_on_server');
        r._setRaw('server', JSON.stringify(record));
        r._setRaw('kept', JSON.stringify(kept));
        r._setRaw('input', JSON.stringify(input));
        r._setRaw('photos', JSON.stringify(named));
        r._setRaw('client_time', clientTime);
      }),
      ...later.map((r) => r.prepareDestroyPermanently()),
    ];
  }

  /** What was done to a claim after a change of it that the office refused, and waits behind it. */
  const waitingBehind = (row: OutboxModel, names: readonly string[]): Promise<OutboxModel[]> =>
    outbox
      .query(
        mine,
        Q.where('record_id', row.recordId),
        Q.where('name', Q.oneOf([...names])),
        Q.where('status', 'pending'),
        Q.where('seq', Q.gt(row.seq)),
        Q.sortBy('seq', Q.asc),
      )
      .fetch();

  /** The next place in the order of the outbox; inside a write of the store. */
  async function nextSeq(): Promise<number> {
    const seq = ((await database.localStorage.get<number>(SEQ_KEY)) ?? 0) + 1;
    await database.localStorage.set(SEQ_KEY, seq);
    return seq;
  }

  /**
   * A claim sent for approval that is another at the office by then was not sent. The claim as the
   * person saw it is a version of its own, to choose beside the office's, and its sending waits
   * behind the choice: the one they keep is sent. `aside` is what it needs of the store, read before
   * anything of the write is prepared.
   */
  function crossedSending(
    row: OutboxModel,
    aside: { receipts: readonly string[]; seq: number },
    record: Record<string, unknown> | null,
    kept: readonly string[],
  ): Model[] {
    const { input, recordId, syncCollection, clientTime } = row;
    const { lines } = input.seen as { lines: unknown[] };
    return [
      row.prepareUpdate((r) => {
        r._setRaw('name', CLAIM_UPDATE);
        r._setRaw('input', JSON.stringify({ id: input.id, entityId: input.entityId, lines }));
        r._setRaw('photos', JSON.stringify(aside.receipts));
        r._setRaw('status', 'conflict');
        r._setRaw('reason', 'field_newer_on_server');
        r._setRaw('server', JSON.stringify(record));
        r._setRaw('kept', JSON.stringify(kept));
      }),
      outbox.prepareCreate((r) => {
        r._raw.id = uuidv7(now());
        r._setRaw('seq', aside.seq);
        r._setRaw('owner', owner);
        r._setRaw('record_id', recordId);
        r._setRaw('collection', syncCollection);
        r._setRaw('name', CLAIM_SUBMIT);
        r._setRaw('input', JSON.stringify(input));
        r._setRaw('idempotency_key', randomUUID());
        r._setRaw('client_time', clientTime);
        r._setRaw('status', 'pending');
        r._setRaw('attempts', 0);
      }),
    ];
  }

  /**
   * The store becomes the signed-in person's: the records pulled for someone else leave, with the
   * cursor that brought them, and the next pull brings this person's. What that person made here
   * stays theirs.
   */
  async function claim(): Promise<void> {
    const current = await database.localStorage.get<string>(OWNER_KEY);
    if (current === owner) return;
    await database.write(async () => {
      if (current !== undefined) await emptyRecords(database, now());
      await database.localStorage.set(OWNER_KEY, owner);
    });
  }

  function newSeen(): Map<string, Set<string>> {
    return new Map(Object.values(COLLECTION_TABLES).map(({ table }) => [table, new Set<string>()]));
  }

  /**
   * Records with a conflict or a refusal waiting for the person: their later commands wait, and
   * so do those of the record each belongs to (F3: a survey behind a refused photo of it).
   */
  async function heldRecords(): Promise<Set<string>> {
    const rows = await outbox.query(mine, FOR_THE_PERSON).fetch();
    return new Set(
      rows.flatMap((r) => (r.parentId === null ? [r.recordId] : [r.recordId, r.parentId])),
    );
  }

  /** F3: the phone's own rows a command carries (`KEPT_UNTIL_SENT`), to leave with it. */
  async function keptUntilSent(row: OutboxModel): Promise<Model[]> {
    const kept = KEPT_UNTIL_SENT[row.name];
    if (kept === undefined || row.photos.length === 0) return [];
    return database
      .get<Model>(kept.table)
      .query(Q.where(kept.photoColumn, Q.oneOf(row.photos)))
      .fetch();
  }

  /** Settles a batch by its answers; says whether one was a refusal for now. */
  async function settle(
    rows: readonly OutboxModel[],
    results: readonly SyncCommandResult[],
    serverTime: string,
  ): Promise<boolean> {
    const byKey = new Map(rows.map((r) => [r.idempotencyKey, r]));
    let retryLater = false;
    const again: string[] = [];
    await database.write(async () => {
      // An engine of before a lock may have settled some of them meanwhile: those have left.
      const here = new Set(
        await outbox.query(Q.where('id', Q.oneOf(rows.map((r) => r.id)))).fetchIds(),
      );
      const signedOut = emptiedSoFar(database) !== emptiedAtStart;
      const carried = new Map<string, Model[]>();
      for (const row of rows) carried.set(row.id, await keptUntilSent(row));
      // Before the signature's own row goes: were the phone full or the app closed in between, the
      // office is asked again and answers the same.
      for (const result of results) {
        const row = byKey.get(result.idempotencyKey);
        if (row === undefined || !here.has(row.id)) continue;
        if (result.status !== 'applied' && result.status !== 'replayed') continue;
        await noteTaken(database, row, carried.get(row.id) ?? [], { signedOut });
      }
      // A claim's receipts that the office cleared go again, and the claim waits for them.
      const cleared = new Map<string, PhotoModel[]>();
      for (const result of results) {
        const row = byKey.get(result.idempotencyKey);
        if (row === undefined || result.status !== 'rejected') continue;
        const { reason } = result.error;
        const receipts = await receiptsToSendAgain(database, options.files, {
          reason,
          // One the office's claim names already is in no pass of the office's.
          photos: CLAIM_SAVES.includes(row.name)
            ? row.photos.filter((id) => !idsIn(row.input.seen).includes(id))
            : [],
          now: now(),
        });
        if (receipts.length > 0) cleared.set(row.id, receipts);
      }
      // And a claim the website changed in the moment before it was sent: a choice, as after a pull.
      const behind = new Map<string, OutboxModel[]>();
      const sending = new Map<string, Parameters<typeof crossedSending>[1]>();
      for (const result of results) {
        const row = byKey.get(result.idempotencyKey);
        if (row === undefined || !here.has(row.id) || result.status !== 'conflict') continue;
        if (result.reason !== 'field_newer_on_server') continue;
        if (CLAIM_SAVES.includes(row.name)) {
          behind.set(row.id, await waitingBehind(row, CLAIM_SAVES));
        } else if (row.name === CLAIM_SUBMIT && row.input.seen !== undefined) {
          const receipts = photoTable.query(Q.where('id', Q.oneOf(idsIn(row.input.seen))));
          sending.set(row.id, { receipts: await receipts.fetchIds(), seq: await nextSeq() });
        }
      }
      // From here on nothing is waited for: a change prepared and never written would stay in memory.
      const operations: Model[] = [];
      const renewed = new Set<string>();
      for (const result of results) {
        const row = byKey.get(result.idempotencyKey);
        if (row === undefined || !here.has(row.id)) continue;
        if (result.status === 'applied' || result.status === 'replayed') {
          // It stays, as sent, until the pull that brings what the office made of it: on a weak
          // signal that is long after, and what the person did never leaves the page between.
          // Signed out since, there is nobody to keep it for.
          operations.push(
            signedOut
              ? row.prepareDestroyPermanently()
              : row.prepareUpdate((r) => {
                  r._setRaw('status', 'sent');
                }),
          );
          for (const own of carried.get(row.id) ?? []) {
            operations.push(own.prepareDestroyPermanently());
          }
        } else if (result.status === 'conflict') {
          // Signed out while the answer was on its way: the change stays, its colleagues' names not.
          const server = signedOut ? unnamed(result.server) : result.server;
          const kept = result.fields ?? [];
          const later = behind.get(row.id);
          const aside = sending.get(row.id);
          if (later !== undefined || aside !== undefined) {
            operations.push(
              ...(aside === undefined
                ? crossed(row, later ?? [], server, kept)
                : crossedSending(row, aside, server, kept)),
            );
            continue;
          }
          operations.push(
            row.prepareUpdate((r) => {
              r._setRaw('status', 'conflict');
              r._setRaw('reason', result.reason);
              r._setRaw('server', JSON.stringify(server));
              r._setRaw('kept', JSON.stringify(kept));
            }),
          );
        } else if (result.status === 'rejected') {
          const reason = result.error.reason ?? result.error.code;
          // "Not now" rather than "no": it stays, is sent with the next sync, and is no conflict.
          const later = isSyncRetryLater(result.error);
          if (later) retryLater = true;
          const receipts = cleared.get(row.id) ?? [];
          for (const photo of receipts.filter(({ id }) => !renewed.has(id))) {
            renewed.add(photo.id);
            operations.push(
              photo.prepareUpdate((p) => {
                const anew = { ...sendAnew(randomUUID), file_id: null, tries: 0 };
                for (const [name, value] of Object.entries(anew)) p._setRaw(name, value);
              }),
            );
          }
          operations.push(
            row.prepareUpdate((r) => {
              r._setRaw('attempts', r.attempts + 1);
              if (receipts.length > 0) {
                // It names other files of the office's from now on: it is another command there.
                r._setRaw('idempotency_key', randomUUID());
              } else if (!later) {
                r._setRaw('status', 'rejected');
                r._setRaw('reason', reason);
              }
            }),
          );
        }
        // `held`: it stays waiting, behind the command it names.
      }
      await database.batch(...operations);
      await database.localStorage.set(CLOCK_OFFSET_KEY, offsetFrom(serverTime));
      again.push(...renewed);
    });
    for (const photoId of again) options.onPhotoKept?.(photoId);
    return retryLater;
  }

  /**
   * F4: a command's input with the office's id of each photo it names; `waiting` while one is not
   * uploaded yet (F5: the uploader sends it beside the engine, and the command goes with a later
   * sync; the push round never waits on an upload), `missing` when the phone no longer has one of
   * them (the command goes to To check; the rest of the outbox goes on).
   */
  async function withPhotos(
    row: OutboxModel,
  ): Promise<Record<string, unknown> | 'waiting' | 'missing'> {
    const named = row.photos;
    let text = JSON.stringify(row.input);
    // A receipt of the claim as it was: the office has it by the change that brought it there.
    const before = await photoTable
      .query(Q.where('id', Q.oneOf(idsIn(row.input.seen))), Q.where('file_id', Q.notEq(null)))
      .fetch();
    for (const { id, fileId } of before) {
      if (fileId !== null) text = text.replaceAll(`"${id}"`, `"${fileId}"`);
    }
    for (const localId of named) {
      const found = await photoTable.query(Q.where('id', localId)).fetch();
      const photo = found[0];
      if (photo === undefined || photo.lastReason === PHOTO_MISSING) return 'missing';
      const fileId = photo.fileId;
      if (fileId === null) return 'waiting';
      text = text.replaceAll(`"${localId}"`, `"${fileId}"`);
    }
    return JSON.parse(text) as Record<string, unknown>;
  }

  /** F4: a command whose photo the phone no longer has waits for the person on To check. */
  async function photoMissing(row: OutboxModel): Promise<void> {
    await database.write(() =>
      row.update((r) => {
        r._setRaw('status', 'rejected');
        r._setRaw('reason', PHOTO_MISSING);
      }),
    );
  }

  /**
   * Whether a photo landed since `tried` was read: a command not among those tried waits, held by
   * nothing but photos, and the office now has every one of them.
   */
  async function photosLanded(tried: ReadonlySet<string>): Promise<boolean> {
    const held = await heldRecords();
    const pending = await outbox.query(mine, Q.where('status', 'pending')).fetch();
    for (const row of pending) {
      if (row.photos.length === 0 || tried.has(row.id) || held.has(row.recordId)) continue;
      const input = await withPhotos(row);
      if (input !== 'waiting' && input !== 'missing') return true;
    }
    return false;
  }

  /**
   * Sends the outbox in its order. `tried` gathers every command given to the office in this sync,
   * none of them twice; `later` says that it refused one for now.
   */
  async function push(tried: Set<string>): Promise<{ sent: number; later: boolean } | SyncOutcome> {
    await holdCrossedClaims();
    await separateSurveyIds(database, owner, { recordId: () => uuidv7(now()), key: randomUUID });
    let sent = 0;
    for (let round = 0; round < 1_000; round += 1) {
      const held = await heldRecords();
      const pending = await outbox
        .query(mine, Q.where('status', 'pending'), Q.sortBy('seq', Q.asc))
        .fetch();
      const batch: { row: OutboxModel; input: Record<string, unknown> }[] = [];
      const sentParents = new Set<string>();
      const sentRecords = new Set<string>();
      for (const row of pending) {
        if (batch.length === PUSH_BATCH) break;
        // F3: a record whose dependants (a survey's photos) were put in this batch waits for their
        // answers, since the office holds a batch's commands only by their own record: the round
        // ends here, and the next goes on from this command, in order.
        if (sentParents.has(row.recordId) && !held.has(row.recordId)) break;
        // And one whose record is in this batch (a photo of a survey saved first here) waits for
        // that answer too: were the save refused for now, the photo would be refused for good.
        if (row.parentId !== null && sentRecords.has(row.parentId)) break;
        // F3: one whose dependant cannot be sent now (its photo waiting for its upload, sent
        // earlier and held, or waiting for the person) waits with it.
        const holdParent = () => {
          if (row.parentId !== null) held.add(row.parentId);
        };
        if (held.has(row.recordId) || tried.has(row.id)) {
          holdParent();
          continue;
        }
        const input = await withPhotos(row);
        if (input === 'missing') {
          // Its photo is gone from the phone: the person sees it; every later command of its
          // record waits behind it, and the rest of the outbox goes on.
          await photoMissing(row);
          held.add(row.recordId);
          holdParent();
          continue;
        }
        if (input === 'waiting') {
          // Its photo is not with the office yet: it and every later command of its record wait.
          held.add(row.recordId);
          holdParent();
          continue;
        }
        batch.push({ row, input });
        sentRecords.add(row.recordId);
        if (row.parentId !== null) sentParents.add(row.parentId);
      }
      if (batch.length === 0) return { sent, later: false };
      for (const { row } of batch) tried.add(row.id);
      const answer = await transport.push(
        randomUUID(),
        batch.map(({ row, input }) => ({
          id: row.recordId,
          name: row.name,
          input,
          idempotencyKey: row.idempotencyKey,
          clientTime: row.clientTime,
        })),
      );
      if (!answer.ok) return failed(answer);
      const retryLater = await settle(
        batch.map(({ row }) => row),
        answer.data.results,
        answer.data.serverTime,
      );
      sent += answer.data.results.filter(
        (r) => r.status === 'applied' || r.status === 'replayed',
      ).length;
      // A command refused for now goes again first next time, ahead of everything made after it.
      if (retryLater) return { sent, later: true };
    }
    return { sent, later: false };
  }

  return {
    database,
    /** Whose work the store holds (`EngineOptions.owner`). */
    owner,
    now,
    officeTime,
    getStatus: (): SyncStatus => status,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** A new record's id, made on the phone. */
    newRecordId: (): string => uuidv7(now()),

    /**
     * Records a command made offline; it is sent with the next sync, in this order. The phone's own
     * rows that go with it (`alongside`) are kept with it or not at all: a second write could find
     * the phone full, or the app closed, once the command is on its way.
     */
    async enqueue<N extends string>(
      command: NewCommand<N>,
      alongside: () => Model[] = () => [],
    ): Promise<string> {
      if (options.blocked?.() === true) throw new AppUpdateRequiredError();
      const edited: readonly string[] | undefined = command.edited;
      if (MERGE_COMMANDS.has(command.name) && (edited === undefined || edited.length === 0)) {
        throw new Error(`${command.name} names no field the person changed (edited)`);
      }
      const id = uuidv7(now());
      const clientTime = await officeNow();
      // Never after now: the phone's clock may have been put back since the person typed.
      const changedAt = async (field: string) => {
        const at = command.editedAt?.[field];
        return at === undefined
          ? clientTime
          : new Date(await officeTime(Math.min(at, now()))).toISOString();
      };
      const input =
        edited === undefined
          ? command.name === CLAIM_UPDATE && command.from !== undefined
            ? { ...command.input, seen: claimSeen(command.from) }
            : command.input
          : {
              ...command.input,
              editedAt: Object.fromEntries(
                await Promise.all(edited.map(async (f) => [f, await changedAt(f)] as const)),
              ),
            };
      await database.write(async () => {
        const seq = await nextSeq();
        const made = outbox.prepareCreate((row) => {
          row._raw.id = id;
          row._setRaw('seq', seq);
          row._setRaw('owner', owner);
          row._setRaw('record_id', command.recordId);
          row._setRaw('collection', command.collection);
          row._setRaw('name', command.name);
          row._setRaw('input', JSON.stringify(input));
          row._setRaw('idempotency_key', randomUUID());
          row._setRaw('client_time', clientTime);
          row._setRaw('status', 'pending');
          row._setRaw('attempts', 0);
          if (command.photos !== undefined && command.photos.length > 0) {
            row._setRaw('photos', JSON.stringify(command.photos));
          }
          if (command.parentId !== undefined) row._setRaw('parent_id', command.parentId);
          if (command.from !== undefined) row._setRaw('server', JSON.stringify(command.from));
        });
        await database.batch(made, ...alongside());
      });
      await refreshStatus();
      return id;
    },

    /**
     * F4: keeps a photo just taken on the phone, with its place and time, and answers its local
     * id, which a command names in place of the file id until it is uploaded.
     */
    async addPhoto(photo: NewPhoto): Promise<string> {
      if (options.blocked?.() === true) throw new AppUpdateRequiredError();
      const id = uuidv7(now());
      const { files } = options;
      // F3: copied out of the camera's cache, which the phone may empty, until the office has it.
      const copied = () =>
        files === undefined || photo.kept === true
          ? Promise.resolve(photo.uri)
          : files.keep(photo.uri, `${id}-${photo.name}`);
      const keepRow = (uri: string) =>
        database.write(() =>
          photoTable.create((row) => {
            row._raw.id = id;
            row._setRaw('owner', owner);
            row._setRaw('purpose', photo.purpose);
            row._setRaw('entity_id', photo.entityId);
            row._setRaw('uri', uri);
            row._setRaw('name', photo.name);
            row._setRaw('content_type', photo.contentType);
            row._setRaw('size', photo.size);
            row._setRaw('sha256', photo.sha256);
            row._setRaw('sent', false);
            row._setRaw('complete_key', randomUUID());
            row._setRaw('taken_at', photo.takenAt);
            if (photo.lat !== undefined) row._setRaw('lat', photo.lat);
            if (photo.lng !== undefined) row._setRaw('lng', photo.lng);
            if (photo.accuracyM !== undefined) row._setRaw('accuracy_m', photo.accuracyM);
            if (photo.placeComing === true) {
              row._setRaw('last_reason', AWAITING_PLACE);
              row._setRaw('next_try_at', now() + PLACE_WAIT_MS);
            }
          }),
        );
      await whileKeeping(files, async () => {
        const uri = await copied();
        try {
          await keepRow(uri);
        } catch (error) {
          // No row will ever send it.
          files?.drop(uri);
          throw error;
        }
      });
      options.onPhotoKept?.(id);
      return id;
    },

    /**
     * The place of a photo kept while it was being found, or none: the photo can be sent. A photo
     * no longer waiting for it (removed, or already on its way) stays as it is.
     */
    async placePhoto(
      photoId: string,
      place: Pick<NewPhoto, 'lat' | 'lng' | 'accuracyM'>,
    ): Promise<void> {
      const [photo] = await photoTable.query(Q.where('id', photoId)).fetch();
      if (photo?.lastReason !== AWAITING_PLACE || photo.uploadFileId !== null) return;
      await database.write(() =>
        photo.update((row) => {
          if (place.lat !== undefined) row._setRaw('lat', place.lat);
          if (place.lng !== undefined) row._setRaw('lng', place.lng);
          if (place.accuracyM !== undefined) row._setRaw('accuracy_m', place.accuracyM);
          row._setRaw('last_reason', null);
          row._setRaw('next_try_at', null);
        }),
      );
      options.onPhotoKept?.(photoId);
    },

    /**
     * Takes off the phone a photo that no command names: its file goes, and what is left of it is
     * a photo the phone no longer has, which the uploader never sends.
     */
    async removePhoto(photoId: string): Promise<void> {
      const [photo] = await photoTable.query(Q.where('id', photoId)).fetch();
      if (photo === undefined) return;
      await database.write(() =>
        photo.update((row) => {
          row._setRaw('last_reason', PHOTO_MISSING);
        }),
      );
      options.files?.drop(photo.uri);
      options.onPhotoKept?.(photoId);
    },

    /** F4: the person's commands still waiting to be sent, oldest first, for the screens. */
    waitingCommands: (): Promise<OutboxModel[]> =>
      outbox.query(mine, Q.where('status', 'pending'), Q.sortBy('seq', Q.asc)).fetch(),

    /**
     * The same, with those the office has and whose record the phone does not yet: what a page
     * shows of the person's own work, so that none of it is missing on its way.
     */
    unseenCommands: (): Promise<OutboxModel[]> =>
      outbox
        .query(mine, Q.where('status', Q.oneOf(['pending', 'sent'])), Q.sortBy('seq', Q.asc))
        .fetch(),

    /** Pull, then push; one at a time. */
    async syncOnce(): Promise<SyncOutcome> {
      if (running) return { kind: 'busy' };
      running = true;
      await refreshStatus();
      try {
        // Nothing is sent of a change that the phone had no room for.
        await readRefusedAgain(database);
        await claim();
        emptiedAtStart = emptiedSoFar(database);
        await settleDrafts({ database, owner, now });
        await dropOldDrafts({ database, now, files: options.files, signedIn: owner });
        if (tidyDue()) await tidy();
        const pulled = await pull();
        if ('kind' in pulled) {
          await refreshStatus({ offline: pulled.kind === 'offline' });
          return pulled;
        }
        // The receipts of a claim that is at the office now have done their work.
        if (pulled.settled) await tidy();
        let sent = 0;
        const tried = new Set<string>();
        for (let again = false; ; again = true) {
          const before = tried.size;
          const pushed = await push(tried);
          if ('kind' in pushed) {
            await refreshStatus({ offline: pushed.kind === 'offline' });
            return pushed;
          }
          sent += pushed.sent;
          // What the office made of the commands sent, on the phone before the person looks.
          if (pushed.sent > 0) {
            const after = await pull();
            if ('kind' in after) {
              await refreshStatus({ offline: after.kind === 'offline' });
              return after;
            }
            pulled.changes += after.changes;
            if (after.settled) await tidy();
          }
          // A photo that landed while this sync ran was told that it was busy: its command goes now,
          // not with the loop's next round. Each time round sends one not sent before, or it ends.
          if (pushed.later || (again && tried.size === before)) break;
          if (!(await photosLanded(tried))) break;
        }
        await writePulled(() => database.localStorage.set(LAST_SYNC_KEY, now()));
        await sweepDrafts({ database, owner, now });
        running = false;
        await refreshStatus({ offline: false });
        return {
          kind: 'done',
          changes: pulled.changes,
          sent,
          toCheck: status.toCheck,
        };
      } catch (error) {
        // Signed out while the office's answer was on its way: there is nobody to keep it for.
        if (error instanceof StoreEmptiedError) return { kind: 'refused', reason: 'sign_in_gone' };
        throw error;
      } finally {
        if (running) {
          running = false;
          await refreshStatus();
        }
      }
    },

    /** The conflicts and refusals waiting for the person, oldest first. */
    toCheck: (): Promise<OutboxModel[]> =>
      outbox.query(mine, FOR_THE_PERSON, Q.sortBy('seq', Q.asc)).fetch(),

    /**
     * The person's choice on a conflict or a refusal: `theirs` keeps what the office holds and
     * removes the command, which they have now seen; `mine` (an edit whose fields someone else
     * changed later) sends the fields the office kept again, or those of them the person names, as
     * a new command made now, so each is the later change. The edit's other fields went in the
     * first time: they are left out, so no change the office made since is written over.
     */
    async resolve(outboxId: string, choice: Choice): Promise<void> {
      await readRefusedAgain(database);
      const row = await outbox.find(outboxId);
      if (row.owner !== owner) return;
      const clientTime = await officeNow();
      const input = row.input;
      const merges = typeof input.editedAt === 'object' && input.editedAt !== null;
      const fields = merges ? chosenFields(row, choice) : [];
      const claim = CLAIM_SAVES.includes(row.name) && row.server !== null;
      const again = merges
        ? onlyFields(input, fields, clientTime)
        : claim
          ? { ...input, seen: claimSeen(row.server) }
          : input;
      const own = await keptUntilSent(row);
      await database.write(async () => {
        // Sent for approval behind it, the claim that goes is the one the person keeps. In one write
        // with the choice: a second one could find the phone full.
        const seen = claimSeen((choice === 'theirs' ? row.server : input) ?? {});
        const sending =
          claim && row.status === 'conflict' ? await waitingBehind(row, [CLAIM_SUBMIT]) : [];
        const asKept = () =>
          sending.map((s) =>
            s.prepareUpdate((r) => {
              r._setRaw('input', JSON.stringify({ ...s.input, seen }));
              r._setRaw('idempotency_key', randomUUID());
            }),
          );
        if (choice === 'theirs' || row.status === 'rejected' || (merges && fields.length === 0)) {
          // Before the change goes: refused by a full phone, the same press does both again.
          if (row.name === 'projects.handover.sign') await notSigned(database, row.photos);
          await database.batch(
            row.prepareDestroyPermanently(),
            ...own.map((r) => r.prepareDestroyPermanently()),
            ...asKept(),
          );
          return;
        }
        const mineAgain = row.prepareUpdate((r) => {
          r._setRaw('status', 'pending');
          r._setRaw('reason', null);
          // A claim goes again as changed from what the person has just seen of the office's.
          r._setRaw('server', merges ? null : JSON.stringify(row.server));
          r._setRaw('kept', null);
          // The office has the claim, so it is changed, whichever way it was sent.
          if (claim) r._setRaw('name', CLAIM_UPDATE);
          r._setRaw('input', JSON.stringify(again));
          r._setRaw('idempotency_key', randomUUID());
          r._setRaw('client_time', clientTime);
        });
        await database.batch(mineAgain, ...asKept());
      });
      await refreshStatus();
    },

    /**
     * Takes the person's commands of a record that the office has not taken out of the outbox,
     * those refused and those waiting behind them: what they hold is on the phone elsewhere, or is
     * given up. Answers the photos they named.
     */
    async takeBack(recordId: string): Promise<string[]> {
      const rows = await outbox
        .query(mine, Q.where('record_id', recordId), Q.where('status', Q.notEq('sent')))
        .fetch();
      const photos = rows.flatMap((r) => r.photos);
      await database.write(() => database.batch(...rows.map((r) => r.prepareDestroyPermanently())));
      await refreshStatus();
      return photos;
    },

    refreshStatus,
  };
}

export type SyncEngine = ReturnType<typeof createSyncEngine>;
