import {
  hasGrant,
  LeadListItemDto,
  type LeadSort,
  type Principal,
  type ScoreChanger,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { readAcrossCompanies, type CompanyRead } from '../across-companies';
import {
  afterCursor,
  keysetOrder,
  mergeParts,
  nextCursor,
  orderTerms,
  sortText,
  type RowPlace,
  type SortKeys,
} from '../keyset-sort';
import { callOptOutSql } from '../calls/consent';
import { toLeadDto } from './lead-dto';
import { PERSON_TO_ASK_FOR } from './lead-person';

export interface ListLeadsOptions {
  cursor?: string | undefined;
  limit?: number | undefined;
  sort?: LeadSort | undefined;
}

export interface LeadPage {
  items: LeadListItemDto[];
  nextCursor: string | null;
}

/**
 * The columns the leads list sorts by (`LEAD_SORT_COLUMNS`): the last change, which the
 * `(updated_at, id)` indexes serve for every scope, and the score, which
 * `opportunities_entity_score_idx` and, for every company, `opportunities_score_keyset_idx` serve.
 */
const LEAD_SORT_KEYS: SortKeys<LeadSort['column']> = {
  updated: { expr: schema.opportunities.updatedAt, type: 'timestamptz', nullable: false },
  score: { expr: schema.opportunities.score, type: 'integer', nullable: false },
};

type LeadContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * The narrowing a caller's widest `crm.lead.read` scope implies, stated as a plain filter the
 * owner and team indexes can serve (AUDIT M33). RLS still decides; this only lets the planner
 * go straight to the caller's own leads instead of testing every lead in the company.
 */
export function scopeFilter(ctx: LeadContext) {
  const o = schema.opportunities;
  const me = ctx.principal.id;
  if (hasGrant(ctx.principal.permissions, 'crm.lead.read', 'entity')) return undefined;
  const team = ctx.principal.teamId;
  if (team !== undefined && hasGrant(ctx.principal.permissions, 'crm.lead.read', 'team')) {
    return or(eq(o.teamId, team), eq(o.ownerId, me));
  }
  return eq(o.ownerId, me);
}

/**
 * Leads visible to the caller, newest change first unless `sort` asks for the oldest,
 * keyset-paginated by `(updated_at, id)` (docs/05-database.md §7). RLS decides the rows; this query
 * only shapes them. The page of leads is found first, on `opportunities` alone, and only its
 * customers are fetched after (AUDIT M31): joining every visible customer before the limit grows
 * with the company, not with the page. The cursor carries the timestamp as Postgres text: rows
 * written in one transaction share `now()` to the microsecond, and a millisecond cursor would
 * skip them at a page boundary.
 */
export async function listLeads(
  ctx: LeadContext,
  options: ListLeadsOptions = {},
): Promise<LeadPage> {
  return leadPage(options, [await readLeads(ctx, options)]);
}

/**
 * The leads list of a whole request (`/leads`): a team reader's is read company by company, so it
 * shows exactly what the boards of their companies show (`readAcrossCompanies()`).
 */
export async function listLeadsAcross(
  principal: Principal,
  read: CompanyRead,
  options: ListLeadsOptions = {},
): Promise<LeadPage> {
  return leadPage(
    options,
    await readAcrossCompanies(principal, ['crm.lead.read'], undefined, read, (ctx) =>
      readLeads(ctx, options),
    ),
  );
}

/** One lead read for the list, and its place in the order; no item when its customer is hidden. */
interface ListedLead {
  place: RowPlace;
  item: LeadListItemDto | undefined;
}

interface ListedLeads {
  rows: ListedLead[];
  more: boolean;
}

const pageLimit = (options: ListLeadsOptions) => Math.min(Math.max(options.limit ?? 50, 1), 200);
const leadOrder = (options: ListLeadsOptions) =>
  keysetOrder(LEAD_SORT_KEYS, schema.opportunities.id, options.sort, {
    column: 'updated',
    direction: 'desc',
  });

/** The page made of one read, or of one read per company. */
function leadPage(options: ListLeadsOptions, parts: readonly ListedLeads[]): LeadPage {
  const order = leadOrder(options);
  const { rows, more } = mergeParts(order, parts, pageLimit(options));
  return {
    // A lead's customer is always readable to whoever reads the lead (AUDIT M25); one that is
    // not is left out rather than shown half-empty.
    items: rows.flatMap((r) => (r.item === undefined ? [] : [r.item])),
    nextCursor: nextCursor(order, more, rows.at(-1)?.place),
  };
}

/** One request context's page of leads after the cursor, in order. */
async function readLeads(ctx: LeadContext, options: ListLeadsOptions): Promise<ListedLeads> {
  const limit = pageLimit(options);
  const o = schema.opportunities;
  const order = leadOrder(options);

  const rows = await ctx.tx
    .select({ opportunity: o, sortValue: sortText(order) })
    .from(o)
    .where(
      and(
        isNull(o.archivedAt),
        inArray(o.entityId, [...ctx.entityIds]),
        scopeFilter(ctx),
        afterCursor(order, options.cursor),
      ),
    )
    .orderBy(...orderTerms(order))
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  const customers = await customersOf(
    ctx,
    page.map((r) => r.opportunity.id),
  );
  const changers = await scoreChangers(
    ctx,
    page.flatMap((r) =>
      r.opportunity.scoreChangedBy === null ? [] : [r.opportunity.scoreChangedBy],
    ),
  );
  const itemOf = (lead: (typeof page)[number]['opportunity']) => {
    const customer = customers.get(lead.id);
    if (customer === undefined) return undefined;
    const by = lead.scoreChangedBy;
    return LeadListItemDto.parse({
      ...toLeadDto(lead, customer.account, customer.contact, customer.phone),
      scoreChangedBy: by === null ? null : (changers.get(by) ?? null),
      contactAsked: customer.contactAsked,
      phoneIsDnd: customer.phoneIsDnd,
      callConsentWithdrawn: customer.callConsentWithdrawn,
    });
  };
  return {
    rows: page.map((r) => ({
      place: { value: r.sortValue, id: r.opportunity.id },
      item: itemOf(r.opportunity),
    })),
    more: rows.length > limit,
  };
}

/**
 * Who changed the scores of one page of leads (CRM-06): a person by name, or the overnight
 * rescoring for the workers' principal. One read of the page's distinct changers.
 */
async function scoreChangers(
  ctx: LeadContext,
  ids: readonly string[],
): Promise<Map<string, ScoreChanger>> {
  const out = new Map<string, ScoreChanger>();
  const unique = [...new Set(ids)];
  if (unique.length === 0) return out;
  const p = schema.principals;
  const rows = await ctx.tx
    .select({ id: p.id, kind: p.kind, name: p.displayName })
    .from(p)
    .where(inArray(p.id, unique));
  for (const row of rows) {
    out.set(
      row.id,
      row.kind === 'system' ? { kind: 'overnight' } : { kind: 'person', name: row.name },
    );
  }
  return out;
}

/**
 * The customers of one page of leads, by lead: the account, whom to ask for (`lead-person.ts`) and
 * that person's main number, and whether the number may be offered for a call (not on the
 * do-not-disturb list, and no call consent withdrawn, as Account 360 reads them).
 */
async function customersOf(ctx: LeadContext, leadIds: readonly string[]) {
  const out = new Map<
    string,
    {
      account: { id: string; type: string; name: string };
      contact: { id: string; name: string } | null;
      contactAsked: boolean;
      phone: string | null;
      phoneIsDnd: boolean;
      callConsentWithdrawn: boolean;
    }
  >();
  if (leadIds.length === 0) return out;
  const rows = (await ctx.tx.execute(sql`
    select o.id as lead_id, a.id, a.type, a.name, person.id as contact_id,
           person.name as contact_name, person.id = o.contact_id as asked, person_phone.e164 as phone, person_phone.is_dnd,
           ${callOptOutSql(sql`a.id`)} as withdrawn
      from opportunities o
      join accounts a on a.id = o.account_id
      ${PERSON_TO_ASK_FOR}
     where o.id = any(${`{${leadIds.join(',')}}`}::uuid[])`)) as unknown as {
    lead_id: string;
    id: string;
    type: string;
    name: string;
    contact_id: string | null;
    contact_name: string | null;
    asked: boolean | null;
    phone: string | null;
    is_dnd: boolean | null;
    withdrawn: boolean;
  }[];
  for (const row of rows) {
    out.set(row.lead_id, {
      account: { id: row.id, type: row.type, name: row.name },
      contact:
        row.contact_id === null || row.contact_name === null
          ? null
          : { id: row.contact_id, name: row.contact_name },
      contactAsked: row.asked === true,
      phone: row.phone,
      phoneIsDnd: row.is_dnd === true,
      callConsentWithdrawn: row.withdrawn,
    });
  }
  return out;
}

/** For tests and admin tools: how many leads the caller can see. */
export async function countLeads(ctx: LeadContext): Promise<number> {
  const o = schema.opportunities;
  const [row] = await ctx.tx
    .select({ n: sql<number>`count(*)::int` })
    .from(o)
    .where(and(isNull(o.archivedAt), inArray(o.entityId, [...ctx.entityIds]), scopeFilter(ctx)));
  return row?.n ?? 0;
}
