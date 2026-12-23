import {
  CallOutcomeDto,
  CustomerLanguageSchema,
  DomainError,
  hasGrant,
  OpportunityStateSchema,
  SegmentSchema,
  StageExitFieldSchema,
  StageKindSchema,
  type CallLeadDto,
  type CustomerLanguage,
  type ExitCheckDto,
  type PermissionKey,
  type Segment,
  type StageKind,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { OpportunityRow } from '../../commands/crm/opportunity-shared';
import { exitFieldFilled, type OpportunityRecord } from '../../state-machines/machines/opportunity';
import { unansweredAttempts, type LastCall } from '../../telecom/call-schedule';
import { outcomeEffect } from '../../telecom/outcome-effect';
import { callOptOutSql } from '../calls/consent';
import { teamIn } from './list-lead-assignees';
import { effectiveDispositions } from './pipeline-settings';

/*
 * What the calling workspace (`loadCallLead`, for `calls.log`) and a lead's own page
 * (`loadLeadPage`, for `crm.lead.read`) both read of one lead, under the caller's policies. Each
 * query checks its own permission first; nothing here does.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const CALL_TASKS = ['callback', 'nurture'] as const;

/** The lead, or not found when it is not there, archived, or not the caller's to see. */
export async function leadFor(
  ctx: Ctx,
  entityId: number,
  opportunityId: string,
): Promise<OpportunityRow> {
  const o = schema.opportunities;
  const [row] = await ctx.tx
    .select()
    .from(o)
    .where(and(eq(o.id, opportunityId), eq(o.entityId, entityId), isNull(o.archivedAt)))
    .limit(1);
  if (!row) throw leadMissing(opportunityId);
  return row;
}

/** The one answer to a lead the caller may not see, which never says that it exists. */
export function leadMissing(opportunityId: string): DomainError {
  return new DomainError('not_found', `lead ${opportunityId} is not visible`, {
    reason: 'lead_missing',
  });
}

/** The lead's pipeline and its kind of work. */
export async function pipelineOf(
  ctx: Ctx,
  lead: Pick<OpportunityRow, 'id' | 'pipelineId'>,
): Promise<{ name: string; segment: Segment; firstContactMinutes: number | null }> {
  const pl = schema.pipelines;
  const [row] = await ctx.tx
    .select({
      name: pl.name,
      segment: pl.segment,
      firstContactMinutes: pl.firstContactSlaMinutes,
    })
    .from(pl)
    .where(eq(pl.id, lead.pipelineId))
    .limit(1);
  if (!row) throw new DomainError('internal', `lead ${lead.id} has no readable pipeline`);
  return { ...row, segment: SegmentSchema.parse(row.segment) };
}

export interface PipelineStage {
  id: string;
  key: string;
  name: string;
  kind: StageKind;
  position: number;
  archived: boolean;
}

/** Every stage of a pipeline in its order, archived ones too: a lead may still stand at one. */
export async function stagesOf(ctx: Ctx, pipelineId: string): Promise<PipelineStage[]> {
  const ps = schema.pipelineStages;
  const rows = await ctx.tx
    .select({
      id: ps.id,
      key: ps.key,
      name: ps.name,
      kind: ps.kind,
      position: ps.position,
      archivedAt: ps.archivedAt,
    })
    .from(ps)
    .where(eq(ps.pipelineId, pipelineId))
    .orderBy(asc(ps.position), asc(ps.id));
  return rows.map(({ archivedAt, kind, ...stage }) => ({
    ...stage,
    kind: StageKindSchema.parse(kind),
    archived: archivedAt !== null,
  }));
}

/** The stage the lead stands at. */
export function stageOf(
  stages: readonly PipelineStage[],
  lead: Pick<OpportunityRow, 'id' | 'stageId'>,
): PipelineStage {
  const stage = stages.find((s) => s.id === lead.stageId);
  if (!stage) throw new DomainError('internal', `lead ${lead.id} has no readable stage`);
  return stage;
}

/** The customer as a caller sees them: the phone by its last four digits only. */
export interface LeadCustomer {
  name: string;
  contactName: string | null;
  language: CustomerLanguage;
  village: string | null;
  district: string | null;
  phoneLast4: string | null;
  consentWithdrawn: boolean;
}

/** The lead's customer, its owner contact and the lead's site. */
export async function leadCustomer(
  ctx: Ctx,
  lead: Pick<OpportunityRow, 'id' | 'accountId' | 'siteId'>,
): Promise<LeadCustomer> {
  const [row] = (await ctx.tx.execute(sql`
    select a.name, c.name as contact_name, c.preferred_language, s.village, s.district,
           right(p.e164, 4) as last4, ${callOptOutSql(sql`a.id`)} as withdrawn
      from accounts a
      left join account_contacts ac on ac.account_id = a.id and ac.role = 'owner'
      left join contacts c on c.id = ac.contact_id
      left join contact_phones p on p.contact_id = c.id and p.is_primary
      left join customer_sites s on s.id = ${lead.siteId}::uuid
     where a.id = ${lead.accountId}::uuid`)) as unknown as {
    name: string;
    contact_name: string | null;
    preferred_language: string | null;
    village: string | null;
    district: string | null;
    last4: string | null;
    withdrawn: boolean;
  }[];
  if (!row) throw leadMissing(lead.id);
  return {
    name: row.name,
    contactName: row.contact_name,
    language: CustomerLanguageSchema.catch('hinglish').parse(row.preferred_language),
    village: row.village,
    district: row.district,
    phoneLast4: row.last4,
    consentWithdrawn: row.withdrawn,
  };
}

/** What the lead's stage asks before the lead moves on, and what of it is there. */
export function exitChecksOf(record: OpportunityRecord): ExitCheckDto[] {
  return record.exitRequiredFields.flatMap((field) => {
    const parsed = StageExitFieldSchema.safeParse(field);
    return parsed.success
      ? [{ field: parsed.data, met: exitFieldFilled(record.fields[field]) }]
      : [];
  });
}

/** The calls logged on a lead: how many, the newest, and when its run of attempts began. */
export interface LeadCalls {
  count: number;
  last: (LastCall & { outcome: string; callerName: string | null }) | null;
  /** The latest first attempt: the start of the current run while attempts go unanswered. */
  runStartedAt: Date | null;
}

export async function callsOf(ctx: Ctx, leadId: string): Promise<LeadCalls> {
  const c = schema.calls;
  const d = schema.callDispositions;
  const p = schema.principals;
  const [row] = await ctx.tx
    .select({
      count: sql<number>`(count(*) over ())::int`,
      runStartedAt:
        sql<Date | null>`max(${c.startedAt}) filter (where ${c.attemptNo} = 1) over ()`.mapWith(
          c.startedAt,
        ),
      attemptNo: c.attemptNo,
      nextAction: d.nextAction,
      startedAt: c.startedAt,
      outcome: d.label,
      callerName: p.displayName,
    })
    .from(c)
    .innerJoin(d, eq(d.id, c.dispositionId))
    .leftJoin(p, eq(p.id, c.callerId))
    .where(eq(c.opportunityId, leadId))
    .orderBy(sql`${c.startedAt} desc`, sql`${c.id} desc`)
    .limit(1);
  if (!row) return { count: 0, last: null, runStartedAt: null };
  const { count, runStartedAt, ...last } = row;
  return { count, last, runStartedAt };
}

/** The calls set on a lead: the next one, and the next of Follow up later that is still to come. */
export interface LeadCallTasks {
  next: NonNullable<CallLeadDto['nextCall']> | null;
  nextFollowUpAt: Date | null;
}

/**
 * The open calls set on the lead for its owner or for the caller. As in the queue, a nurture call
 * is the next call only while the lead is in nurture.
 */
export async function callTasksOf(
  ctx: Ctx,
  lead: Pick<OpportunityRow, 'id' | 'entityId' | 'ownerId' | 'state'>,
  now: Date,
): Promise<LeadCallTasks> {
  const t = schema.tasks;
  const people = [...new Set([ctx.principal.id, ...(lead.ownerId === null ? [] : [lead.ownerId])])];
  const rows = await ctx.tx
    .select({ kind: t.kind, dueAt: t.dueAt })
    .from(t)
    .where(
      and(
        eq(t.opportunityId, lead.id),
        eq(t.entityId, lead.entityId),
        eq(t.state, 'open'),
        inArray(t.kind, [...CALL_TASKS]),
        inArray(t.assigneeId, people),
      ),
    )
    .orderBy(asc(t.dueAt));
  const next = rows.find((r) => r.kind === 'callback' || lead.state === 'nurture');
  const followUp = rows.find((r) => r.kind === 'nurture' && r.dueAt.getTime() > now.getTime());
  return {
    next:
      next === undefined
        ? null
        : {
            kind: next.kind === 'callback' ? 'callback' : 'nurture',
            dueAt: next.dueAt.toISOString(),
          },
    nextFollowUpAt: followUp?.dueAt ?? null,
  };
}

/** The outcomes the caller may press for the lead, each with what it does to it now. */
export async function leadOutcomes(
  ctx: Ctx,
  lead: OpportunityRow,
  facts: {
    segment: Segment;
    stages: readonly PipelineStage[];
    calls: LeadCalls;
    nextFollowUpAt: Date | null;
  },
  now: Date,
): Promise<CallOutcomeDto[]> {
  const { dispositions } = await effectiveDispositions(ctx, lead.entityId, facts.segment);
  const state = OpportunityStateSchema.parse(lead.state);
  const effects = {
    state,
    attempts: unansweredAttempts(facts.calls.last ?? undefined, lead.stateChangedAt),
    runStartedAt: facts.calls.runStartedAt,
    nextFollowUpAt: facts.nextFollowUpAt,
    beforeQualified: startsBeforeQualified(facts.stages, lead),
  };
  return dispositions.map((d) =>
    CallOutcomeDto.parse({ ...d, effect: outcomeEffect(d.nextAction, effects, now) }),
  );
}

/**
 * Whether a qualified outcome moves the lead: its stage comes before Qualified, or it is in
 * nurture, which `crm.opportunity.reopen` leaves at the pipeline's first open stage.
 */
function startsBeforeQualified(
  stages: readonly PipelineStage[],
  lead: Pick<OpportunityRow, 'stageId' | 'state'>,
): boolean {
  const live = stages.filter((s) => !s.archived);
  const start =
    lead.state === 'nurture'
      ? live.find((s) => s.kind === 'open')
      : stages.find((s) => s.id === lead.stageId);
  const qualified = live.find((s) => s.key === 'qualified');
  return start !== undefined && qualified !== undefined && start.position < qualified.position;
}

/** Whether the caller holds `permission` at a scope that takes in this lead. */
export function coversLead(
  ctx: Ctx,
  permission: PermissionKey,
  lead: Pick<OpportunityRow, 'entityId' | 'ownerId' | 'teamId'>,
): boolean {
  const perms = ctx.principal.permissions;
  return (
    hasGrant(perms, permission, 'entity') ||
    (hasGrant(perms, permission, 'team') &&
      lead.teamId !== null &&
      lead.teamId === teamIn(ctx, lead.entityId)) ||
    (hasGrant(perms, permission, 'own') && lead.ownerId === ctx.principal.id)
  );
}
