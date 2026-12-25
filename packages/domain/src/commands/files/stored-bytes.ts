import {
  DomainError,
  DropFileBytesDto,
  DropFileBytesInput,
  FILES_WITH_OWN_SWEEP,
  RecordRefusedFilesInput,
  RefusedFilesRecordedDto,
  ReserveFileDto,
  ReserveFileInput,
  type FileReservation,
  type ReservedFilePurpose,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { EXTENSIONS } from '../../files/limits';
import { assertBytesStored } from '../../files/row-first';
import { namedKeys, storedKeysOf } from '../../files/stored-keys';
import { assertEntityInScope } from '../imports/shared';
import { scanResultOf, type FileRow } from './shared';

/*
 * The rows and the bytes of what the platform stores (docs/04-architecture.md §9), by the worker
 * principal (`files.process`). None is an upload: the machine of uploads starts with a person's
 * file and its checks, and these have neither.
 */

/** Refused files with a sweep of their own: a replaced one, and a photo no record used in time. */
const OWN_SWEEP: ReadonlySet<string | undefined> = new Set(FILES_WITH_OWN_SWEEP);

/** Whether the row holds no bytes for good or for use: waiting for them, refused or deleted. */
export function holdsNoBytes(row: Pick<FileRow, 'status' | 'deletedAt' | 'scanResult'>): boolean {
  if (row.deletedAt !== null || row.status === 'pending') return true;
  return row.status === 'rejected' && !OWN_SWEEP.has(scanResultOf(row).rejectReason);
}

/** How long the store may still carry out a deletion it did not answer in time. */
const STILL_DELETING_MS = 60_000;

/**
 * Refuses to go on with a file the store did not answer a deletion of just now: it may still carry
 * it out, over bytes stored since. The next delivery comes after that.
 */
export function assertNotBeingDeleted(ctx: CommandContext, row: FileRow): void {
  if (
    row.deleteRefusedSince !== null &&
    ctx.now.getTime() - row.deleteRefusedSince.getTime() < STILL_DELETING_MS
  ) {
    throw new DomainError('integration_unavailable', `file ${row.id} may still be deleted`);
  }
}

/**
 * Holds the reserved row of a file whose record needs other rows too, and asks the store for its
 * bytes before any of those is held: a customer, a chat or a call must not wait for a slow store.
 * Answers false where no row was reserved; the command then asks after it wrote one.
 */
export async function reservedBytesStored(
  ctx: CommandContext,
  file: { fileId: string; bucket: string; key: string; size: number; sha256: string },
): Promise<boolean> {
  const f = schema.files;
  const [row] = await ctx.tx.select().from(f).where(eq(f.id, file.fileId)).limit(1).for('update');
  if (row?.status !== 'pending') return false;
  assertNotBeingDeleted(ctx, row);
  await assertBytesStored(ctx, file);
  return true;
}

/** A row the sweep of abandoned uploads refused because its bytes were never recorded. */
export function isAbandoned(row: Pick<FileRow, 'status' | 'deletedAt' | 'scanResult'>): boolean {
  return (
    row.status === 'rejected' &&
    row.deletedAt === null &&
    scanResultOf(row).rejectReason === 'file_upload_abandoned'
  );
}

/**
 * Holds a file reserved before and says what stands. A `pending` row is reserved again from now,
 * so the sweep of abandoned uploads counts its day from the latest try; and so is one that sweep
 * refused, when a later try may still store it (`again`): a paper whose id is worked out from its
 * record would otherwise never be stored. `erasureSeen` is written only where none stands: the mark
 * is of the bytes that may lie there already, and goes with them (`files.file.drop_bytes`).
 */
export async function reserveAgain(
  ctx: CommandContext,
  existing: FileRow,
  again: boolean,
  erasureSeen?: string,
): Promise<FileReservation> {
  if (existing.deletedAt !== null) return existing.status === 'ready' ? 'recorded' : 'refused';
  if (existing.status === 'pending' || (again && isAbandoned(existing))) {
    assertNotBeingDeleted(ctx, existing);
    const f = schema.files;
    await ctx.tx
      .update(f)
      .set({
        status: 'pending',
        scanResult: sql`jsonb_strip_nulls(jsonb_build_object('erasureSeen', ${erasureSeen ?? null}::text))
                        || (coalesce(${f.scanResult}, '{}'::jsonb) - 'rejectReason')
                        || jsonb_build_object('reservedAt', now())`,
        // Whatever the store refused to delete before, the file is on its way again.
        deleteRefusedSince: null,
        updatedBy: ctx.principal.id,
      })
      .where(eq(f.id, existing.id));
    return 'reserved';
  }
  return existing.status === 'rejected' ? 'refused' : 'recorded';
}

/** `<company>/<purpose>/<file id>.<extension>`, as every file of the platform's own is stored. */
function reservedKey(input: ReserveFileInput): string | undefined {
  const { contentType } = input;
  const extension = contentType === 'application/zip' ? 'zip' : EXTENSIONS[contentType];
  return `${String(input.entityId)}/${input.purpose}/${input.fileId}.${extension}`;
}

/** Whether a purpose's content type is one it may have. */
function mayBe(purpose: ReservedFilePurpose, contentType: string): boolean {
  switch (purpose) {
    case 'privacy_export':
      return contentType === 'application/zip';
    case 'call_recording':
      return contentType === 'audio/mpeg' || contentType === 'audio/wav';
    case 'whatsapp_media':
      return /^(?:image|audio|video)\/|^application\/pdf$/.test(contentType);
  }
}

/**
 * `files.file.reserve`: the row of a file the worker is about to store, `pending`, before its
 * bytes, so that no stored bytes are ever without one. Nobody can open it until the command that
 * records it makes it ready. A file already reserved, recorded or refused changes nothing but the
 * day the sweep of abandoned uploads counts from (`reserveAgain`), and the answer says which.
 */
export const reserveFile = defineCommand({
  name: 'files.file.reserve',
  permission: 'files.process',
  minScope: 'entity',
  input: ReserveFileInput,
  output: ReserveFileDto,
  auditFields: ['fileStatus', 'purpose', 'contentType', 'size'],
  auditWhen: 'changed',
  unmaskedFields: [
    // The file's SHA-256 in hexadecimal, as the store will hold it.
    'sha256',
  ],
  // The file's name stays out, as every file's does.
  auditInput: ({ entityId, fileId, purpose, contentType, size }) => ({
    entityId,
    fileId,
    purpose,
    contentType,
    size,
  }),
  async handler(ctx, input): Promise<ReserveFileDto> {
    assertEntityInScope(ctx.entityIds, input.entityId);
    if (!mayBe(input.purpose, input.contentType) || input.key !== reservedKey(input)) {
      throw new DomainError('validation_failed', 'a file is stored under its own key', {
        reason: 'file_upload_mismatch',
      });
    }
    const f = schema.files;
    const [made] = await ctx.tx
      .insert(f)
      .values({
        id: input.fileId,
        entityId: input.entityId,
        purpose: input.purpose,
        bucket: input.bucket,
        key: input.key,
        name: input.name,
        contentType: input.contentType,
        size: input.size,
        sha256: input.sha256,
        status: 'pending',
        createdBy: ctx.principal.id,
      })
      .onConflictDoNothing()
      .returning({ id: f.id });
    if (made !== undefined) {
      ctx.audit({
        aggregateType: 'file',
        aggregateId: input.fileId,
        entityId: input.entityId,
        after: {
          fileStatus: 'pending',
          purpose: input.purpose,
          contentType: input.contentType,
          size: input.size,
        },
      });
      return { fileId: input.fileId, reservation: 'reserved' };
    }
    const [existing] = await ctx.tx
      .select()
      .from(f)
      .where(eq(f.id, input.fileId))
      .limit(1)
      .for('update');
    if (
      existing?.entityId !== input.entityId ||
      existing.purpose !== input.purpose ||
      existing.bucket !== input.bucket ||
      // A checked copy has a key of its own; until then the file is the one reserved.
      ((existing.status === 'pending' || existing.status === 'rejected') &&
        existing.key !== input.key)
    ) {
      throw new DomainError('conflict', `file ${input.fileId} is another file`, {
        reason: 'file_upload_mismatch',
      });
    }
    return { fileId: input.fileId, reservation: await reserveAgain(ctx, existing, true) };
  },
});

/** The longest a deletion holds its row: less than the ten seconds anybody waits for one. */
const DROP_WITHIN_MS = 8_000;

/** Runs calls of the store one after the other, and ends them all once `ms` have gone by. */
function holdingFor(ms: number): <T>(call: () => Promise<T>) => Promise<T> {
  const until = performance.now() + ms;
  return async (call) => {
    let timer: NodeJS.Timeout | undefined;
    const over = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => {
          reject(new DomainError('integration_unavailable', 'the store took too long to delete'));
        },
        Math.max(until - performance.now(), 0),
      );
    });
    try {
      if (performance.now() >= until) return await over;
      return await Promise.race([call(), over]);
    } finally {
      clearTimeout(timer);
    }
  };
}

/**
 * `files.file.drop_bytes`: deletes the bytes stored for a file whose row does not hold them, while
 * the row is held. A run whose record failed, the sweep of abandoned uploads and the retry of a
 * deletion the store refused all come through here, so none deletes bytes another run is just
 * recording: that run waits for the row, then finds the bytes gone and stores them again.
 * - The row is held for `DROP_WITHIN_MS` at most, whatever the store does, so nobody who wants it
 *   (an erasure of its customer) is refused for waiting; what is left goes the next time.
 * - A row that holds its bytes keeps them; an upload its checked copy replaced goes all the same.
 * - `forGood` also refuses a `pending` file, for an id no later try uses, and marks it: an upload
 *   that lands after its limit is found by the mark, and goes with the next hour's sweep.
 * - `checkedCopy` is of an upload in its checks: the copy an earlier delivery stored and never
 *   recorded goes, so this one can store its own, and the upload stays.
 * The store's refusal fails the command, and nothing is recorded of a deletion that was not made.
 */
export const dropFileBytes = defineCommand({
  name: 'files.file.drop_bytes',
  permission: 'files.process',
  minScope: 'entity',
  input: DropFileBytesInput,
  output: DropFileBytesDto,
  auditFields: ['fileStatus', 'rejectReason'],
  auditWhen: 'changed',
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const store = ctx.fileStore;
    if (store === undefined) {
      throw new DomainError('internal', 'bytes are dropped only with their store at hand');
    }
    const f = schema.files;
    const [row] = await ctx.tx
      .select()
      .from(f)
      .where(eq(f.id, input.fileId))
      .limit(1)
      .for('update');
    if (row?.entityId !== input.entityId || row.bucket !== store.bucket) {
      return { fileId: input.fileId, dropped: false };
    }
    const file = { ...row, originalKey: scanResultOf(row).originalKey };
    if (input.checkedCopy) {
      const checking = row.status === 'scanned' || row.status === 'not_scanned';
      if (!checking || row.deletedAt !== null) return { fileId: input.fileId, dropped: false };
      const within = holdingFor(DROP_WITHIN_MS);
      for (const key of namedKeys(file)) {
        if (key !== row.key) await within(() => store.delete(key));
      }
      return { fileId: input.fileId, dropped: true };
    }
    const none = holdsNoBytes(row);
    // Once ready, only the checked copy is the file's: its upload and its pages are left-overs.
    if (!none && (row.status !== 'ready' || file.originalKey === undefined)) {
      return { fileId: input.fileId, dropped: false };
    }
    const within = holdingFor(DROP_WITHIN_MS);
    for (const key of await within(() => storedKeysOf(store, file))) {
      if (none || key !== row.key) await within(() => store.delete(key));
    }
    const refuse = input.forGood && row.status === 'pending' && row.deletedAt === null;
    const marked = none && scanResultOf(row).erasureSeen !== undefined;
    if (refuse || marked || row.deleteRefusedSince !== null) {
      await ctx.tx
        .update(f)
        .set({
          deleteRefusedSince: refuse ? sql`now()` : null,
          updatedBy: ctx.principal.id,
          ...(marked ? { scanResult: sql`${f.scanResult} - 'erasureSeen'` } : {}),
          ...(refuse
            ? { status: 'rejected', scanResult: { rejectReason: 'file_upload_abandoned' } }
            : {}),
        })
        .where(eq(f.id, row.id));
    }
    if (refuse) {
      ctx.audit({
        aggregateType: 'file',
        aggregateId: row.id,
        entityId: row.entityId,
        before: { fileStatus: row.status },
        after: { fileStatus: 'rejected', rejectReason: 'file_upload_abandoned' },
      });
    }
    return { fileId: input.fileId, dropped: none };
  },
});

/**
 * `files.file.record_refused`: marks the files whose bytes were due and the store would not delete
 * with when that began (`files.delete_refused_since`). A mark that stands is kept, and it goes
 * when the bytes do, so it says for how long the store has refused.
 */
export const recordRefusedFiles = defineCommand({
  name: 'files.file.record_refused',
  permission: 'files.process',
  minScope: 'entity',
  input: RecordRefusedFilesInput,
  output: RefusedFilesRecordedDto,
  auditFields: [],
  auditWhen: 'changed',
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const f = schema.files;
    const rows = await ctx.tx
      .update(f)
      .set({ deleteRefusedSince: sql`now()` })
      .where(
        and(
          eq(f.entityId, input.entityId),
          inArray(f.id, input.fileIds),
          isNull(f.deleteRefusedSince),
          ...(input.waiting ? [eq(f.status, 'pending')] : []),
        ),
      )
      .returning({ id: f.id });
    return { marked: rows.length };
  },
});
