import {
  IdSchema,
  LeadQualificationFactsSchema,
  type HandedLeadStands,
  type InboxDetailsDto,
  type InboxLeadDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { eq, inArray, sql } from 'drizzle-orm';
import { suggestDuplicate } from '../../commands/crm/duplicates';
import { setLeadQualification } from '../../commands/crm/lead-qualification';

type Ctx = Pick<RequestContext, 'tx'>;

/** One suggestion as the inbox lists it. */
export interface InboxDetailsSource {
  itemId: string;
  actionType: string | null;
  /** Work handed to a person about a lead. */
  handedLead: boolean;
  /** The lead it is about. */
  subjectId: string;
  /** Whether the caller reads that lead and its customer. */
  readsLead: boolean;
  input: Readonly<Record<string, unknown>>;
}

/**
 * What each suggestion of a page would do, by inbox item, for the two kinds whose card says nothing
 * of it: the customer details it would save, from the proposal itself, and the two leads it would
 * put forward as one enquiry, each read under the caller's own policies. Of a lead handed to a
 * person, whether anybody has called it, so that a new enquiry is never told as one ready for a
 * quote. Nothing for a caller who does not read the lead, nor for a proposal that does not hold what its kind asks.
 */
export async function inboxDetails(
  ctx: Ctx,
  sources: readonly InboxDetailsSource[],
): Promise<Map<string, InboxDetailsDto>> {
  const details = new Map<string, InboxDetailsDto>();
  const pairs: { itemId: string; leadIds: string[] }[] = [];
  const handed: { itemId: string; leadId: string }[] = [];
  for (const { itemId, actionType, handedLead, subjectId, readsLead, input } of sources) {
    if (!readsLead) continue;
    if (handedLead) handed.push({ itemId, leadId: subjectId });
    else if (actionType === setLeadQualification.name) {
      const facts = LeadQualificationFactsSchema.safeParse(input.facts);
      if (facts.success) details.set(itemId, { kind: 'qualification', facts: facts.data });
    } else if (actionType === suggestDuplicate.name) {
      const other = IdSchema.safeParse(input.otherOpportunityId);
      pairs.push({ itemId, leadIds: [subjectId, ...(other.success ? [other.data] : [])] });
    }
  }
  const leads = await leadsOf(ctx, [...new Set(pairs.flatMap((p) => p.leadIds))]);
  for (const { itemId, leadIds } of pairs) {
    const found = leadIds.map((id) => leads.get(id)).filter((l) => l !== undefined);
    if (found.length > 0) details.set(itemId, { kind: 'same_enquiry', leads: found });
  }
  const stands = await howLeadsStand(ctx, [...new Set(handed.map((h) => h.leadId))]);
  for (const { itemId, leadId } of handed) {
    const lead = stands.get(leadId);
    if (lead !== undefined) details.set(itemId, { kind: 'handed_lead', stands: lead });
  }
  return details;
}

/** How far each lead the caller reads of `ids` has come: qualified, called at least once, or new. */
async function howLeadsStand(
  ctx: Ctx,
  ids: readonly string[],
): Promise<Map<string, HandedLeadStands>> {
  if (ids.length === 0) return new Map();
  const o = schema.opportunities;
  const c = schema.calls;
  const rows = await ctx.tx
    .select({
      id: o.id,
      qualified: sql<boolean>`${o.qualifiedAt} is not null`,
      called: sql<boolean>`exists (select 1 from ${c} where ${c.opportunityId} = ${o.id})`,
    })
    .from(o)
    .where(inArray(o.id, [...ids]));
  return new Map(
    rows.map((r) => [r.id, r.qualified ? 'qualified' : r.called ? 'called' : 'not_called']),
  );
}

/** The leads the caller reads of `ids`, by id: the stage, the owner and since when. */
async function leadsOf(ctx: Ctx, ids: readonly string[]): Promise<Map<string, InboxLeadDto>> {
  if (ids.length === 0) return new Map();
  const o = schema.opportunities;
  const s = schema.pipelineStages;
  const p = schema.principals;
  const rows = await ctx.tx
    .select({
      opportunityId: o.id,
      stageName: s.name,
      ownerName: p.displayName,
      createdAt: o.createdAt,
    })
    .from(o)
    .innerJoin(s, eq(s.id, o.stageId))
    .leftJoin(p, eq(p.id, o.ownerId))
    .where(inArray(o.id, [...ids]));
  return new Map(
    rows.map((r) => [r.opportunityId, { ...r, createdAt: r.createdAt.toISOString() }]),
  );
}
