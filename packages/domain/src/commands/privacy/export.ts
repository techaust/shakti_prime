import {
  DomainError,
  EXPORT_CONTENT_TYPE,
  ExpirePrivacyExportsInput,
  PrivacyExportRecordedDto,
  PrivacyExportsExpiredDto,
  RecordPrivacyExportInput,
  type PrivacyExportCounts,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { eq, sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { PrivacyExportRecordsSchema, type PrivacyExportRecords } from '../../privacy/export';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { assertBytesStored } from '../../files/row-first';
import { writeFile } from '../files/shared';
import { assertEntityInScope } from '../imports/shared';
import { assertNotBeingDeleted } from '../files/stored-bytes';

/** The content type of an export, a ZIP archive. */
export const PRIVACY_EXPORT_CONTENT_TYPE = EXPORT_CONTENT_TYPE;

/** Where an export's bytes are stored: `<company>/privacy_export/<file id>.zip`. */
export function privacyExportKey(entityId: number, fileId: string): string {
  return `${String(entityId)}/privacy_export/${fileId}.zip`;
}

/**
 * The records of the person an access request is about, for the export of the file named
 * (`app.privacy_export_records()`, which only the worker principal may call, holding
 * `privacy.export.build`): undefined when the request no longer wants that export (answered,
 * refused, or an export asked for again since).
 */
export async function privacyExportRecords(
  ctx: Pick<RequestContext, 'tx'>,
  entityId: number,
  requestId: string,
  fileId: string,
): Promise<PrivacyExportRecords | undefined> {
  const rows = (await ctx.tx.execute(
    sql`select app.privacy_export_records(${entityId}::smallint, ${requestId}::uuid, ${fileId}::uuid) as records`,
  )) as unknown as { records: unknown }[];
  const answered = rows[0]?.records as
    (Record<string, unknown> & { leftOut?: boolean }) | null | undefined;
  if (answered === null || answered === undefined) return undefined;
  const { leftOut = false, ...records } = answered;
  return { ...PrivacyExportRecordsSchema.parse(records), leftOut };
}

function totalRows(counts: PrivacyExportCounts): number {
  return Object.values(counts).reduce((sum, n) => sum + n, 0);
}

/**
 * `privacy.export.record` (DP1, point 2): the worker stored a request's export under its own key
 * and records it as a ready `privacy_export` file, then on the request with when it expires
 * (`WORKSHOP_DEFAULTS.privacy.exportExpiryDays` after now, a named default pending legal advice)
 * and the rows of each part, through `app.attach_privacy_export()`. A file already recorded is
 * answered as it stands, so a delivery that runs again changes nothing; a request that no longer
 * wants the file keeps the file unattached, which nobody can open. One audit row records the rows
 * and the parts written (the rows of each part stay on the request), never a value.
 */
export const recordPrivacyExport = defineCommand({
  name: 'privacy.export.record',
  permission: 'privacy.export.build',
  minScope: 'entity',
  input: RecordPrivacyExportInput,
  output: PrivacyExportRecordedDto,
  // Each part's rows under a key the audit redaction does not read as personal: as the input
  // names them, a part called `phones` would be recorded as stars (DP1's review R3, taken in DP1b).
  auditInput: ({ counts, ...rest }) => ({
    ...rest,
    partRows: Object.entries(counts).map(([part, rows]) => ({ part, rows })),
  }),
  auditFields: ['exportRows', 'exportParts', 'exportExpiresAt', 'exportAttached'],
  unmaskedFields: [
    // The stored archive's SHA-256 in hexadecimal, as the store holds it.
    'sha256',
  ],
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const key = privacyExportKey(input.entityId, input.fileId);
    if (input.key !== key) {
      throw new DomainError('validation_failed', 'an export is stored under its own key', {
        reason: 'file_upload_mismatch',
      });
    }
    const f = schema.files;
    const [existing] = await ctx.tx
      .select()
      .from(f)
      .where(eq(f.id, input.fileId))
      .limit(1)
      .for('update');
    if (existing === undefined) {
      await ctx.tx.insert(f).values({
        id: input.fileId,
        entityId: input.entityId,
        purpose: 'privacy_export',
        bucket: input.bucket,
        key,
        name: input.name,
        contentType: PRIVACY_EXPORT_CONTENT_TYPE,
        size: input.size,
        sha256: input.sha256,
        status: 'ready',
        scanResult: { scanner: 'none', sanitising: 'rendered' },
        createdBy: ctx.principal.id,
      });
    } else if (
      existing.entityId !== input.entityId ||
      existing.purpose !== 'privacy_export' ||
      existing.key !== key ||
      existing.deletedAt !== null ||
      (existing.status !== 'ready' && existing.status !== 'pending')
    ) {
      throw new DomainError('conflict', `file ${input.fileId} is another file`, {
        reason: 'file_upload_mismatch',
      });
    } else if (existing.status === 'pending') {
      // The row reserved before the bytes (`files.file.reserve`).
      assertNotBeingDeleted(ctx, existing);
      await writeFile(ctx, existing, {
        status: 'ready',
        size: input.size,
        sha256: input.sha256,
        scanResult: { scanner: 'none', sanitising: 'rendered' },
      });
    }
    if (existing?.status !== 'ready') await assertBytesStored(ctx, input);
    const expiresAt = new Date(
      ctx.now.getTime() + WORKSHOP_DEFAULTS.privacy.exportExpiryDays * 24 * 60 * 60 * 1000,
    );
    const rows = (await ctx.tx.execute(
      sql`select app.attach_privacy_export(${input.entityId}::smallint, ${input.requestId}::uuid,
            ${input.fileId}::uuid, ${expiresAt.toISOString()}::timestamptz,
            ${JSON.stringify(input.counts)}::jsonb) as attached`,
    )) as unknown as { attached: boolean }[];
    const attached = rows[0]?.attached === true;
    const total = totalRows(input.counts);
    ctx.audit({
      aggregateType: 'privacy_request',
      aggregateId: input.requestId,
      entityId: input.entityId,
      after: {
        exportRows: total,
        exportParts: Object.keys(input.counts).length,
        exportExpiresAt: expiresAt.toISOString(),
        exportAttached: attached,
      },
    });
    return {
      requestId: input.requestId,
      fileId: input.fileId,
      rows: total,
      expiresAt: expiresAt.toISOString(),
      attached,
    };
  },
});

/** The companies holding an export no person may open any more (`privacy.export.build:all`). */
export async function expiredPrivacyExportCompanies(
  ctx: Pick<RequestContext, 'tx'>,
): Promise<number[]> {
  const rows = (await ctx.tx.execute(
    sql`select app.expired_privacy_export_entities() as entity_id`,
  )) as unknown as { entity_id: number }[];
  return rows.map((r) => r.entity_id);
}

/**
 * At most `limit` of the company's exports no person may open any more (one whose case let it
 * expire, or that no case names), oldest first, with their keys (`app.due_privacy_exports()`).
 */
export async function duePrivacyExports(
  ctx: Pick<RequestContext, 'tx'>,
  entityId: number,
  limit: number,
): Promise<{ fileId: string; key: string }[]> {
  return (await ctx.tx.execute(
    sql`select file_id as "fileId", key
          from app.due_privacy_exports(${entityId}::smallint, ${limit}::int)`,
  )) as unknown as { fileId: string; key: string }[];
}

/**
 * `privacy.export.expire` (DP1): the hourly files sweep, as the worker principal of one company,
 * marks deleted the company's exports whose bytes the store has deleted, those still due only
 * (`app.expire_privacy_exports()`); a key the store refused is not named and stays due for the
 * next run. One audit row per export; a run that removed nothing writes none.
 */
export const expirePrivacyExports = defineCommand({
  name: 'privacy.export.expire',
  permission: 'privacy.export.build',
  minScope: 'entity',
  input: ExpirePrivacyExportsInput,
  output: PrivacyExportsExpiredDto,
  auditFields: ['deletedAt'],
  auditWhen: 'changed',
  async handler(ctx, input) {
    const entityId = ctx.entityIds.length === 1 ? ctx.entityIds[0] : undefined;
    if (entityId === undefined) {
      throw new DomainError('forbidden', 'the sweep acts for one company at a time', {});
    }
    const rows = (await ctx.tx.execute(
      sql`select file_id as "fileId"
            from app.expire_privacy_exports(${entityId}::smallint, ${`{${input.fileIds.join(',')}}`}::uuid[])`,
    )) as unknown as { fileId: string }[];
    for (const r of rows) {
      ctx.audit({
        aggregateType: 'file',
        aggregateId: r.fileId,
        entityId,
        before: { deletedAt: null },
        after: { deletedAt: ctx.now.toISOString() },
      });
    }
    return { expired: rows.length };
  },
});
