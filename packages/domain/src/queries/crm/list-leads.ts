import {
  hasGrant,
  LeadListItemDto,
  type LeadSort,
  type Principal,
  type ScoreChanger,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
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
 * Runs a read in the caller's request context, narrowed to `entityIds` when they are given:
 * `executeQuery()` or `withRequestContext()` with the caller's principal bound.
 */
export type LeadRead = <T>(
  scope: { entityIds?: readonly number[] },
  fn: (ctx: LeadContext) => Promise<T>,
) => Promise<T>;

/**
 * The leads list of a whole request (`/leads`). A team belongs to one company, so a request for
 * several companies carries none, and a team reader would see only their own leads under "All
 * companies" (AUDIT M24). Their list is therefore read once per company, each read narrowed to it as
 * the board's is, so row security applies the team they lead there and the list shows exactly what
 * the boards of their companies show. Everyone else's list stays one read.
 */
export async function listLeadsAcross(
  principal: Principal,
  read: LeadRead,
  options: ListLeadsOptions = {},
): Promise<LeadPage> {
  const apart = readsTeamsApart(principal);
  if (!apart) return read({}, (ctx) => listLeads(ctx, options));
  const parts = await Promise.all(
    principal.entityIds.map((id) => read({ entityIds: [id] }, (ctx) => readLeads(ctx, options))),
  );
  return leadPage(options, parts);
}

/** A team reader of leads with a team in one or more of the several companies they act for. */
function readsTeamsApart(principal: Principal): boolean {
  return (
    principal.entityIds.length > 1 &&
    principal.teamId === undefined &&
    (principal.entityTeams ?? []).length > 0 &&
    hasGrant(principal.permissions, 'crm.lead.read', 'team') &&
    !hasGrant(principal.permissions, 'crm.lead.read', 'entity')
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
    page.map((r) => r.opportunity.accountId),
  );
  const changers = await scoreChangers(
    ctx,
    page.flatMap((r) =>
      r.opportunity.scoreChangedBy === null ? [] : [r.opportunity.scoreChangedBy],
    ),
  );
  const itemOf = (lead: (typeof page)[number]['opportunity']) => {
    const customer = customers.get(lead.accountId);
    if (customer === undefined) return undefined;
    const by = lead.scoreChangedBy;
    return LeadListItemDto.parse({
      ...toLeadDto(lead, customer.account, customer.contact, customer.phone),
      scoreChangedBy: by === null ? null : (changers.get(by) ?? null),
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
 * The customers of one page of leads: account, its one owner contact and that contact's main
 * phone, and whether the number may be offered for a call (not on the do-not-disturb list, and no
 * call consent withdrawn, as Account 360 reads them).
 */
async function customersOf(ctx: LeadContext, accountIds: readonly string[]) {
  const a = schema.accounts;
  const ac = schema.accountContacts;
  const c = schema.contacts;
  const p = schema.contactPhones;
  const out = new Map<
    string,
    {
      account: { id: string; type: string; name: string };
      contact: { id: string; name: string } | null;
      phone: string | null;
      phoneIsDnd: boolean;
      callConsentWithdrawn: boolean;
    }
  >();
  if (accountIds.length === 0) return out;
  const rows = await ctx.tx
    .select({
      account: { id: a.id, type: a.type, name: a.name },
      contactId: c.id,
      contactName: c.name,
      phone: p.e164,
      phoneIsDnd: p.isDnd,
      callConsentWithdrawn: callOptOutSql(sql`${a.id}`),
    })
    .from(a)
    // One owner per customer and one main phone per contact (unique indexes), so these joins
    // never repeat a customer; one whose owner or phone is not recorded yet still comes back.
    .leftJoin(ac, and(eq(ac.accountId, a.id), eq(ac.role, 'owner')))
    .leftJoin(c, eq(c.id, ac.contactId))
    .leftJoin(p, and(eq(p.contactId, c.id), eq(p.isPrimary, true)))
    .where(inArray(a.id, [...new Set(accountIds)]));
  for (const row of rows) {
    out.set(row.account.id, {
      account: row.account,
      contact:
        row.contactId === null || row.contactName === null
          ? null
          : { id: row.contactId, name: row.contactName },
      phone: row.phone,
      phoneIsDnd: row.phoneIsDnd === true,
      callConsentWithdrawn: row.callConsentWithdrawn,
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
