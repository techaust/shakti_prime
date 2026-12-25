import {
  DomainError,
  DropFileBytesDto,
  DropFileBytesInput,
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
import { namedKeys, storedKeysOf } from '../../files/stored-keys';
import { assertEntityInScope } from '../imports/shared';
import { scanResultOf, type FileRow } from './shared';

/*
 * The rows and the bytes of what the platform stores (docs/04-architecture.md §9), by the worker
 * principal (`files.process`). None is an upload: the machine of uploads starts with a person's
 * file and its checks, and these have neither.
 */

/** Whether the row holds no bytes for good or for use: waiting for them, refused or deleted. */
export function holdsNoBytes(row: Pick<FileRow, 'status' | 'deletedAt' | 'scanResult'>): boolean {
  if (row.deletedAt !== null || row.status === 'pending') return true;
  // A replaced file is the sweep of replaced files' own (`files.document.record_deleted`).
  return row.status === 'rejected' && scanResultOf(row).rejectReason !== 'file_replaced';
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
    const f = schema.files;
    await ctx.tx
      .update(f)
      .set({
        status: 'pending',
        scanResult: sql`jsonb_strip_nulls(jsonb_build_object('erasureSeen', ${erasureSeen ?? null}::text))
                        || (coalesce(${f.scanResult}, '{}'::jsonb) - 'rejectReason')
                        || jsonb_build_object('reservedAt', now())`,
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

/**
 * `files.file.drop_bytes`: deletes the bytes stored for a file whose row does not hold them, while
 * the row is held. A run whose record failed, the sweep of abandoned uploads and the retry of a
 * deletion the store refused all come through here, so none deletes bytes another run is just
 * recording: that run waits for the row, then finds the bytes gone and stores them again.
 * - A row that holds its bytes keeps them; an upload its checked copy replaced goes all the same.
 * - `forGood` also refuses a `pending` file, for an id no later try uses.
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
      for (const key of namedKeys(file)) if (key !== row.key) await store.delete(key);
      return { fileId: input.fileId, dropped: true };
    }
    const none = holdsNoBytes(row);
    // Once ready, only the checked copy is the file's: its upload and its pages are left-overs.
    if (!none && (row.status !== 'ready' || file.originalKey === undefined)) {
      return { fileId: input.fileId, dropped: false };
    }
    for (const key of await storedKeysOf(store, file)) {
      if (none || key !== row.key) await store.delete(key);
    }
    const refuse = input.forGood && row.status === 'pending' && row.deletedAt === null;
    const marked = none && scanResultOf(row).erasureSeen !== undefined;
    if (refuse || marked || row.deleteRefusedSince !== null) {
      await ctx.tx
        .update(f)
        .set({
          deleteRefusedSince: null,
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
        ),
      )
      .returning({ id: f.id });
    return { marked: rows.length };
  },
});
