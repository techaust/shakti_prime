import { ExpirePackageLabelsInput, PackageLabelsExpiredDto } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { assertEntityInScope } from '../imports/shared';

/**
 * `files.package_label.expire`: the package label files of one company past their days
 * (`WORKSHOP_DEFAULTS.retention.packageLabelDays`) whose bytes the hourly files sweep
 * (`apps/web/src/workers/files/sweep-retired.ts`) deleted from the store, marked deleted through
 * `app.package_labels_gone()`, which holds the same days as a floor; the rows stay for the trail,
 * `ready` as they were, so a print job delivered again never prints a deleted sheet. Any other
 * file named is passed over. The worker's alone (`files.process`). One audit row per file.
 */
export const expirePackageLabels = defineCommand({
  name: 'files.package_label.expire',
  permission: 'files.process',
  minScope: 'entity',
  input: ExpirePackageLabelsInput,
  output: PackageLabelsExpiredDto,
  auditFields: ['deletedAt'],
  auditWhen: 'changed',
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const rows = (await ctx.tx.execute(
      sql`select app.package_labels_gone(${input.entityId}::smallint,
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
