import {
  DomainError,
  PrivacyExportRecordedDto,
  RecordPrivacyExportInput,
  type PrivacyExportCounts,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { eq, sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { PrivacyExportRecordsSchema, type PrivacyExportRecords } from '../../privacy/export';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { assertEntityInScope } from '../imports/shared';

/** The content type of an export, a ZIP archive. */
export const PRIVACY_EXPORT_CONTENT_TYPE = 'application/zip';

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
  const records = rows[0]?.records;
  return records === null || records === undefined
    ? undefined
    : PrivacyExportRecordsSchema.parse(records);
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
      .select({ entityId: f.entityId, purpose: f.purpose, key: f.key, status: f.status })
      .from(f)
      .where(eq(f.id, input.fileId))
      .limit(1);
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
      existing.status !== 'ready'
    ) {
      throw new DomainError('conflict', `file ${input.fileId} is another file`, {
        reason: 'file_upload_mismatch',
      });
    }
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
