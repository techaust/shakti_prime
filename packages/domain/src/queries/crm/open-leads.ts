import { DomainError, type OpportunityState } from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { scopeFilter } from './list-leads';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** How many leads one company has in one stage. */
export interface StageLeads {
  entityId: number;
  pipelineId: string;
  stageId: string;
  leads: number;
}

/** How many open leads one person looks after in one company. */
export interface PersonLeads {
  entityId: number;
  ownerId: string;
  leads: number;
}

/*
 * The open leads the caller can see, counted by stage or by person: `state = 'open'` and not
 * archived. Row security decides the leads, so the same call counts a company for a General
 * Manager and a team for its lead; `scopeFilter` only lets the owner and team indexes serve a
 * narrower reader (AUDIT M33). A row names its company, and a stage or a person with none has no row.
 *
 * A team belongs to one company, so in a request for several a team lead is counted their own leads
 * alone. A page that counts for them asks through `readAcrossCompanies()`, once per company, and
 * puts the parts one after the other.
 */

/**
 * The leads in each stage of these pipelines, open ones unless `states` asks for others.
 *
 * A stage cannot be removed while it holds open leads or leads set to follow up later, in any
 * company (`app.stage_has_open_leads()`). A screen that says whether a stage can go therefore asks
 * for `['open', 'nurture']`, and still words the refusal: a company outside the request is not
 * counted here.
 */
export async function openLeadsByStage(
  ctx: Ctx,
  input: {
    pipelineIds: readonly string[];
    entityIds?: readonly number[] | undefined;
    states?: readonly OpportunityState[];
    /** More conditions on the leads counted: a person, or the words typed. */
    among?: SQL | undefined;
  },
): Promise<StageLeads[]> {
  const entityIds = companiesOf(ctx, input.entityIds);
  return leadsByStageQuery(
    ctx,
    input.pipelineIds,
    entityIds,
    input.states ?? ['open'],
    input.among,
  );
}

/**
 * The open leads each of these people looks after, of those the caller can see.
 *
 * It does not say that a person is full. That limit is per company and is judged by
 * `app.handover_candidates()`, which counts every lead of the person there, while a team lead sees
 * the leads of the team alone: a lead still marked with the person's earlier team is not counted.
 */
export async function openLeadsByPerson(
  ctx: Ctx,
  input: { ownerIds: readonly string[]; entityIds?: readonly number[] },
): Promise<PersonLeads[]> {
  const entityIds = companiesOf(ctx, input.entityIds);
  const rows = await leadsByPersonQuery(ctx, input.ownerIds, entityIds);
  return rows.flatMap(({ ownerId, ...row }) => (ownerId === null ? [] : [{ ...row, ownerId }]));
}

/** The companies to count, once the caller may count at all: those named, else the request's. */
function companiesOf(ctx: Ctx, named: readonly number[] | undefined): readonly number[] {
  checkPermission(ctx.principal, 'crm.lead.read', 'own');
  const outside = named?.find((id) => !ctx.entityIds.includes(id));
  if (outside !== undefined) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId: outside });
  }
  return named ?? ctx.entityIds;
}

/** The query `openLeadsByStage` runs, unexecuted, so the plan can be read. */
export function leadsByStageQuery(
  ctx: Ctx,
  pipelineIds: readonly string[],
  entityIds: readonly number[],
  states: readonly OpportunityState[],
  among?: SQL,
) {
  const o = schema.opportunities;
  return ctx.tx
    .select({
      entityId: o.entityId,
      pipelineId: o.pipelineId,
      stageId: o.stageId,
      leads: sql<number>`count(*)::int`,
    })
    .from(o)
    .where(
      and(
        isNull(o.archivedAt),
        inArray(o.pipelineId, [...pipelineIds]),
        inArray(o.entityId, [...entityIds]),
        inArray(o.state, [...states]),
        scopeFilter(ctx),
        among,
      ),
    )
    .groupBy(o.entityId, o.pipelineId, o.stageId)
    .orderBy(o.entityId, o.pipelineId, o.stageId);
}

/** The query `openLeadsByPerson` runs, unexecuted, so the plan can be read. */
export function leadsByPersonQuery(
  ctx: Ctx,
  ownerIds: readonly string[],
  entityIds: readonly number[],
) {
  const o = schema.opportunities;
  return ctx.tx
    .select({ entityId: o.entityId, ownerId: o.ownerId, leads: sql<number>`count(*)::int` })
    .from(o)
    .where(
      and(
        isNull(o.archivedAt),
        inArray(o.ownerId, [...ownerIds]),
        inArray(o.entityId, [...entityIds]),
        eq(o.state, 'open'),
        scopeFilter(ctx),
      ),
    )
    .groupBy(o.entityId, o.ownerId)
    .orderBy(o.entityId, o.ownerId);
}
