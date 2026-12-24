import {
  DeleteUnheldFileInput,
  DomainError,
  RecordStoredRoundInput,
  StoredRoundRecordedDto,
  UnheldFileDeletedDto,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { assertEntityInScope } from '../imports/shared';

/*
 * The round of stored files (docs/05-database.md §7), run by the hourly files sweep as the worker
 * principal: `apps/web/src/workers/files/stored-round.ts` lists the store and asks how each key
 * stands; these two write.
 */

/**
 * `files.round.record`: one step of the round as a run of the retention jobs
 * (`app.stored_round_record()`): the bucket, the last key it handled, and the round's counts so far
 * by kind of file. It belongs to no company, so nothing is audited; each deletion has its own row.
 */
export const recordStoredRound = defineCommand({
  name: 'files.round.record',
  permission: 'files.process',
  minScope: 'all',
  input: RecordStoredRoundInput,
  output: StoredRoundRecordedDto,
  auditFields: [],
  auditWhen: 'changed',
  async handler(ctx, input) {
    await ctx.tx.execute(sql`
      select app.stored_round_record(${input.bucket}::text, ${input.startedAt}::timestamptz,
                                     ${input.resumeKey}::text, ${JSON.stringify(input.counts)}::jsonb,
                                     ${input.deleted}::integer, ${input.refused}::integer)`);
    return { finished: input.resumeKey === null };
  },
});

/** The id and the kind a key names; the definer has checked its form. */
const KEY_PARTS = /^[0-9]+\/([a-z_]+)\/([0-9a-f-]{36})/;

/**
 * `files.unheld.delete`: deletes what lies under one key no row holds. `app.stored_key_unheld()` asks
 * for the rows once more, in this transaction and under the key's lock, which whoever writes a
 * file's row takes too: a row written since saves its bytes, and one written from here on waits
 * until they are gone. It also refuses a key younger than two days, of another company, or in a
 * bucket whose rounds are not trusted. The audit row names the file's id and kind, never the key.
 */
export const deleteUnheldFile = defineCommand({
  name: 'files.unheld.delete',
  permission: 'files.process',
  minScope: 'entity',
  input: DeleteUnheldFileInput,
  output: UnheldFileDeletedDto,
  auditFields: ['purpose', 'deletedAt'],
  auditWhen: 'changed',
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const store = ctx.fileStore;
    if (store?.bucket !== input.bucket) {
      throw new DomainError('internal', 'bytes are deleted only with their store at hand');
    }
    const [row] = (await ctx.tx.execute(sql`
      select app.stored_key_unheld(${input.entityId}::smallint, ${input.bucket}::text, ${input.key}::text,
                                   ${input.storedAt}::timestamptz) as unheld`)) as unknown as {
      unheld: boolean | null;
    }[];
    if (row?.unheld !== true) return { deleted: false };
    await store.delete(input.key);
    const parts = KEY_PARTS.exec(input.key);
    if (parts?.[1] !== undefined && parts[2] !== undefined) {
      ctx.audit({
        aggregateType: 'file',
        aggregateId: parts[2],
        entityId: input.entityId,
        after: { purpose: parts[1], deletedAt: ctx.now.toISOString() },
      });
    }
    return { deleted: true };
  },
});
