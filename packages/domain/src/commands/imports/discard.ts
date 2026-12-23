import { DiscardImportJobInput, ImportJobDto } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { checkPermission } from '../../command/run-command';
import { transition } from '../../state-machines/define-machine';
import { importJobMachine } from '../../state-machines/machines/import-job';
import {
  assertEntityInScope,
  assertGroupImport,
  assertInstalledBaseImport,
  assertItemImport,
  assertVendorImport,
  implementedKind,
  jobState,
  loadJob,
  toImportJobDto,
} from './shared';

/**
 * What the kind asks of the person beside `imports.write`: whoever may bring a file of the kind in
 * may throw one away, and nobody else, as every other step of an import asks.
 */
async function assertKindRights(
  ctx: CommandContext,
  kind: ReturnType<typeof implementedKind>,
): Promise<void> {
  if (kind === 'pin_codes') await assertGroupImport(ctx);
  if (kind === 'items') await assertItemImport(ctx);
  if (kind === 'vendors') assertVendorImport(ctx.principal);
  if (kind === 'installed_base') assertInstalledBaseImport(ctx.principal);
  if (kind === 'opening_stock') {
    checkPermission(ctx.principal, 'finance.cost.read', 'entity');
    checkPermission(ctx.principal, 'inventory.stock.adjust', 'entity');
  }
}

/**
 * `imports.job.discard` (vs-buying, audit P32): an import nothing was added from yet is thrown
 * away, so a wrong file with people's numbers does not wait for the purge.
 *
 * - **Who:** any person who may bring in a file of that kind for that company, whoever started
 *   the import, as they may already go on with it. A person only, never an agent.
 * - **When:** from `uploaded`, `mapped` or `previewed`. The job's row is held first, as mapping,
 *   checking and adding hold it, so the two take turns: a check that runs now ends before the job is
 *   thrown away, and one asked for after finds it gone. Once adding has begun it is refused, and
 *   what was added is taken back by undoing the import.
 * - **What goes:** `app.discard_import_job()` clears what every row said, what it was read as and
 *   whom it resembled, in this transaction, and marks the job purged. The file's bytes are deleted by
 *   the next hourly import purge, as for every import that has ended. The job, its counts and each
 *   row's state and reasons stay for the trail.
 *
 * A job that names other companies in its rows is thrown away from its own: nothing was written in
 * them. The audit row and the event carry the counts, never a cell of the file.
 */
export const discardImportJob = defineCommand({
  name: 'imports.job.discard',
  permission: 'imports.write',
  minScope: 'entity',
  peopleOnly: true,
  input: DiscardImportJobInput,
  output: ImportJobDto,
  auditFields: ['state', 'clearedRows'],
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const { job } = await loadJob(ctx.tx, input.entityId, input.jobId, true);
    const kind = implementedKind(job);
    await assertKindRights(ctx, kind);
    const before = jobState(job);
    transition(importJobMachine, { state: before }, 'discard', {
      actor: { kind: 'principal', principal: ctx.principal },
      now: ctx.now,
      params: {},
    });
    const [answer] = (await ctx.tx.execute(
      sql`select app.discard_import_job(${input.entityId}::smallint, ${job.id}::uuid) as rows`,
    )) as unknown as { rows: number }[];
    const clearedRows = answer?.rows ?? 0;
    ctx.audit({
      aggregateType: 'import_job',
      aggregateId: job.id,
      entityId: input.entityId,
      before: { state: before },
      after: { state: 'discarded', clearedRows },
    });
    ctx.emit({
      type: 'imports.job.discarded',
      entityId: input.entityId,
      aggregateType: 'import_job',
      aggregateId: job.id,
      payload: { kind, clearedRows },
    });
    return toImportJobDto(await loadJob(ctx.tx, input.entityId, input.jobId));
  },
});
