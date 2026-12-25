import {
  FILES_WITH_OWN_SWEEP,
  RefusedFilesDto,
  RetiredFileDueDto,
  type FileDto,
  type FilePurpose,
  type PermissionKey,
  type Principal,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, count, desc, eq, inArray, isNotNull, lt, or, sql } from 'drizzle-orm';
import { AWAITING_CHECKS } from '../../commands/files/recheck-files';
import { scanResultOf, toFileDto, type FileRow } from '../../commands/files/shared';
import { readAcrossCompanies, type CompanyRead } from '../across-companies';

/**
 * A stored file as server code needs it: where its bytes are. Never sent to a browser; the screens
 * get `FileDto`, and a download goes through a signed address made from `key`.
 */
export interface StoredFile {
  id: string;
  entityId: number;
  purpose: FilePurpose;
  bucket: string;
  key: string;
  name: string;
  contentType: string;
  size: number;
  sha256: string;
  status: FileRow['status'];
  /** Who uploaded it, or the worker that made it. */
  createdBy: string;
  /** The upload's own bytes, once the checks replaced or refused them (`ScanResult`). */
  originalKey: string | undefined;
  /** What the checks did to the bytes (`masked` for a vault photo or PDF), once they are done. */
  sanitising?: string | undefined;
  /** The customer sent it as a WhatsApp sticker. */
  sticker?: boolean | undefined;
  /** Pages of a vault PDF the worker has sent the checks on from; absent before the first. */
  maskedPagesSent?: number | undefined;
  /** When the bytes were deleted from the store (an import file its job no longer needs). */
  deletedAt: Date | null;
  /** Why a `rejected` file was refused or retired (`file_replaced`); undefined otherwise. */
  rejectReason?: string | undefined;
}

function toStoredFile(row: FileRow): StoredFile {
  return {
    id: row.id,
    entityId: row.entityId,
    purpose: row.purpose as FilePurpose,
    bucket: row.bucket,
    key: row.key,
    name: row.name,
    contentType: row.contentType,
    size: row.size,
    sha256: row.sha256,
    status: row.status,
    createdBy: row.createdBy,
    originalKey: scanResultOf(row).originalKey,
    sanitising: scanResultOf(row).sanitising,
    sticker: scanResultOf(row).sticker,
    maskedPagesSent: scanResultOf(row).maskedPagesSent,
    deletedAt: row.deletedAt,
    rejectReason: row.status === 'rejected' ? scanResultOf(row).rejectReason : undefined,
  };
}

/** One file the caller may read, for its bytes; undefined when row security hides it. */
export async function getStoredFile(
  ctx: Pick<RequestContext, 'tx'>,
  fileId: string,
): Promise<StoredFile | undefined> {
  const f = schema.files;
  const [row] = await ctx.tx.select().from(f).where(eq(f.id, fileId)).limit(1);
  return row === undefined ? undefined : toStoredFile(row);
}

/**
 * What a file of a customer's papers is read with: its quote, its order's invoice, its chat or its
 * call, each under the lead or the customer.
 */
const PAPERS_READ: readonly PermissionKey[] = ['crm.account.read', 'crm.lead.read', 'finance.read'];

/**
 * The same file for a whole request: a file belongs to one company, so a team reader's is looked for
 * in each (`readAcrossCompanies()`) and the company that holds it answers.
 */
export async function getStoredFileAcross(
  principal: Principal,
  read: CompanyRead,
  fileId: string,
): Promise<StoredFile | undefined> {
  const parts = await readAcrossCompanies(principal, PAPERS_READ, undefined, read, (ctx) =>
    getStoredFile(ctx, fileId),
  );
  return parts.find((file) => file !== undefined);
}

/** One file the caller may read, as the screens see it (the uploader polls its checks). */
export async function getFile(
  ctx: Pick<RequestContext, 'tx'>,
  fileId: string,
): Promise<FileDto | undefined> {
  const f = schema.files;
  const [row] = await ctx.tx.select().from(f).where(eq(f.id, fileId)).limit(1);
  return row === undefined ? undefined : toFileDto(row);
}

/**
 * The newest usable file of each purpose in each company the caller sees: a company's current logo
 * and letterhead (`files_entity_purpose_created_idx`). A newer upload still in its checks, or one
 * the checks refused, leaves the current one in place.
 */
export async function listCompanyFiles(
  ctx: Pick<RequestContext, 'tx'>,
  purposes: readonly FilePurpose[],
): Promise<FileDto[]> {
  if (purposes.length === 0) return [];
  const f = schema.files;
  const rows = await ctx.tx
    .selectDistinctOn([f.entityId, f.purpose])
    .from(f)
    .where(and(inArray(f.purpose, [...purposes]), eq(f.status, 'ready')))
    .orderBy(f.entityId, f.purpose, desc(f.createdAt));
  return rows.map(toFileDto);
}

/**
 * How many files the caller sees that are still waiting for their checks and have not moved for
 * `olderThanMinutes` (Integration health, before `files.file.recheck`).
 */
export async function countFilesAwaitingChecks(
  ctx: Pick<RequestContext, 'tx'>,
  olderThanMinutes = 10,
  now: Date = new Date(),
): Promise<number> {
  const f = schema.files;
  const before = new Date(now.getTime() - olderThanMinutes * 60_000);
  const [row] = await ctx.tx
    .select({ n: count() })
    .from(f)
    .where(and(inArray(f.status, [...AWAITING_CHECKS]), lt(f.updatedAt, before)));
  return row?.n ?? 0;
}

/**
 * The companies holding an upload still pending `olderThanMinutes` after it began, for the sweep
 * of abandoned uploads (`files.upload.sweep`), which then runs in a request for each company
 * alone. Only the worker principal (`files.process` at scope all) may ask
 * (`app.stale_upload_entities()`); the request needs no company of its own.
 */
export async function staleUploadCompanies(
  ctx: Pick<RequestContext, 'tx'>,
  olderThanMinutes: number,
): Promise<number[]> {
  const rows = (await ctx.tx.execute(
    sql`select entity_id from app.stale_upload_entities(${olderThanMinutes}::int) as entity_id`,
  )) as unknown as { entity_id: number }[];
  return rows.map((row) => row.entity_id);
}

/**
 * At most `limit` files of the request's companies kept in `bucket` that a newer one replaced
 * before `before` (`file_replaced`) and whose bytes are not yet recorded deleted, in an order that
 * changes with the hour of `before`; a file whose bytes a live file still uses is left out. Through
 * `app.retired_files_due()` (`files.process`, the worker's): what the hourly files sweep deletes
 * again.
 */
export async function retiredFilesDue(
  ctx: Pick<RequestContext, 'tx'>,
  bucket: string,
  before: Date,
  limit: number,
): Promise<RetiredFileDueDto[]> {
  const rows = await ctx.tx.execute(sql`
    select file_id as "fileId", entity_id as "entityId", bucket, key
      from app.retired_files_due(${bucket}::text, ${before.toISOString()}::timestamptz,
                                 ${limit}::integer)`);
  return rows.map((row) => RetiredFileDueDto.parse(row));
}

/**
 * At most `limit` package label files (`package_label_sheet`) of the request's companies kept in
 * `bucket`, stored before `before` and at least 30 days ago by the database's clock, whose bytes
 * are not yet recorded deleted, in an order that changes with the hour of `before`. Through
 * `app.package_labels_due()` (`files.process`, the worker's): what the hourly files sweep deletes
 * after the replaced files.
 */
export async function packageLabelsDue(
  ctx: Pick<RequestContext, 'tx'>,
  bucket: string,
  before: Date,
  limit: number,
): Promise<RetiredFileDueDto[]> {
  const rows = await ctx.tx.execute(sql`
    select file_id as "fileId", entity_id as "entityId", bucket, key
      from app.package_labels_due(${bucket}::text, ${before.toISOString()}::timestamptz,
                                  ${limit}::integer)`);
  return rows.map((row) => RetiredFileDueDto.parse(row));
}

/**
 * How the customer of a quote stands before the quote is read for its PDF: a digest of what the paper
 * says of them and of every erasure that reached them (`app.quote_erasure_mark()`,
 * `files.process`). The record of the PDF asks again, so an erasure in between is seen.
 */
export async function quoteErasureMark(
  ctx: Pick<RequestContext, 'tx'>,
  entityId: number,
  quoteId: string,
): Promise<string> {
  const [row] = (await ctx.tx.execute(
    sql`select app.quote_erasure_mark(${entityId}::smallint, ${quoteId}::uuid) as mark`,
  )) as unknown as { mark: string }[];
  return row?.mark ?? 'none';
}

/**
 * At most `limit` files of the company in `bucket` marked with bytes that are due and that no sweep
 * of their own covers, in an order that changes with the hour: a file the checks or the sweep of abandoned uploads
 * refused, one whose upload was left behind by its checked copy, and one deleted since, whose mark
 * goes with a last look at its keys. Read as the
 * worker, which `files.process` lets see its company's files.
 */
export async function refusedLeftOvers(
  ctx: Pick<RequestContext, 'tx'>,
  entityId: number,
  bucket: string,
  limit: number,
): Promise<string[]> {
  const f = schema.files;
  const rows = await ctx.tx
    .select({ id: f.id })
    .from(f)
    .where(
      and(
        eq(f.entityId, entityId),
        eq(f.bucket, bucket),
        isNotNull(f.deleteRefusedSince),
        // An erasure's files are its own sweep's (`app.pending_erased_files()`).
        eq(f.bytesPending, false),
        or(
          isNotNull(f.deletedAt),
          eq(f.status, 'pending'),
          and(
            eq(f.status, 'rejected'),
            sql`coalesce(${f.scanResult} ->> 'rejectReason', '') not in (${sql.join(
              FILES_WITH_OWN_SWEEP.map((reason) => sql`${reason}`),
              sql`, `,
            )})`,
          ),
          and(
            eq(f.status, 'ready'),
            sql`${f.scanResult} ->> 'originalKey' is distinct from ${f.key}`,
            sql`${f.scanResult} ->> 'originalKey' is not null`,
          ),
        ),
      ),
    )
    // In an order of each hour's own: what the store keeps for good never stands first for long.
    .orderBy(
      sql`hashtextextended(${f.id}::text, floor(extract(epoch from now()) / 3600)::bigint)`,
      asc(f.id),
    )
    .limit(limit);
  return rows.map((row) => row.id);
}

/**
 * How many files of each company and kind have had bytes due for `REFUSED_TELL_DAYS` days that the
 * store will not let go, in this bucket (`app.files_refused()`, `files.process` across the
 * companies): codes and counts, for the notice of the hourly files sweep.
 */
export async function refusedFiles(
  ctx: Pick<RequestContext, 'tx'>,
  bucket: string,
): Promise<RefusedFilesDto[]> {
  const rows = await ctx.tx.execute(
    sql`select company, kind, files from app.files_refused(${bucket}::text)`,
  );
  return rows.map((row) => RefusedFilesDto.parse(row));
}
