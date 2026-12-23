import {
  IdSchema,
  LeadQualificationFactsSchema,
  type InboxDetailsDto,
  type InboxLeadDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { eq, inArray } from 'drizzle-orm';
import { suggestDuplicate } from '../../commands/crm/duplicates';
import { setLeadQualification } from '../../commands/crm/lead-qualification';

type Ctx = Pick<RequestContext, 'tx'>;

/** One suggestion as the inbox lists it. */
export interface InboxDetailsSource {
  itemId: string;
  actionType: string | null;
  /** The lead it is about. */
  subjectId: string;
  /** Whether the caller reads that lead and its customer. */
  readsLead: boolean;
  input: Readonly<Record<string, unknown>>;
}

/**
 * What each suggestion of a page would do, by inbox item, for the two kinds whose card says nothing
 * of it: the customer details it would save, from the proposal itself, and the two leads it would
 * put forward as one enquiry, each read under the caller's own policies. Nothing for a caller who
 * does not read the lead, nor for a proposal that does not hold what its kind asks.
 */
export async function inboxDetails(
  ctx: Ctx,
  sources: readonly InboxDetailsSource[],
): Promise<Map<string, InboxDetailsDto>> {
  const details = new Map<string, InboxDetailsDto>();
  const pairs: { itemId: string; leadIds: string[] }[] = [];
  for (const { itemId, actionType, subjectId, readsLead, input } of sources) {
    if (!readsLead) continue;
    if (actionType === setLeadQualification.name) {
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
  return details;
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
