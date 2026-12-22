import {
  CustomerSearchHitDto,
  DispatchSearchHitDto,
  hasGrant,
  OrderSearchHitDto,
  ProjectSearchHitDto,
  PurchaseOrderSearchHitDto,
  QuoteSearchHitDto,
  QuoteStateSchema,
  RecordSearchDto,
  SearchInput,
  SerialSearchHitDto,
  VendorSearchHitDto,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { checkPerson } from '../../command/run-command';
import { searchPeople } from '../admin/search-people';
import { customerSearchQuery } from '../crm/search-customers';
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
  // An order is read with its lead or, for a dealer's, the dealer.
  if (leads || customers) out.push(['orders', sql`${orderSearchQuery(ctx, input)}`]);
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
 * projects, dispatches, purchase orders, vendors and serials that match the typed text and, for a
 * user administrator, the team members; at most `limit` of each, the best match first. For people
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
    people: hasGrant(ctx.principal.permissions, 'admin.users.write', 'all')
      ? await searchPeople(ctx, input)
      : [],
  });
}
