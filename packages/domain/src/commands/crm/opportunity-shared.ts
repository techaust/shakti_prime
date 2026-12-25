import {
  DomainError,
  OpportunityDto,
  OpportunityStateSchema,
  type StageKind,
} from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { and, asc, desc, eq, isNull, notInArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { ActivityValue } from '../../activities/activity';
import type { ChangedBy } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import type { Requirement } from '../../command/define-command';
import { holdPersonsTeam } from '../../crm/hold-team';
import { leadSoldSql } from '../../queries/crm/lead-sold';
import { transition, type TransitionResult } from '../../state-machines/define-machine';
import { inboxItemMachine } from '../../state-machines/machines/inbox-item';
import {
  opportunityMachine,
  type OpportunityEvent,
  type OpportunityMachineState,
  type OpportunityParams,
  type OpportunityRecord,
} from '../../state-machines/machines/opportunity';

/**
 * What the six opportunity commands share (docs/03-roadmap-appendix/backend-weeks-3-5.md §7.2): the locked
 * row, the facts the machine's guards read, the one write and the DTO. Every state change goes
 * through `transition()`; a command never sets `state` without it.
 */

export type OpportunityRow = typeof schema.opportunities.$inferSelect;

/** The request must be narrowed to the lead's company, as `crm.lead.create` is. */
export function requireEntity(ctx: Pick<CommandContext, 'entityIds'>, entityId: number): void {
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

/**
 * The lead, locked for this transaction. A lead the caller cannot read, one of another company
 * or an archived one is not found: RLS decides what the caller sees.
 */
export async function lockOpportunity(
  ctx: CommandContext,
  input: { entityId: number; opportunityId: string },
): Promise<OpportunityRow> {
  const o = schema.opportunities;
  const [row] = await ctx.tx
    .select()
    .from(o)
    .where(and(eq(o.id, input.opportunityId), eq(o.entityId, input.entityId), isNull(o.archivedAt)))
    .limit(1)
    .for('update');
  if (!row) {
    throw new DomainError('not_found', `opportunity ${input.opportunityId} is not visible`, {
      reason: 'lead_missing',
    });
  }
  return row;
}

/**
 * The lead, locked, for a command that also sets work for its owner: the owner's team is held first,
 * as a change of team takes it before their leads, so the two never wait on each other. The owner
 * to work for is the one of the row answered. When somebody gives the lead away between the two
 * reads, the new owner's team is not held yet: `crm.task.create` holds it as it sets the work.
 */
export async function lockOpportunityForOwner(
  ctx: CommandContext,
  input: { entityId: number; opportunityId: string },
): Promise<OpportunityRow> {
  const o = schema.opportunities;
  const [lead] = await ctx.tx
    .select({ ownerId: o.ownerId })
    .from(o)
    .where(and(eq(o.id, input.opportunityId), eq(o.entityId, input.entityId)))
    .limit(1);
  if (lead?.ownerId) await holdPersonsTeam(ctx, input.entityId, lead.ownerId);
  return lockOpportunity(ctx, input);
}

/** `stage_exit_rules_json`: `{ "requiredFields": [...] }`; `{}` requires nothing. */
const ExitRules = z.object({ requiredFields: z.array(z.string()).max(20).optional() }).loose();

/** The facts the opportunity machine's guards read, loaded under the caller's own policies. */
export async function opportunityRecord(
  ctx: Pick<CommandContext, 'tx'>,
  row: OpportunityRow,
): Promise<OpportunityRecord> {
  const [stage] = await ctx.tx
    .select({ rules: schema.pipelineStages.stageExitRulesJson })
    .from(schema.pipelineStages)
    .where(eq(schema.pipelineStages.id, row.stageId))
    .limit(1);
  const rules = ExitRules.safeParse(stage?.rules ?? {});
  if (!rules.success) {
    throw new DomainError('internal', `stage ${row.stageId} has exit rules that cannot be read`);
  }
  const cs = schema.customerSites;
  const [site] =
    row.siteId === null
      ? []
      : await ctx.tx
          .select({ village: cs.village, pin: cs.pin, stateCode: cs.stateCode })
          .from(cs)
          .where(eq(cs.id, row.siteId))
          .limit(1);
  // The lead's qualification facts (`lead_qualifications`), read under its read rule.
  const lq = schema.leadQualifications;
  const [facts] = await ctx.tx
    .select({
      pumpDepthFt: lq.pumpDepthFt,
      requiredHp: lq.requiredHp,
      monthlyBillRupees: lq.monthlyBillRupees,
      roofAreaSqFt: lq.roofAreaSqFt,
      sanctionedLoadKw: lq.sanctionedLoadKw,
    })
    .from(lq)
    .where(eq(lq.opportunityId, row.id))
    .limit(1);
  // Read with the lead, as the caller reads it: an accepted quote, or an order confirmed and not
  // cancelled (the states past confirmed come with dispatch and the Tally link).
  const [sale] = (await ctx.tx.execute(
    sql`select ${leadSoldSql(sql`${row.id}::uuid`)} as sold`,
  )) as unknown as { sold: boolean }[];
  return {
    state: OpportunityStateSchema.parse(row.state),
    pipelineId: row.pipelineId,
    exitRequiredFields: rules.data.requiredFields ?? [],
    fields: {
      site: row.siteId,
      village: site?.village ?? null,
      pin: site?.pin ?? null,
      stateCode: site?.stateCode ?? null,
      source: row.sourceId,
      pumpDepthFt: facts?.pumpDepthFt ?? null,
      requiredHp: facts?.requiredHp ?? null,
      monthlyBillRupees: facts?.monthlyBillRupees ?? null,
      roofAreaSqFt: facts?.roofAreaSqFt ?? null,
      sanctionedLoadKw: facts?.sanctionedLoadKw ?? null,
    },
    lockedUntil: row.lockedUntil,
    stateChangedAt: row.stateChangedAt,
    hasAcceptedQuoteOrConfirmedOrder: sale?.sold === true,
  };
}

/** Fires `event` on the lead as the caller: illegal moves, permission and guards in one place. */
export function fire(
  ctx: CommandContext,
  record: OpportunityRecord,
  event: OpportunityEvent,
  params: OpportunityParams = {},
): TransitionResult<OpportunityMachineState, OpportunityEvent> {
  return transition(opportunityMachine, record, event, {
    actor: { kind: 'principal', principal: ctx.principal },
    now: ctx.now,
    params,
  });
}

/**
 * Holds a live stage `for share` until the transaction ends (`app.share_lock_stage()`), so an
 * Executive cannot archive it under a lead entering it: an archive under way finishes first, and
 * then the stage answers false. Answers whether a live stage of a pipeline the request reads was
 * locked. The caller must hold `crm.lead.write`.
 */
export async function shareLockStage(tx: RequestTx, stageId: string): Promise<boolean> {
  const [row] = (await tx.execute(
    sql`select app.share_lock_stage(${stageId}::uuid) as locked`,
  )) as unknown as { locked: boolean }[];
  return row?.locked === true;
}

/**
 * The first live stage of a kind in the pipeline, by position, held `for share` for the rest of
 * the transaction (`shareLockStage`). A stage archived between the read and the lock is passed
 * over for the next one.
 */
export async function firstStage(
  ctx: CommandContext,
  pipelineId: string,
  kind: StageKind,
): Promise<{ id: string; key: string } | undefined> {
  const ps = schema.pipelineStages;
  const passed: string[] = [];
  for (;;) {
    const [stage] = await ctx.tx
      .select({ id: ps.id, key: ps.key })
      .from(ps)
      .where(
        and(
          eq(ps.pipelineId, pipelineId),
          eq(ps.kind, kind),
          isNull(ps.archivedAt),
          passed.length === 0 ? undefined : notInArray(ps.id, passed),
        ),
      )
      .orderBy(asc(ps.position))
      .limit(1);
    if (stage === undefined || (await shareLockStage(ctx.tx, stage.id))) return stage;
    passed.push(stage.id);
  }
}

type OpportunityChange = Partial<
  Pick<
    OpportunityRow,
    'state' | 'stateChangedAt' | 'stageId' | 'ownerId' | 'teamId' | 'lockedUntil' | 'qualifiedAt'
  >
>;

/**
 * The one write of a transition. The update policy asks for `crm.lead.write` at the row's scope
 * before and after, so a lead outside the caller's write scope, or handed to someone outside it,
 * is refused here.
 */
export async function writeOpportunity(
  ctx: CommandContext,
  row: OpportunityRow,
  change: OpportunityChange,
): Promise<OpportunityRow> {
  const o = schema.opportunities;
  const [updated] = await ctx.tx
    .update(o)
    .set({ ...change, updatedBy: ctx.principal.id })
    .where(eq(o.id, row.id))
    .returning();
  if (!updated) {
    throw new DomainError('forbidden', `opportunity ${row.id} is outside the caller's write scope`);
  }
  return updated;
}

/**
 * The lead's timeline row for a change, written before the lead is updated, while the caller still
 * reads it (a handover takes it out of an own-scope caller's sight).
 */
export function recordLeadActivity(
  ctx: CommandContext,
  row: OpportunityRow,
  type: 'stage_moved' | 'assigned' | 'nurtured' | 'reopened' | 'won' | 'lost',
  payload: Readonly<Record<string, ActivityValue>> = {},
): Promise<void> {
  return ctx.activity({
    type,
    opportunityId: row.id,
    accountId: row.accountId,
    entityId: row.entityId,
    payload,
  });
}

/**
 * Who gave the lead its owner, or moved it to its stage, and when: from its timeline, since its own
 * row is saved for other reasons too. Nobody where the newest such row tells of another value.
 */
export async function lastLeadChange(
  ctx: Pick<CommandContext, 'tx'>,
  row: OpportunityRow,
  type: 'stage_moved' | 'assigned',
): Promise<ChangedBy> {
  const a = schema.activities;
  const [last] = await ctx.tx
    .select({ id: a.actorPrincipalId, at: a.createdAt, payload: a.payloadJson })
    .from(a)
    .where(and(eq(a.opportunityId, row.id), eq(a.type, type)))
    .orderBy(desc(a.createdAt), desc(a.id))
    .limit(1);
  const payload = (last?.payload ?? {}) as { ownerId?: unknown; toStageId?: unknown };
  const stands =
    type === 'assigned' ? payload.ownerId === row.ownerId : payload.toStageId === row.stageId;
  return last !== undefined && stands ? { id: last.id, at: last.at } : {};
}

/**
 * The lead has just been given to somebody, so what was handed to a person about it in the Agent
 * Inbox (a new enquiry with no caller present, a qualified lead with no converter free) is dealt
 * with: each such item is closed by whoever gave the lead (`app.close_routed_work()`).
 */
export async function closeRoutedWork(
  ctx: CommandContext,
  lead: { id: string; entityId: number },
  /** What the command that gives the lead asks of its caller. */
  requirement: Requirement,
): Promise<void> {
  const closed = (await ctx.tx.execute(
    sql`select id from app.close_routed_work(${lead.entityId}::smallint, ${lead.id}::uuid) as id`,
  )) as unknown as { id: string }[];
  for (const { id } of closed) {
    transition(inboxItemMachine, { state: 'open' }, 'assign', {
      actor: { kind: 'principal', principal: ctx.principal },
      now: ctx.now,
      params: {},
      requirement,
    });
    ctx.audit({
      aggregateType: 'inbox_item',
      aggregateId: id,
      entityId: lead.entityId,
      before: { state: 'open' },
      after: { state: 'done' },
    });
  }
}

/** Records the change of one lead: the fields it had and the fields it has now. */
export function auditOpportunity(
  ctx: CommandContext,
  row: OpportunityRow,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): void {
  ctx.audit({
    aggregateType: 'opportunity',
    aggregateId: row.id,
    entityId: row.entityId,
    before,
    after,
  });
}

/** Whitelists what an opportunity command answers (AGENTS.md §5). */
export function toOpportunityDto(row: OpportunityRow): OpportunityDto {
  return OpportunityDto.parse({
    id: row.id,
    entityId: row.entityId,
    pipelineId: row.pipelineId,
    stageId: row.stageId,
    state: row.state,
    stateChangedAt: row.stateChangedAt.toISOString(),
    ownerId: row.ownerId,
    teamId: row.teamId,
    lockedUntil: row.lockedUntil?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  });
}
