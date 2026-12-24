import { RecordPrintedKeysDto, RecordPrintedKeysInput } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { assertEntityInScope } from '../imports/shared';

/**
 * `files.printed_keys.record`: one company's run over the keys of its printed papers
 * (`apps/web/src/workers/files/sweep-unnamed.ts`), kept as a row of `retention_runs` (job
 * `printed-files-unnamed`) with the keys removed, those the store refused and where it stopped. The
 * keys had no file row, so no file is named. The worker's alone (`files.process`).
 */
export const recordPrintedKeys = defineCommand({
  name: 'files.printed_keys.record',
  permission: 'files.process',
  minScope: 'entity',
  input: RecordPrintedKeysInput,
  output: RecordPrintedKeysDto,
  auditFields: [],
  auditWhen: 'changed',
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    await ctx.tx.execute(
      sql`select app.printed_keys_record(${input.entityId}::smallint, ${input.startedAt}::timestamptz,
                                         ${input.removed}::integer, ${input.failed}::integer,
                                         ${input.resumeKey}::text)`,
    );
    return { removed: input.removed, failed: input.failed };
  },
});
