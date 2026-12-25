import {
  CheckStoredRoundInput,
  DeleteUnheldFileInput,
  DomainError,
  RecordStoredRoundInput,
  ReleaseStoredRoundInput,
  StoredRoundCheckedDto,
  StoredRoundRecordedDto,
  StoredRoundReleasedDto,
  UnheldFileDeletedDto,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { assertConfigScope } from '../crm/config-scope';
import { assertEntityInScope } from '../imports/shared';

/*
 * The round of stored files (docs/05-database.md §7), run by the hourly files sweep as the worker
 * principal: `apps/web/src/workers/files/stored-round.ts` lists the store and asks how each key
 * stands; these write. The last is an Executive's.
 */

/**
 * `files.round.check`: before each step of a round, whether this database is still the one that
 * counted the store's files last (`app.stored_round_check()`). One put back from a copy knows
 * nothing of what was stored since, so it stops the rounds, once, until `files.round.release`.
 */
export const checkStoredRound = defineCommand({
  name: 'files.round.check',
  permission: 'files.process',
  minScope: 'all',
  input: CheckStoredRoundInput,
  output: StoredRoundCheckedDto,
  auditFields: [],
  auditWhen: 'changed',
  async handler(ctx, input) {
    const [row] = (await ctx.tx.execute(sql`
      select stopped, round from app.stored_round_check(${input.bucket}::text, ${input.storeRound}::integer)`)) as unknown as StoredRoundCheckedDto[];
    if (row === undefined)
      throw new DomainError('internal', 'the check of a round answered nothing');
    return StoredRoundCheckedDto.parse(row);
  },
});

/**
 * `files.round.record`: one step of the round as a run of the retention jobs
 * (`app.stored_round_record()`): the bucket, the last key it handled, and the round's counts so far
 * by kind of file. It belongs to no company, so nothing is audited; each deletion has its own row.
 * A whole round that met more files with no record than it may take stops the next ones.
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
    const [row] = (await ctx.tx.execute(sql`
      select stopped, round, files::text from app.stored_round_record(${input.bucket}::text, ${input.startedAt}::timestamptz,
                                     ${input.resumeKey}::text, ${JSON.stringify(input.counts)}::jsonb,
                                     ${input.deleted}::integer, ${input.refused}::integer,
                                     ${input.owned}::boolean)`)) as unknown as {
      stopped: string | null;
      round: number | null;
      files: string | null;
    }[];
    return StoredRoundRecordedDto.parse({
      finished: input.resumeKey === null,
      round: row?.round ?? null,
      stopped: row?.stopped ?? null,
      files: row?.files == null ? null : Number(row.files),
    });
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

/**
 * `files.round.release`: an Executive lets the round of stored files go on after a stop, for the
 * number of files they were shown and no other, with a reason. From then on those files are deleted
 * for good, each on the trail of its own; the next whole round is held to the usual few again.
 */
export const releaseStoredRound = defineCommand({
  name: 'files.round.release',
  permission: 'admin.integrations.write',
  minScope: 'all',
  peopleOnly: true,
  input: ReleaseStoredRoundInput,
  output: StoredRoundReleasedDto,
  auditFields: ['files', 'reason'],
  async handler(ctx, input) {
    // The round goes through every company's files, so its word is for every company.
    await assertConfigScope(ctx, null);
    const [row] = (await ctx.tx.execute(sql`
      select app.release_stored_round(${input.stopId}::uuid, ${input.files}::bigint) as released`)) as unknown as {
      released: boolean;
    }[];
    if (row?.released !== true) {
      throw new DomainError('conflict', 'the stop is over, or its count has changed', {
        reason: 'stored_files_count_changed',
      });
    }
    ctx.audit({
      aggregateType: 'stored_files_stop',
      aggregateId: input.stopId,
      entityId: null,
      after: { files: input.files, reason: input.reason },
    });
    return { stopId: input.stopId };
  },
});
