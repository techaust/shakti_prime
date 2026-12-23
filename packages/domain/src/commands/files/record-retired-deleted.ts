import { RecordRetiredFilesDeletedInput, RetiredFilesDeletedDto } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { assertEntityInScope } from '../imports/shared';

/**
 * `files.document.record_deleted`: the files of one company a newer one replaced
 * (`files.document.retire`) whose bytes the hourly files sweep
 * (`apps/web/src/workers/files/sweep-retired.ts`) deleted from the store, marked deleted through
 * `app.retired_files_gone()`; the rows stay for the trail. Only a file retired before the sweep's
 * cut-off and not recorded before is marked; any other id is passed over. The worker's alone
 * (`files.process`). One audit row per file.
 */
export const recordRetiredFilesDeleted = defineCommand({
  name: 'files.document.record_deleted',
  permission: 'files.process',
  minScope: 'entity',
  input: RecordRetiredFilesDeletedInput,
  output: RetiredFilesDeletedDto,
  auditFields: ['deletedAt'],
  auditWhen: 'changed',
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const rows = (await ctx.tx.execute(
      sql`select app.retired_files_gone(${input.entityId}::smallint,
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
