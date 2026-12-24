import {
  RecordUnusedFilesDeletedInput,
  RetireUnusedFilesDto,
  RetireUnusedFilesInput,
  UNUSED_FILES_EXAMINED,
  UnusedFilesDeletedDto,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { assertEntityInScope } from '../imports/shared';
import { fireUpload } from './shared';

/**
 * The photos and signatures a person took for a record that no record names
 * (`TAKEN_FOR_A_RECORD_PURPOSES`), dropped by the hourly files sweep
 * (`apps/web/src/workers/files/sweep-unnamed.ts`) `WORKSHOP_DEFAULTS.retention.unusedFileDays` after
 * they came. Two steps, so a record that comes late is refused and never names bytes that are going:
 * the file is refused first, and its bytes go at a later run. The worker's alone (`files.process`).
 */

/**
 * `files.unused.retire`: one step of the pass over a company's files, at most
 * `UNUSED_FILES_EXAMINED`, from where the last step stopped (`app.unused_files_retire()`, which
 * holds the days as a floor, finds the records that name a file, keeps the pass's place and stops
 * under a legal hold). One audit row per file refused.
 */
export const retireUnusedFiles = defineCommand({
  name: 'files.unused.retire',
  permission: 'files.process',
  minScope: 'entity',
  input: RetireUnusedFilesInput,
  output: RetireUnusedFilesDto,
  auditFields: ['fileStatus', 'rejectReason'],
  auditWhen: 'changed',
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const [step] = (await ctx.tx.execute(
      sql`select file_ids, more from app.unused_files_retire(${input.entityId}::smallint,
                                                             ${input.before}::timestamptz,
                                                             ${UNUSED_FILES_EXAMINED}::integer)`,
    )) as unknown as { file_ids: string[]; more: boolean }[];
    const fileIds = step?.file_ids ?? [];
    for (const fileId of fileIds) {
      fireUpload(ctx, { state: 'ready', storedMatches: null }, 'retire');
      ctx.audit({
        aggregateType: 'file',
        aggregateId: fileId,
        entityId: input.entityId,
        before: { fileStatus: 'ready' },
        after: { fileStatus: 'rejected', rejectReason: 'file_unused' },
      });
    }
    return { retired: fileIds.length, more: step?.more ?? false };
  },
});

/**
 * `files.unused.record_deleted`: the refused files of one company whose bytes the sweep deleted from
 * the store, marked deleted through `app.unused_files_gone()`; the rows stay for the trail. Any
 * other file named is passed over. One audit row per file.
 */
export const recordUnusedFilesDeleted = defineCommand({
  name: 'files.unused.record_deleted',
  permission: 'files.process',
  minScope: 'entity',
  input: RecordUnusedFilesDeletedInput,
  output: UnusedFilesDeletedDto,
  auditFields: ['deletedAt'],
  auditWhen: 'changed',
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const rows = (await ctx.tx.execute(
      sql`select app.unused_files_gone(${input.entityId}::smallint,
                                       ${`{${input.fileIds.join(',')}}`}::uuid[],
                                       ${input.before}::timestamptz) as file_id`,
    )) as unknown as { file_id: string }[];
    for (const row of rows) {
      ctx.audit({
        aggregateType: 'file',
        aggregateId: row.file_id,
        entityId: input.entityId,
        before: { deletedAt: null },
        after: { deletedAt: ctx.now.toISOString() },
      });
    }
    return { deleted: rows.length };
  },
});
