import {
  DomainError,
  LatestSizingInput,
  SizingDto,
  SizingKindSchema,
  SizingReviewGapSchema,
  StaleSizingDto,
  type SizingKind,
  type SizingReviewGap,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, exists, inArray, sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { SIZING_ENGINE_VERSION } from '../../sizing/size';
import { parseQueryInput } from '../parse-input';

type SizingContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * Whether nobody was there to review a sizing outside its limits, as `crm.sizing.record` wrote it on
 * the lead's timeline beside the sizing; read with the lead, like the sizing itself. `from` is the
 * sizings' name in the statement: Drizzle writes the columns of a single table without it, and here
 * they would then be the timeline's.
 */
function nobodyReviews(from: 'sizings' | 'newest'): SQL<boolean> {
  const s = sql.identifier(from);
  return sql<boolean>`exists (
    select 1 from public.activities act
     where act.opportunity_id = ${s}.opportunity_id and act.type = 'sizing_recorded'
       and act.payload_json ->> 'sizingId' = ${s}.id::text
       and act.payload_json ->> 'nobodyToReview' = 'true')`;
}

/** Why, as things stand now, in the reader's words (`app.sizing_review_gap()`). */
function reviewGap(from: 'sizings' | 'newest'): SQL<string | null> {
  return sql<string | null>`app.sizing_review_gap(${sql.identifier(from)}.id)`;
}

/** The answer for whoever reads the sizing by another right than its lead's team: the general one. */
export function toReviewGap(answer: string | null | undefined): SizingReviewGap {
  return SizingReviewGapSchema.parse(answer ?? 'nobody');
}

/**
 * The leads, among `leadIds`, whose newest sizing of a kind is outside its limits with nobody to
 * review it, for the customer's page. A newer sizing within its limits, or one somebody was asked
 * to review, ends it.
 */
export async function unreviewedSizings(
  tx: RequestContext['tx'],
  entityId: number,
  leadIds: readonly string[],
): Promise<{ opportunityId: string; kind: SizingKind; why: SizingReviewGap }[]> {
  if (leadIds.length === 0) return [];
  const s = schema.sizings;
  const newest = tx
    .selectDistinctOn([s.opportunityId, s.kind], {
      id: s.id,
      opportunityId: s.opportunityId,
      kind: s.kind,
      inBounds: s.inBounds,
    })
    .from(s)
    .where(and(inArray(s.opportunityId, [...leadIds]), eq(s.entityId, entityId)))
    .orderBy(
      s.opportunityId,
      s.kind,
      sql`${s.createdAt} desc nulls last`,
      sql`${s.id} desc nulls last`,
    )
    .as('newest');
  const rows = await tx
    .select({
      opportunityId: newest.opportunityId,
      kind: newest.kind,
      why: reviewGap('newest'),
    })
    .from(newest)
    .where(and(eq(newest.inBounds, false), nobodyReviews('newest')))
    .orderBy(newest.opportunityId, newest.kind);
  return rows.map((r) => ({
    opportunityId: r.opportunityId,
    kind: SizingKindSchema.parse(r.kind),
    why: toReviewGap(r.why),
  }));
}

/**
 * The newest sizing of a lead, of one kind or of either (docs/03-roadmap-appendix/phase1.md §6.7): the one a
 * quote uses and the sizing panel opens with. Only sizings a person recorded count (SECURITY
 * §3.3). Null when the lead has none, or when the caller cannot read the lead, since a sizing is
 * read with its lead (RLS). A sizing from an engine version other than today's is answered as
 * stale (`StaleSizingDto`: size the lead again), since its stored result has another shape and
 * may rest on other rules; it never fails the read. Served by
 * `sizings_opportunity_kind_latest_idx`: for one kind, the first index entry of the lead and kind;
 * for either kind, the lead's few rows sorted.
 */
export async function latestSizing(
  ctx: SizingContext,
  rawInput: unknown,
): Promise<SizingDto | StaleSizingDto | null> {
  const input = parseQueryInput(LatestSizingInput, rawInput, 'crm.sizing.latest');
  checkPermission(ctx.principal, 'crm.lead.read', 'own');
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }

  const s = schema.sizings;
  const p = schema.principals;
  const [found] = await ctx.tx
    .select({
      sizing: s,
      nobodyToReview: sql<
        string | null
      >`case when ${nobodyReviews('sizings')} then coalesce(${reviewGap('sizings')}, 'nobody') end`,
    })
    .from(s)
    .where(
      and(
        eq(s.opportunityId, input.opportunityId),
        eq(s.entityId, input.entityId),
        input.kind === undefined ? undefined : eq(s.kind, input.kind),
        // Only a sizing a person recorded counts (SECURITY §3.3); the insert policy already holds
        // every row to a user principal, and this keeps the read to that rule on its own.
        exists(
          ctx.tx
            .select({ one: sql`1` })
            .from(p)
            .where(and(eq(p.id, s.createdBy), eq(p.kind, 'user'))),
        ),
      ),
    )
    // Nulls last, as the index is built, so the planner reads the index in order and stops at
    // the first row (both columns are never null).
    .orderBy(sql`${s.createdAt} desc nulls last`, sql`${s.id} desc nulls last`)
    .limit(1);
  if (!found) return null;
  const row = found.sizing;
  if (row.engineVersion !== SIZING_ENGINE_VERSION) {
    return StaleSizingDto.parse({
      stale: true,
      id: row.id,
      entityId: row.entityId,
      opportunityId: row.opportunityId,
      kind: row.kind,
      engineVersion: row.engineVersion,
      createdAt: row.createdAt.toISOString(),
    });
  }
  // Today's version: a row that does not parse is a fault of this engine, not an old result.
  return SizingDto.parse({
    id: row.id,
    entityId: row.entityId,
    opportunityId: row.opportunityId,
    siteId: row.siteId,
    kind: row.kind,
    itemId: row.itemId,
    inputs: row.inputsJson,
    result: row.resultJson,
    inBounds: row.inBounds,
    reasons: row.reasonsJson,
    engineVersion: row.engineVersion,
    createdAt: row.createdAt.toISOString(),
    ...(found.nobodyToReview === null ? {} : { nobodyToReview: toReviewGap(found.nobodyToReview) }),
  });
}
