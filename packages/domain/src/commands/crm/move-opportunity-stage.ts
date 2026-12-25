import {
  DomainError,
  LeadStageAsRead,
  MoveOpportunityStageInput,
  OpportunityDto,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, isNull } from 'drizzle-orm';
import { assertAsRead } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import {
  auditOpportunity,
  fire,
  lastLeadChange,
  recordLeadActivity,
  lockOpportunity,
  opportunityRecord,
  requireEntity,
  shareLockStage,
  toOpportunityDto,
  writeOpportunity,
} from './opportunity-shared';

/** The stage whose arrival hands the lead to a Lead Converter (TEL-02). */
const HANDOVER_STAGE = 'qualified';

/** The stage a lead must reach, or pass, to be kept by the retention rule. */
const QUALIFIED_STAGE = 'qualified';

/**
 * `crm.opportunity.stage.move` (design §7.2): an open lead moves to another open stage of its own
 * pipeline once the current stage's exit rules are met. Won and lost stages are reached through
 * `crm.opportunity.win` and `crm.opportunity.lose`. Arriving at `qualified` asks for the handover
 * in the event; the handover worker (weighted round-robin over Lead Converters) arrives with the
 * tele-calling module in Phase 1. The target stage is held `for share` until the move commits
 * (`app.share_lock_stage()`), so it cannot be archived under the move: an archive already under
 * way finishes first and the move then finds no live stage. A lead that a colleague moved on since
 * the page was read (`seen`) is not sent back by an older one.
 */
export const moveOpportunityStage = defineCommand({
  name: 'crm.opportunity.stage.move',
  permission: 'crm.lead.write',
  minScope: 'own',
  input: MoveOpportunityStageInput,
  output: OpportunityDto,
  auditFields: ['handover'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const row = await lockOpportunity(ctx, input);
    if (input.seen !== undefined) {
      await assertAsRead(ctx, {
        seen: input.seen,
        now: { stageId: row.stageId },
        dto: LeadStageAsRead,
        by: await lastLeadChange(ctx, row, 'stage_moved'),
      });
    }
    const record = await opportunityRecord(ctx, row);

    // Locked before it is read, so the read below sees an archive that committed meanwhile.
    await shareLockStage(ctx.tx, input.stageId);
    const ps = schema.pipelineStages;
    const [target] = await ctx.tx
      .select({
        id: ps.id,
        pipelineId: ps.pipelineId,
        key: ps.key,
        kind: ps.kind,
        position: ps.position,
      })
      .from(ps)
      .where(and(eq(ps.id, input.stageId), isNull(ps.archivedAt)))
      .limit(1);
    const result = fire(ctx, record, 'stage.move', {
      targetStage: target ? { id: target.id, pipelineId: target.pipelineId } : null,
    });
    // The guard refuses a missing stage; this narrows the type.
    if (!target) throw new DomainError('internal', 'stage guard passed without a stage');
    if (target.kind !== 'open') {
      throw new DomainError('validation_failed', 'a closing stage is reached by win or lose', {
        reason: 'stage_not_open',
      });
    }

    const handover =
      target.key === HANDOVER_STAGE &&
      result.effects.some((effect) => effect.key === 'handover_if_qualified');
    await recordLeadActivity(ctx, row, 'stage_moved', {
      fromStageId: row.stageId,
      toStageId: target.id,
      toStageKey: target.key,
    });
    // Reaching Qualified or a later open stage is recorded once, when it happens, and never
    // cleared: the retention rule keeps a lead that got that far (BLUEPRINT §7.9), and the fact
    // must not change when a stage is later archived or the stages reordered.
    const qualifiedAt =
      row.qualifiedAt === null && (await reachesQualified(ctx, target)) ? ctx.now : undefined;
    const updated = await writeOpportunity(ctx, row, {
      stageId: target.id,
      ...(qualifiedAt === undefined ? {} : { qualifiedAt }),
    });
    auditOpportunity(ctx, row, { stageId: row.stageId }, { stageId: target.id, handover });
    ctx.emit({
      type: 'crm.opportunity.stage_moved',
      entityId: row.entityId,
      aggregateType: 'opportunity',
      aggregateId: row.id,
      payload: { fromStageId: row.stageId, toStageId: target.id, toStageKey: target.key, handover },
    });
    return toOpportunityDto(updated);
  },
});

/** Whether an open stage is the pipeline's live Qualified stage or comes after it. */
async function reachesQualified(
  ctx: CommandContext,
  target: { pipelineId: string; position: number },
): Promise<boolean> {
  const ps = schema.pipelineStages;
  const [qualified] = await ctx.tx
    .select({ position: ps.position })
    .from(ps)
    .where(
      and(eq(ps.pipelineId, target.pipelineId), eq(ps.key, QUALIFIED_STAGE), isNull(ps.archivedAt)),
    )
    .limit(1);
  return qualified !== undefined && target.position >= qualified.position;
}
