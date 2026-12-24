import {
  RetiredFileDueDto,
  UnusedFileDueDto,
  type FileDto,
  type FilePurpose,
  type PermissionKey,
  type Principal,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, count, desc, eq, inArray, lt, sql } from 'drizzle-orm';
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
 * At most `limit` photos and signatures of the request's companies kept in `bucket` that no record
 * named and the sweep refused before `before` (`file_unused`), whose bytes are not yet recorded
 * deleted; none of a company under a legal hold. Through `app.unused_files_due()` (`files.process`,
 * the worker's).
 */
export async function unusedFilesDue(
  ctx: Pick<RequestContext, 'tx'>,
  bucket: string,
  before: Date,
  limit: number,
): Promise<UnusedFileDueDto[]> {
  const rows = await ctx.tx.execute(sql`
    select file_id as "fileId", entity_id as "entityId", bucket, key, original_key as "originalKey"
      from app.unused_files_due(${bucket}::text, ${before.toISOString()}::timestamptz,
                                ${limit}::integer)`);
  return rows.map((row) => UnusedFileDueDto.parse(row));
}

/**
 * Of the keys found under one company's folders of printed papers in the store, those no file row
 * names, whatever its state (`app.printed_keys_unnamed()`): none under a legal hold, and never a key
 * of another folder or shape.
 */
export async function printedKeysUnnamed(
  ctx: Pick<RequestContext, 'tx'>,
  entityId: number,
  bucket: string,
  keys: readonly string[],
): Promise<Set<string>> {
  if (keys.length === 0) return new Set();
  // The keys travel as one JSON array, so no key's characters can change the statement.
  const rows = (await ctx.tx.execute(sql`
    select k from app.printed_keys_unnamed(
                    ${entityId}::smallint, ${bucket}::text,
                    array(select pg_catalog.jsonb_array_elements_text(${JSON.stringify(keys)}::jsonb))) as k`)) as unknown as {
    k: string;
  }[];
  return new Set(rows.map((row) => row.k));
}

/** The key a company's next look at its printed papers goes on after; null from the first folder. */
export async function printedKeysResume(
  ctx: Pick<RequestContext, 'tx'>,
  entityId: number,
): Promise<string | null> {
  const [row] = (await ctx.tx.execute(
    sql`select app.printed_keys_resume(${entityId}::smallint) as key`,
  )) as unknown as { key: string | null }[];
  return row?.key ?? null;
}
