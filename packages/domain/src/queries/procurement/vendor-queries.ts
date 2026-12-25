import {
  CompareQuotesDto,
  COMPARE_EXPIRED_DAYS,
  CompareQuotesInput,
  DomainError,
  FindVendorsNamedInput,
  GetItemVendorFactsInput,
  GetVendorInput,
  ItemRefInput,
  ItemSuppliersDto,
  ItemVendorAsRead,
  ItemVendorRatesDto,
  ListItemVendorsInput,
  ListVendorsInput,
  VendorListPageDto,
  VendorSheetDto,
  VendorSheetWithQuotesDto,
  VendorsNamedDto,
  type CompareRowDto,
  type ItemCategory,
  type ItemUnit,
  type ItemVendorRateDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { containsPattern } from '../search-text';
import {
  vendorsNamed,
  assertRateReader,
  assertVendorReader,
  quoteDay,
  readItemVendorFacts,
  readQuotes,
  readsRates,
  readVendorSheet,
} from './vendor-read';

/**
 * Procurement's reads (docs/03-roadmap-appendix/phase3.md §6.3). The vendor list and the sheet
 * without quotes never read `vendor_quotes`; the quotes and the comparison are read only after the
 * caller's `procurement.rate.read` is checked, and row security narrows every quote row again to
 * the group's and the request's companies'.
 */

type QueryContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const VendorCursor = z.object({ name: z.string(), id: z.string() }).strict();

/**
 * Procurement › Vendors: by name, a page at a time, with how many items each supplies. Active
 * vendors only unless asked; the `(is_active, name, id)` index serves the default page.
 */
export async function listVendors(
  ctx: QueryContext,
  rawInput: unknown,
): Promise<VendorListPageDto> {
  assertVendorReader(ctx.principal);
  const input = parseQueryInput(ListVendorsInput, rawInput, 'procurement.vendors.list');
  const v = schema.vendors;
  const after = input.cursor === undefined ? undefined : decodeCursor(VendorCursor, input.cursor);
  const pattern = input.q === undefined ? undefined : containsPattern(input.q);
  const rows = await ctx.tx
    .select({
      id: v.id,
      name: v.name,
      gstin: v.gstin,
      stateCode: v.stateCode,
      city: sql<string | null>`${v.addressJson} ->> 'city'`,
      paymentTermsDays: v.paymentTermsDays,
      leadTimeDays: v.leadTimeDays,
      kind: v.kind,
      isActive: v.isActive,
      // qualified by hand: drizzle writes a bare column name inside a raw fragment
      itemCount: sql<number>`(select count(*)::int from item_vendors iv where iv.vendor_id = vendors.id)`,
    })
    .from(v)
    .where(
      and(
        input.includeArchived ? undefined : eq(v.isActive, true),
        pattern === undefined ? undefined : or(ilike(v.name, pattern), ilike(v.gstin, pattern)),
        after === undefined
          ? undefined
          : sql`(${v.name}, ${v.id}) > (${after.name}, ${after.id}::uuid)`,
      ),
    )
    .orderBy(asc(v.name), asc(v.id))
    .limit(input.limit + 1);
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return VendorListPageDto.parse({
    items: page,
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor({ name: last.name, id: last.id })
        : null,
  });
}

/**
 * The active vendors already on the list under a name (`vendorsNamed`), for the form that
 * adds a vendor without a GSTIN, which nothing else tells apart from one of the same name.
 */
export async function findVendorsNamed(
  ctx: QueryContext,
  rawInput: unknown,
): Promise<VendorsNamedDto> {
  assertVendorReader(ctx.principal);
  const input = parseQueryInput(FindVendorsNamedInput, rawInput, 'procurement.vendors.named');
  const found = await vendorsNamed(ctx.tx, [input.name]);
  return VendorsNamedDto.parse({ vendors: [...found.values()].flat() });
}

/**
 * The vendor sheet: the vendor, its people and the items it supplies, and, for a holder of
 * `procurement.rate.read`, the quotes they may read. A reader without the grant gets the shape
 * without quotes, built without reading them.
 */
export async function getVendor(
  ctx: QueryContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<VendorSheetDto | VendorSheetWithQuotesDto> {
  assertVendorReader(ctx.principal);
  const input = parseQueryInput(GetVendorInput, rawInput, 'procurement.vendors.get');
  const sheet = await readVendorSheet(ctx.tx, input.vendorId);
  if (!readsRates(ctx.principal)) return VendorSheetDto.parse(sheet);
  const quotes = await readQuotes(ctx.tx, ctx.principal, now, { vendorId: input.vendorId });
  return VendorSheetWithQuotesDto.parse({ ...sheet, quotes });
}

/**
 * What a vendor is to one item, and the item's preferred vendor whoever it is: what the form that
 * links the two shows, and sends with its press (`procurement.item_vendor.set`). No rate.
 */
export async function getItemVendorFacts(
  ctx: QueryContext,
  rawInput: unknown,
): Promise<ItemVendorAsRead> {
  assertVendorReader(ctx.principal);
  const input = parseQueryInput(GetItemVendorFactsInput, rawInput, 'procurement.item_vendors.get');
  return ItemVendorAsRead.strict().parse(await readItemVendorFacts(ctx.tx, input));
}

/** A rate of four decimals as a whole number of ten-thousandths, compared without floats. */
const rateUnits = (rate: string): bigint => BigInt(rate.replace('.', ''));

const CompareCursor = z.object({ name: z.string(), id: z.string() }).strict();

interface CellRow extends Record<string, unknown> {
  itemId: string;
  sku: string;
  itemName: string;
  category: string;
  unit: string;
  vendorId: string;
  vendorName: string;
  quoteId: string;
  entityId: number | null;
  rate: string;
  cellUnit: string;
  packInUse: boolean;
  moq: string | null;
  leadTimeDays: number | null;
  validUntil: string;
  live: boolean;
  fileId: string | null;
}

/**
 * A quote a company can use on `today`, over the alias `q` (vendor_quotes): the group's or the
 * company's, of an active vendor, not withdrawn, started, and live or ended at most `expiredDays`
 * ago. Row security narrows them again.
 */
function usableQuote(entityId: number, today: string, expiredDays: number): SQL {
  return sql`(q.entity_id is null or q.entity_id = ${entityId})
      and q.withdrawn_at is null
      and q.valid_from <= ${today}::date
      and q.valid_until >= ${today}::date - ${expiredDays}::int
      and exists (select 1 from vendors v where v.id = q.vendor_id and v.is_active)`;
}

/** Marks the lowest rate of an item's live quotes; every quote at that rate is lowest. */
function markLowest(live: { rate: string; isLowest: boolean }[]): void {
  const first = live[0];
  if (first === undefined) return;
  const lowest = live.reduce(
    (min, c) => (rateUnits(c.rate) < min ? rateUnits(c.rate) : min),
    rateUnits(first.rate),
  );
  for (const c of live) c.isLowest = rateUnits(c.rate) === lowest;
}

/**
 * Procurement › Compare: for one company, the items of a category down and the vendors with a
 * quote across, a page of `COMPARE_PAGE_ITEMS` items at a time by name. The database chooses each
 * cell (review M6): of an active vendor's quotes for the item (the group's or the company's, not
 * withdrawn, already started), the lowest live one, else the one that ended last within
 * `COMPARE_EXPIRED_DAYS`, shown expired. A quote given for a pack the item is no longer bought in
 * comes after every other of the vendor's, since its rate is of another number of goods. Archived vendors are left out (review L1). The lowest live
 * rate of each row is marked; an expired quote or one of another pack is never marked lowest. An item shows only when it
 * has a cell.
 */
export async function readQuoteComparison(
  ctx: QueryContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<CompareQuotesDto> {
  assertRateReader(ctx.principal);
  const input = parseQueryInput(CompareQuotesInput, rawInput, 'procurement.quotes.compare');
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const today = quoteDay(now);
  const after = input.cursor === undefined ? undefined : decodeCursor(CompareCursor, input.cursor);
  // The quotes a cell may show: live, or ended within the window.
  const shown = usableQuote(input.entityId, today, COMPARE_EXPIRED_DAYS);
  const rows = (await ctx.tx.execute(sql`
    with page as (
      select i.id, i.sku, i.name, i.category, coalesce(i.purchase_unit, i.unit) as unit,
             coalesce(i.purchase_unit_factor, 1) as factor
        from items i
       where i.archived_at is null
         ${input.category === undefined ? sql`` : sql`and i.category = ${input.category}`}
         ${after === undefined ? sql`` : sql`and (i.name, i.id) > (${after.name}, ${after.id}::uuid)`}
         and exists (select 1 from vendor_quotes q where q.item_id = i.id and ${shown})
       order by i.name, i.id
       limit ${input.limit + 1}
    )
    select p.id as "itemId", p.sku, p.name as "itemName", p.category, p.unit,
           c.vendor_id as "vendorId", v.name as "vendorName", c.id as "quoteId",
           c.entity_id as "entityId", c.rate::text as rate,
           c.purchase_unit as "cellUnit", c.in_use as "packInUse", c.moq::text as moq,
           c.lead_time_days as "leadTimeDays", c.valid_until::text as "validUntil", c.live,
           c.file_id as "fileId"
      from page p
      -- Each item's cells on their own, so the item's quotes are read by vendor_quotes_item_idx
      -- (EXPLAIN in the U1 fixes report).
      cross join lateral (
        select distinct on (q.vendor_id)
               q.vendor_id, q.id, q.entity_id, q.rate, q.moq, q.lead_time_days, q.valid_until,
               q.file_id, q.purchase_unit,
               (q.purchase_unit = p.unit and q.unit_factor = p.factor) as in_use,
               (q.valid_until >= ${today}::date) as live
          from vendor_quotes q
         where q.item_id = p.id and ${shown}
         order by q.vendor_id, (q.purchase_unit = p.unit and q.unit_factor = p.factor) desc,
                  (q.valid_until >= ${today}::date) desc,
                  case when q.valid_until >= ${today}::date then q.rate end asc,
                  q.valid_until desc, q.id
      ) c
      join vendors v on v.id = c.vendor_id
     order by p.name, p.id, v.name, v.id`)) as unknown as CellRow[];

  // The page's items in order; one more than the page says another page follows.
  const order: string[] = [];
  for (const r of rows) if (order.at(-1) !== r.itemId) order.push(r.itemId);
  const pageItems = new Set(order.slice(0, input.limit));
  const lastItem = order.length > input.limit ? order[input.limit - 1] : undefined;

  const vendors = new Map<string, string>();
  const items = new Map<string, CompareRowDto>();
  let lastName = '';
  for (const r of rows) {
    if (!pageItems.has(r.itemId)) continue;
    vendors.set(r.vendorId, r.vendorName);
    let item = items.get(r.itemId);
    if (item === undefined) {
      item = {
        itemId: r.itemId,
        sku: r.sku,
        itemName: r.itemName,
        category: r.category as ItemCategory,
        unit: r.unit as ItemUnit,
        cells: [],
      };
      items.set(r.itemId, item);
    }
    if (r.itemId === lastItem) lastName = r.itemName;
    item.cells.push({
      vendorId: r.vendorId,
      quoteId: r.quoteId,
      entityId: r.entityId,
      rate: r.rate,
      unit: r.cellUnit as ItemUnit,
      packInUse: r.packInUse,
      moq: r.moq,
      leadTimeDays: r.leadTimeDays,
      validUntil: r.validUntil,
      status: r.live ? 'live' : 'expired',
      isLowest: false,
      fileId: r.fileId,
    });
  }
  for (const item of items.values()) {
    markLowest(item.cells.filter((c) => c.status === 'live' && c.packInUse));
  }

  return CompareQuotesDto.parse({
    entityId: input.entityId,
    category: input.category ?? null,
    asOf: today,
    vendors: [...vendors.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
    rows: [...items.values()],
    nextCursor: lastItem === undefined ? null : encodeCursor({ name: lastName, id: lastItem }),
  });
}

/** Vendors of one item, at most: far more than any item has. */
const ITEM_VENDOR_LIMIT = 100;

/**
 * Who supplies one item, the preferred vendor first (vs-stock, the item's page): active vendors
 * with the days their record says, for every reader of the vendor master. `vendor_quotes` is not
 * read, so no rate can reach the answer.
 */
export async function listItemVendors(
  ctx: QueryContext,
  rawInput: unknown,
): Promise<ItemSuppliersDto> {
  assertVendorReader(ctx.principal);
  const input = parseQueryInput(ListItemVendorsInput, rawInput, 'procurement.item.vendors');
  const v = schema.vendors;
  const iv = schema.itemVendors;
  const vendors = await ctx.tx
    .select({
      vendorId: v.id,
      vendorName: v.name,
      vendorItemCode: iv.vendorItemCode,
      isPreferred: iv.isPreferred,
      leadTimeDays: v.leadTimeDays,
    })
    .from(iv)
    .innerJoin(v, eq(v.id, iv.vendorId))
    .where(and(eq(iv.itemId, input.itemId), eq(v.isActive, true)))
    .orderBy(desc(iv.isPreferred), asc(v.name), asc(v.id))
    .limit(ITEM_VENDOR_LIMIT);
  return ItemSuppliersDto.parse({ itemId: input.itemId, vendors });
}

/**
 * Every live quote for one item that a company can use in the pack it is bought in today, lowest
 * rate first, for a holder of
 * `procurement.rate.read` (vs-stock, the item's page). Which quotes count and which is lowest are
 * the comparison's own rules (`usableQuote()`, `markLowest()`).
 */
export async function listItemVendorRates(
  ctx: QueryContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<ItemVendorRatesDto> {
  assertRateReader(ctx.principal);
  const input = parseQueryInput(ItemRefInput, rawInput, 'procurement.item.rates');
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const asOf = quoteDay(now);
  const [item] = (await ctx.tx.execute(sql`
    select coalesce(purchase_unit, unit) as unit, coalesce(purchase_unit_factor, 1)::text as factor
      from items where id = ${input.itemId}`)) as unknown as { unit: string; factor: string }[];
  if (item === undefined) {
    throw new DomainError('not_found', 'item not found', { reason: 'stock_item_missing' });
  }
  const quotes = (await ctx.tx.execute(sql`
    select q.id as "quoteId", q.vendor_id as "vendorId", v.name as "vendorName",
           q.entity_id as "entityId", q.rate::text as rate, q.moq::text as moq,
           q.lead_time_days as "leadTimeDays", q.valid_until::text as "validUntil"
      from vendor_quotes q
      join vendors v on v.id = q.vendor_id
     where q.item_id = ${input.itemId} and ${usableQuote(input.entityId, asOf, 0)}
       and q.purchase_unit = ${item.unit} and q.unit_factor = ${item.factor}::numeric
     order by q.rate, v.name, q.valid_until desc, q.id
     limit ${ITEM_VENDOR_LIMIT}`)) as unknown as Omit<ItemVendorRateDto, 'isLowest'>[];
  const rates = quotes.map((q) => ({ ...q, isLowest: false }));
  markLowest(rates);
  return ItemVendorRatesDto.parse({ ...input, unit: item.unit, asOf, rates });
}
