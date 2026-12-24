import {
  LeadRowsPageDto,
  ListLeadRowsInput,
  OpportunityStateSchema,
  SegmentSchema,
  type CallBlock,
  type LeadRowDto,
  type LeadView,
  type Principal,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import { readAcrossCompanies, type CompanyRead } from '../across-companies';
import {
  afterCursor,
  keysetOrder,
  mergeParts,
  nextCursor,
  orderTerms,
  sortText,
  type KeysetOrder,
  type RowPlace,
  type SortKeys,
} from '../keyset-sort';
import { parseQueryInput } from '../parse-input';
import { coversLead } from './lead-parts';
import { leadScope, leadViewSql } from './lead-views';
import { leadWaits } from './lead-waits';
import { sizesOf, stageMovesOf } from './list-board-leads';
import { customersOf } from './list-leads';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;
type Input = z.output<typeof ListLeadRowsInput>;

/** The columns of `leadViewSql()`, which every view answers. */
const VIEW_SORT_KEYS: SortKeys<'since' | 'updated' | 'score'> = {
  since: { expr: sql`v.since`, type: 'timestamptz', nullable: false },
  updated: { expr: sql`v.updated_at`, type: 'timestamptz', nullable: false },
  score: { expr: sql`v.score`, type: 'integer', nullable: false },
};

const byWait = (view: LeadView) => view === 'attention' || view === 'to_call';

/** The order of a view: what waits longest first where leads wait, else the newest change. */
const viewOrder = ({ view, sort }: Pick<Input, 'view' | 'sort'>): KeysetOrder =>
  keysetOrder(
    VIEW_SORT_KEYS,
    sql`v.id`,
    sort,
    byWait(view) ? { column: 'since', direction: 'asc' } : { column: 'updated', direction: 'desc' },
  );

/**
 * One page of a view of the leads list (`/leads`, vs-customers point 9), a team reader's read
 * company by company, so it shows exactly what the lists of their companies show. The page of leads
 * is found first, and only its customers and facts are read after (AUDIT M31). For people: Ask and
 * the agents read `listLeads()`.
 */
export async function listLeadRows(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<LeadRowsPageDto> {
  const input = parseQueryInput(ListLeadRowsInput, rawInput, 'crm.lead.rows');
  const parts = await readAcrossCompanies(
    principal,
    ['crm.lead.read'],
    input.entityId,
    read,
    (ctx) => readRows(ctx, input, now),
  );
  const order = viewOrder(input);
  const { rows, more } = mergeParts(order, parts, input.limit);
  return LeadRowsPageDto.parse({
    // A lead's customer is always readable to whoever reads the lead (AUDIT M25); one that is
    // not is left out rather than shown half-empty.
    items: rows.flatMap((r) => (r.item === undefined ? [] : [r.item])),
    nextCursor: nextCursor(order, more, rows.at(-1)?.place),
    searchCapped: parts.some((p) => p.searchCapped),
  });
}

interface PlacedRow {
  place: RowPlace;
  item: LeadRowDto | undefined;
}

async function readRows(
  ctx: Ctx,
  input: Input,
  now: Date,
): Promise<{ rows: PlacedRow[]; more: boolean; searchCapped: boolean }> {
  const scope = await leadScope(ctx, input);
  const found = (await ctx.tx.execute(
    leadRowsQuery(input, leadViewSql(ctx, input.view, scope, now)),
  )) as unknown as { id: string; place: string }[];
  const page = found.slice(0, input.limit);
  const rows = await rowsOf(
    ctx,
    page.map((r) => r.id),
    now,
  );
  return {
    rows: page.map((r) => ({ place: { value: r.place, id: r.id }, item: rows.get(r.id) })),
    more: found.length > input.limit,
    searchCapped: scope.searchCapped,
  };
}

/** The statement that finds a page of a view, so its plan can be read (`leadViewSql()`). */
export function leadRowsQuery(
  input: Pick<Input, 'view' | 'sort' | 'cursor' | 'limit'>,
  view: SQL,
): SQL {
  const order = viewOrder(input);
  return sql`
    select v.id, ${sortText(order)} as place
      from (${view}) v
     where ${afterCursor(order, input.cursor) ?? sql`true`}
     order by ${sql.join(orderTerms(order), sql`, `)}
     limit ${input.limit + 1}`;
}

/** The rows of a page of leads. */
async function rowsOf(
  ctx: Ctx,
  ids: readonly string[],
  now: Date,
): Promise<Map<string, LeadRowDto>> {
  if (ids.length === 0) return new Map();
  const leads = await leadFactsQuery(ctx, ids);

  // One transaction answers one statement at a time, so these run in turn.
  const customers = await customersOf(
    ctx,
    leads.map((lead) => lead.accountId),
  );
  const moves = await stageMovesOf(ctx, ids);
  const sizes = await sizesOf(ctx, ids);
  const waits = await leadWaits(ctx, leads, now);

  return new Map(
    leads.flatMap((lead) => {
      const customer = customers.get(lead.accountId);
      if (customer === undefined) return [];
      const state = OpportunityStateSchema.parse(lead.state);
      const working = state === 'open' || state === 'nurture';
      const since = state === 'open' ? (moves.get(lead.id) ?? lead.createdAt) : lead.stateChangedAt;
      const row: LeadRowDto = {
        id: lead.id,
        entityId: lead.entityId,
        accountId: lead.accountId,
        state,
        customerName: customer.account.name,
        village: lead.village,
        segment: SegmentSchema.parse(lead.segment),
        size: sizes.get(lead.id) ?? null,
        stageName: lead.stageName,
        since: since.toISOString(),
        owner: lead.ownerId === null ? null : { id: lead.ownerId, name: lead.ownerName },
        waitsFor: waits.get(lead.id) ?? null,
        phoneLast4: customer.phone?.slice(-4) ?? null,
        callBlock: callBlockOf(customer),
        mayCall: working && coversLead(ctx, 'calls.log', lead),
        mayGiveOut:
          state === 'open' && lead.ownerId === null && coversLead(ctx, 'crm.lead.assign', lead),
      };
      return [[lead.id, row] as const];
    }),
  );
}

/** Why the customer's number cannot be called, as the lists and Account 360 judge it. */
export function callBlockOf(customer: {
  phone: string | null;
  phoneIsDnd: boolean;
  callConsentWithdrawn: boolean;
}): CallBlock | null {
  if (customer.phone === null) return 'no_number';
  if (customer.callConsentWithdrawn) return 'consent_withdrawn';
  return customer.phoneIsDnd ? 'on_dnd' : null;
}

/** The leads of a page with their stage, kind of work, person and village, under the policies. */
function leadFactsQuery(ctx: Ctx, ids: readonly string[]) {
  const o = schema.opportunities;
  const ps = schema.pipelineStages;
  const pl = schema.pipelines;
  const pr = schema.principals;
  const cs = schema.customerSites;
  // A pipeline has at most one live stage keyed qualified, so this join keeps one row per lead.
  const qualified = ctx.tx
    .select({ pipelineId: ps.pipelineId, position: ps.position })
    .from(ps)
    .where(and(eq(ps.key, 'qualified'), isNull(ps.archivedAt)))
    .as('qualified');
  return ctx.tx
    .select({
      id: o.id,
      entityId: o.entityId,
      accountId: o.accountId,
      state: o.state,
      stateChangedAt: o.stateChangedAt,
      createdAt: o.createdAt,
      ownerId: o.ownerId,
      teamId: o.teamId,
      ownerName: pr.displayName,
      village: cs.village,
      segment: pl.segment,
      firstContactMinutes: pl.firstContactSlaMinutes,
      stageName: ps.name,
      stagePosition: ps.position,
      qualifiedPosition: qualified.position,
    })
    .from(o)
    .innerJoin(ps, eq(ps.id, o.stageId))
    .innerJoin(pl, eq(pl.id, o.pipelineId))
    .leftJoin(qualified, eq(qualified.pipelineId, o.pipelineId))
    .leftJoin(pr, eq(pr.id, o.ownerId))
    .leftJoin(cs, eq(cs.id, o.siteId))
    .where(inArray(o.id, [...ids]));
}
