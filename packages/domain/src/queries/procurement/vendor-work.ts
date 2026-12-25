import {
  BUYING_TAB_COUNT_LIMIT,
  IdSchema,
  ListVendorWorkInput,
  VendorTabsDto,
  VendorWorkPageDto,
  type VendorWorkRowDto,
  type VendorWorkView,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { istCalendarDate } from '../../numbering/financial-year';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { containsPattern } from '../search-text';
import { readsOrders } from './order-queries';
import { buyingCompanies, purchaseWorkOnly, purchaseWorkRows, uuids } from './purchase-work';
import { assertVendorReader } from './vendor-read';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const NameCursor = z.object({ name: z.string(), id: IdSchema }).strict();

/** The vendors of a tab, over the alias `v`. */
function vendorsOf(view: VendorWorkView): SQL {
  switch (view) {
    case 'suppliers':
      return sql`(v.is_active and v.kind = 'supplier')`;
    case 'contractors':
      return sql`(v.is_active and v.kind = 'contractor')`;
    case 'archived':
      return sql`not v.is_active`;
  }
}

/**
 * Buying › Vendors (docs/runs/phase7/vs-buying.md, B4), a page of one tab by name: whom to call, the
 * kinds of goods it supplies, its days to deliver, and, for whoever reads purchase orders, how many are
 * open with it and late in the companies of the request. The vendors are the group's one list; the
 * orders never go past the caller's companies. No rate and no quote is read. The orders of a page
 * are counted in one read.
 */
export async function listVendorWork(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<VendorWorkPageDto> {
  assertVendorReader(ctx.principal);
  const input = parseQueryInput(ListVendorWorkInput, rawInput, 'procurement.vendors.work');
  const after = input.cursor === undefined ? undefined : decodeCursor(NameCursor, input.cursor);
  const pattern = input.search === undefined ? undefined : containsPattern(input.search);
  const rows = (await ctx.tx.execute(sql`
    select v.id, v.name, v.address_json ->> 'city' as city, v.kind, v.is_active as "isActive",
           v.lead_time_days as "leadTimeDays", c.person, coalesce(g.goods, '[]') as goods
      from (select * from vendors v
             where ${vendorsOf(input.view)}
               ${after === undefined ? sql`` : sql`and (v.name, v.id) > (${after.name}, ${after.id}::uuid)`}
               ${
                 input.category === undefined
                   ? sql``
                   : sql`and exists (select 1 from item_vendors iv join items i on i.id = iv.item_id
                                      where iv.vendor_id = v.id and i.category = ${input.category})`
               }
               ${
                 pattern === undefined
                   ? sql``
                   : sql`and (v.name ilike ${pattern} or v.gstin ilike ${pattern}
                              or v.address_json ->> 'city' ilike ${pattern}
                              or v.id in (select iv.vendor_id from item_vendors iv
                                            join items i on i.id = iv.item_id
                                           where i.name ilike ${pattern}
                                              or i.sku ilike ${pattern}))`
               }
             order by v.name, v.id
             limit ${input.limit + 1}) v
      left join lateral (
        select json_build_object('name', vc.name, 'role', vc.role, 'phone', vc.phone_e164) as person
          from vendor_contacts vc where vc.vendor_id = v.id order by vc.position limit 1) c on true
      left join lateral (
        select json_agg(k.category order by k.n desc, k.category) as goods
          from (select i.category, count(*) as n
                  from item_vendors iv join items i on i.id = iv.item_id
                 where iv.vendor_id = v.id group by i.category) k) g on true
     order by v.name, v.id`)) as unknown as Omit<VendorWorkRowDto, 'orders'>[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  const orders = await openOrdersOf(
    ctx,
    page.map((v) => v.id),
    now,
  );
  return VendorWorkPageDto.parse({
    items: page.map((v) => ({
      ...v,
      orders: orders === null ? null : (orders.get(v.id) ?? { open: 0, late: 0 }),
    })),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor({ name: last.name, id: last.id })
        : null,
  });
}

/**
 * How many orders are open with each vendor, by the rule of the vendor's own list of them
 * (`listPurchaseWork()` in the view `open`), and how many of them are late. One the vendor was never
 * sent is not late, as on its own page; null for a caller who reads no purchase order.
 */
async function openOrdersOf(
  ctx: Ctx,
  vendorIds: readonly string[],
  now: Date,
): Promise<Map<string, { open: number; late: number }> | null> {
  if (!readsOrders(ctx.principal)) return null;
  if (vendorIds.length === 0) return new Map();
  const day = istCalendarDate(now);
  const rows = (await ctx.tx.execute(sql`
    select p.vendor_id as "vendorId", count(*)::int as open,
           (count(*) filter (where p.state <> 'approved' and ${purchaseWorkOnly('late', day)}))::int
             as late
      from purchase_orders p
     where p.entity_id = any(${buyingCompanies(ctx)}) and ${purchaseWorkRows('open', day)}
       and p.vendor_id = any(${uuids(vendorIds)})
     group by p.vendor_id`)) as unknown as { vendorId: string; open: number; late: number }[];
  return new Map(rows.map((r) => [r.vendorId, { open: r.open, late: r.late }]));
}

/** The numbers beside the tabs of Vendors, each up to `BUYING_TAB_COUNT_LIMIT`. */
export async function readVendorTabs(ctx: Ctx): Promise<VendorTabsDto> {
  assertVendorReader(ctx.principal);
  const counted = (view: VendorWorkView): SQL => sql`(
      select count(*)::int from (
        select 1 from vendors v where ${vendorsOf(view)} limit ${BUYING_TAB_COUNT_LIMIT}) x)`;
  const [row] = (await ctx.tx.execute(sql`
    select ${counted('suppliers')} as suppliers, ${counted('contractors')} as contractors,
           ${counted('archived')} as archived`)) as unknown as VendorTabsDto[];
  return VendorTabsDto.parse(row);
}
