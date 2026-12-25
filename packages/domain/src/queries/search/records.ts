import {
  CustomerSearchHitDto,
  DispatchSearchHitDto,
  hasGrant,
  OrderSearchHitDto,
  type Principal,
  ProjectSearchHitDto,
  PurchaseOrderSearchHitDto,
  QuoteSearchHitDto,
  QuoteStateSchema,
  RecordSearchDto,
  SearchInput,
  SerialSearchHitDto,
  StaffSearchHitDto,
  VendorSearchHitDto,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { checkPerson } from '../../command/run-command';
import { readAcrossCompanies, type CompanyRead } from '../across-companies';
import { searchPeople } from '../admin/search-people';
import { customerSearchQuery } from '../crm/search-customers';
import { staffSearchQuery } from '../hr/search-staff';
import { dispatchSearchQuery } from '../inventory/search-dispatches';
import { serialSearchQuery } from '../inventory/serial-search';
import { parseQueryInput } from '../parse-input';
import { readsOrders } from '../procurement/order-queries';
import {
  opensProcurement,
  purchaseOrderSearchQuery,
  vendorSearchQuery,
} from '../procurement/search-procurement';
import { projectSearchQuery } from '../projects/search-projects';
import { orderSearchQuery } from '../sales/list-orders';
import { quoteSearchQuery } from '../sales/list-quotes';
import {
  orderSearchWithoutPricesQuery,
  seesOrdersWithoutPrices,
} from '../sales/orders-without-prices';
import { shownQuoteState } from '../sales/quote-dto';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** The kinds one statement reads; team members are read beside it, for a user administrator. */
type Kind = Exclude<keyof RecordSearchDto, 'people'>;

/** A quote and an order as their own searches select them, by column name. */
const QuoteRow = z.object({
  id: z.string(),
  entity_id: z.number(),
  quote_no: z.string(),
  name: z.string(),
  state: QuoteStateSchema,
  valid_until: z.string(),
});
const OrderRow = z.object({
  id: z.string(),
  entity_id: z.number(),
  so_no: z.string(),
  name: z.string(),
  state: z.string(),
});

/** The query of each kind the caller may read and whose page the menu opens for them. */
function queriesOf(ctx: Ctx, input: { q: string; limit: number }): [Kind, SQL][] {
  const grants = ctx.principal.permissions;
  const leads = hasGrant(grants, 'crm.lead.read', 'own');
  const customers = hasGrant(grants, 'crm.account.read', 'own');
  const stock = hasGrant(grants, 'inventory.stock.read', 'entity');
  const out: [Kind, SQL][] = [];
  if (customers) out.push(['customers', customerSearchQuery(ctx, input)]);
  if (leads) out.push(['quotes', sql`${quoteSearchQuery(ctx, input)}`]);
  // An order's page asks for the reading of customers, as the menu does; row security then reads
  // the order with its lead or, for a dealer's, the dealer. Whoever sends the goods and reads no
  // lead finds every order of the company, without its prices.
  if (customers) {
    const orders = seesOrdersWithoutPrices(ctx.principal)
      ? orderSearchWithoutPricesQuery(input)
      : sql`${orderSearchQuery(ctx, input)}`;
    out.push(['orders', orders]);
  }
  if (hasGrant(grants, 'projects.read', 'own')) {
    out.push(['projects', projectSearchQuery(ctx, input)]);
  }
  if (stock) out.push(['dispatches', dispatchSearchQuery(ctx, input)]);
  if (opensProcurement(ctx)) {
    if (readsOrders(ctx.principal)) {
      out.push(['purchaseOrders', purchaseOrderSearchQuery(ctx, input)]);
    }
    out.push(['vendors', vendorSearchQuery(ctx, input)]);
  }
  if (stock) out.push(['serials', serialSearchQuery(ctx, input)]);
  if (hasGrant(grants, 'hr.leave.approve', 'team'))
    out.push(['staff', staffSearchQuery(ctx, input)]);
  return out;
}

/**
 * The statement `searchRecords` runs, or undefined for a caller who reads none of its kinds: one
 * row with a list per kind, each its own search under the caller's row security, so the box makes
 * one read of them however many kinds the caller may read. Unexecuted, so its plan can be read.
 */
export function recordSearchQuery(ctx: Ctx, input: { q: string; limit: number }): SQL | undefined {
  checkPerson(ctx.principal, 'search.records');
  const queries = queriesOf(ctx, input);
  if (queries.length === 0) return undefined;
  // jsonb_agg keeps the order of a sorted subquery it reads directly.
  const lists = queries.map(
    ([kind, query]) =>
      sql`(select coalesce(jsonb_agg(hit), '[]') from (${query}) hit) as ${sql.identifier(kind)}`,
  );
  return sql`select ${sql.join(lists, sql`, `)}`;
}

/**
 * The ⌘K search (docs/08-design-system.md §6, PRD RPT-03): the customers, quotes, orders,
 * projects, dispatches, purchase orders, vendors, serials and staff that match the typed text and,
 * for a user administrator, the team members; at most `limit` of each, the best match first. For people
 * only. A kind the caller may not read is empty, not refused, so a person who cannot see team
 * members still finds their customers. Row security decides every row.
 */
export async function searchRecords(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<RecordSearchDto> {
  const input = parseQueryInput(SearchInput, rawInput, 'search.records');
  const query = recordSearchQuery(ctx, input);
  const [row = {}] =
    query === undefined
      ? []
      : ((await ctx.tx.execute(query)) as unknown as Partial<Record<Kind, unknown[]>>[]);
  const hits = <T>(kind: Kind, one: (hit: unknown) => T): T[] => (row[kind] ?? []).map(one);
  return RecordSearchDto.parse({
    customers: hits('customers', (h) => CustomerSearchHitDto.parse(h)),
    quotes: hits('quotes', (h) => {
      const quote = QuoteRow.parse(h);
      return QuoteSearchHitDto.parse({
        id: quote.id,
        entityId: quote.entity_id,
        quoteNo: quote.quote_no,
        customerName: quote.name,
        state: shownQuoteState(quote.state, new Date(quote.valid_until), now),
      });
    }),
    orders: hits('orders', (h) => {
      const order = OrderRow.parse(h);
      return OrderSearchHitDto.parse({
        id: order.id,
        entityId: order.entity_id,
        soNo: order.so_no,
        customerName: order.name,
        state: order.state,
      });
    }),
    projects: hits('projects', (h) => ProjectSearchHitDto.parse(h)),
    dispatches: hits('dispatches', (h) => DispatchSearchHitDto.parse(h)),
    purchaseOrders: hits('purchaseOrders', (h) => PurchaseOrderSearchHitDto.parse(h)),
    vendors: hits('vendors', (h) => VendorSearchHitDto.parse(h)),
    serials: hits('serials', (h) => SerialSearchHitDto.parse(h)),
    staff: hits('staff', (h) => StaffSearchHitDto.parse(h)),
    people: hasGrant(ctx.principal.permissions, 'admin.users.write', 'all')
      ? await searchPeople(ctx, input)
      : [],
  });
}

/**
 * `searchRecords()` for a whole request, as the box makes it: a team reader of several companies
 * is answered company by company (`readAcrossCompanies()`), at once, so with All companies chosen
 * they find what they find in each company. Everyone else's search stays one read.
 */
export async function searchRecordsAcross(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown,
): Promise<RecordSearchDto> {
  const input = parseQueryInput(SearchInput, rawInput, 'search.records');
  const parts = await readAcrossCompanies(
    principal,
    ['crm.account.read', 'crm.lead.read', 'projects.read'],
    undefined,
    read,
    (ctx) => searchRecords(ctx, input),
  );
  const [only] = parts;
  return parts.length === 1 && only !== undefined ? only : mergeSearches(input, parts);
}

/** One search made of the same search in several companies; `limit` of each kind, best first. */
export function mergeSearches(
  input: { q: string; limit: number },
  parts: readonly RecordSearchDto[],
): RecordSearchDto {
  const merged = <T extends { id: string }>(
    of: (part: RecordSearchDto) => T[],
    name: (h: T) => string,
  ) => mergeHits(input, parts.map(of), name);
  return {
    customers: merged(
      (p) => p.customers,
      (h) => h.name,
    ),
    quotes: merged(
      (p) => p.quotes,
      (h) => h.quoteNo,
    ),
    orders: merged(
      (p) => p.orders,
      (h) => h.soNo,
    ),
    projects: merged(
      (p) => p.projects,
      (h) => h.projectNo,
    ),
    dispatches: merged(
      (p) => p.dispatches,
      (h) => String(h.dispatchNo),
    ),
    purchaseOrders: merged(
      (p) => p.purchaseOrders,
      (h) => h.poNo,
    ),
    vendors: merged(
      (p) => p.vendors,
      (h) => h.name,
    ),
    serials: merged(
      (p) => p.serials,
      (h) => h.serialNo,
    ),
    people: merged(
      (p) => p.people,
      (h) => h.displayName,
    ),
    staff: merged(
      (p) => p.staff,
      (h) => h.name,
    ),
  };
}

/**
 * Lists of one kind, each its company's best first, as one: each company's order is kept, and
 * among the companies' next hits the one whose name or number is the text comes first, then one
 * that starts with it, then the one highest in its own list. A record of two companies (a shared
 * customer, a vendor) is one hit, where it ranks best.
 */
export function mergeHits<T extends { id: string }>(
  { q, limit }: { q: string; limit: number },
  lists: readonly T[][],
  name: (hit: T) => string,
): T[] {
  const text = q.toLowerCase();
  const tier = (hit: T): number => {
    const own = name(hit).toLowerCase();
    return own === text ? 2 : own.startsWith(text) ? 1 : 0;
  };
  const next = lists.map(() => 0);
  const out = new Map<string, T>();
  while (out.size < limit) {
    let best: { list: number; at: number; hit: T } | undefined;
    lists.forEach((hits, list) => {
      const at = next[list] ?? 0;
      const hit = hits[at];
      if (hit === undefined) return;
      const ahead = best === undefined ? 1 : tier(hit) - tier(best.hit) || best.at - at;
      if (ahead > 0) best = { list, at, hit };
    });
    if (best === undefined) break;
    next[best.list] = best.at + 1;
    if (!out.has(best.hit.id)) out.set(best.hit.id, best.hit);
  }
  return [...out.values()];
}
