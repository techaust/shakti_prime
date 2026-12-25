import {
  DomainError,
  hasGrant,
  type ItemVendorAsRead,
  type ItemVendorDto,
  type Principal,
  type VendorAddress,
  type VendorContactDto,
  type VendorDto,
  type VendorNamesakeDto,
  type VendorQuoteDto,
  type VendorQuoteStatus,
  type VendorSheetDto,
  VendorKindSchema,
} from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { matchKey } from '../../imports/leads';
import { istCalendarDate } from '../../numbering/financial-year';

/**
 * Readers of the vendor master and of supplier quotes (docs/03-roadmap-appendix/phase3.md §6.3).
 * The master's readers never touch `vendor_quotes`; the quote readers are called only after
 * `assertRateReader()`, and row security narrows them again to the quotes the caller may read.
 */

type VendorRow = typeof schema.vendors.$inferSelect;
type ContactRow = typeof schema.vendorContacts.$inferSelect;
type QuoteRow = typeof schema.vendorQuotes.$inferSelect;

/** Whether the caller reads the vendor master: `inventory.stock.read` or `procurement.po.write`. */
export function readsVendors(principal: Principal): boolean {
  return (
    hasGrant(principal.permissions, 'inventory.stock.read', 'own') ||
    hasGrant(principal.permissions, 'procurement.po.write', 'entity')
  );
}

/** Refuses a caller who may not read the vendor master, before any query runs. */
export function assertVendorReader(principal: Principal): void {
  if (!readsVendors(principal)) {
    throw new DomainError(
      'forbidden',
      `${principal.roleKey} reads no vendor: inventory.stock.read or procurement.po.write needed`,
      { permission: 'inventory.stock.read', scope: 'own' },
    );
  }
}

/** Whether the caller reads supplier rates. */
export function readsRates(principal: Principal): boolean {
  return hasGrant(principal.permissions, 'procurement.rate.read', 'entity');
}

/** Refuses a caller without `procurement.rate.read`, before any rate is read. */
export function assertRateReader(principal: Principal): void {
  if (!readsRates(principal)) {
    throw new DomainError('forbidden', `${principal.roleKey} lacks procurement.rate.read:entity`, {
      permission: 'procurement.rate.read',
      scope: 'entity',
    });
  }
}

/** The stored address as the DTO takes it: only the known lines, each a string. */
function toAddress(value: unknown): VendorAddress {
  const out: VendorAddress = {};
  if (value === null || typeof value !== 'object') return out;
  const raw = value as Record<string, unknown>;
  for (const key of ['line1', 'line2', 'city', 'pin'] as const) {
    const line = raw[key];
    if (typeof line === 'string' && line !== '') out[key] = line;
  }
  return out;
}

export function toVendorDto(row: VendorRow): VendorDto {
  return {
    id: row.id,
    name: row.name,
    gstin: row.gstin,
    stateCode: row.stateCode,
    pan: row.pan,
    address: toAddress(row.addressJson),
    paymentTermsDays: row.paymentTermsDays,
    leadTimeDays: row.leadTimeDays,
    kind: VendorKindSchema.parse(row.kind),
    isActive: row.isActive,
    notes: row.notes,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toContactDto(row: ContactRow): VendorContactDto {
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    phone: row.phoneE164,
    email: row.email,
    position: row.position,
  };
}

/** The vendor as the caller reads it, or `vendor_missing`. */
export async function readVendor(tx: RequestTx, vendorId: string): Promise<VendorRow> {
  const [row] = await tx
    .select()
    .from(schema.vendors)
    .where(eq(schema.vendors.id, vendorId))
    .limit(1);
  if (!row) {
    throw new DomainError('not_found', `vendor ${vendorId} is not readable`, {
      reason: 'vendor_missing',
    });
  }
  return row;
}

/** Names looked up per statement. */
const NAMES_PER_STATEMENT = 1000;
/** Vendors of one name put forward, at most. */
const MAX_NAMESAKES = 5;

/**
 * The active vendors the caller sees with each of these names, by `matchKey`: the names are
 * compared as an import of customers compares theirs, so `Ram Traders`, `RAM TRADERS.` and
 * `Ram-Traders` are one name. At most five a name. `archivedToo` adds the archived ones, after
 * them, and `exceptJob` leaves out the vendors that import has added itself. The vendor list is a
 * few hundred rows, so a statement reads it once rather than keeping a compared name of its own in
 * the table.
 */
export async function vendorsNamed(
  tx: RequestTx,
  names: readonly string[],
  options: { archivedToo?: boolean; exceptJob?: string } = {},
): Promise<Map<string, VendorNamesakeDto[]>> {
  const found = new Map<string, VendorNamesakeDto[]>();
  const keys = [...new Set(names.map(matchKey).filter((key) => key !== ''))];
  for (let start = 0; start < keys.length; start += NAMES_PER_STATEMENT) {
    const wanted = JSON.stringify(keys.slice(start, start + NAMES_PER_STATEMENT));
    const rows = (await tx.execute(sql`
      select w.key, v.id, v.name, v.gstin, v.address_json ->> 'city' as city,
             not v.is_active as archived
        from jsonb_array_elements_text(${wanted}::jsonb) as w(key)
        join vendors v on app.match_key(v.name) = w.key
       where (v.is_active or ${options.archivedToo === true})
         and not exists (select 1 from import_rows r
                          where r.created_id = v.id and r.job_id = ${options.exceptJob ?? null}::uuid)
       order by w.key, v.is_active desc, v.name, v.id`)) as unknown as (VendorNamesakeDto & {
      key: string;
    })[];
    for (const { key, ...vendor } of rows) {
      const list = found.get(key) ?? [];
      if (list.length < MAX_NAMESAKES) list.push(vendor);
      found.set(key, list);
    }
  }
  return found;
}

/** The vendors with these ids the caller sees, archived ones too, by id. */
export async function vendorNamesakes(
  tx: RequestTx,
  ids: readonly string[],
): Promise<Record<string, VendorNamesakeDto>> {
  if (ids.length === 0) return {};
  const v = schema.vendors;
  const rows = await tx
    .select({
      id: v.id,
      name: v.name,
      gstin: v.gstin,
      city: sql<string | null>`${v.addressJson} ->> 'city'`,
      archived: sql<boolean>`not ${v.isActive}`,
    })
    .from(v)
    .where(inArray(v.id, [...new Set(ids)]));
  return Object.fromEntries(rows.map((row) => [row.id, row]));
}

export async function readContacts(tx: RequestTx, vendorId: string): Promise<VendorContactDto[]> {
  const rows = await tx
    .select()
    .from(schema.vendorContacts)
    .where(eq(schema.vendorContacts.vendorId, vendorId))
    .orderBy(asc(schema.vendorContacts.position));
  return rows.map(toContactDto);
}

/** The vendor an item is bought from first, archived or not; null where none is marked. */
async function readPreferredVendor(
  tx: RequestTx,
  itemId: string,
): Promise<{ id: string; name: string } | null> {
  const iv = schema.itemVendors;
  const v = schema.vendors;
  const [vendor] = await tx
    .select({ id: v.id, name: v.name })
    .from(iv)
    .innerJoin(v, eq(v.id, iv.vendorId))
    .where(and(eq(iv.itemId, itemId), eq(iv.isPreferred, true)))
    .limit(1);
  return vendor ?? null;
}

/** What a vendor is to an item, and who the item's preferred vendor is, as they stand now. */
export async function readItemVendorFacts(
  tx: RequestTx,
  { vendorId, itemId }: { vendorId: string; itemId: string },
): Promise<ItemVendorAsRead> {
  const iv = schema.itemVendors;
  const [link] = await tx
    .select({ vendorItemCode: iv.vendorItemCode, isPreferred: iv.isPreferred })
    .from(iv)
    .where(and(eq(iv.vendorId, vendorId), eq(iv.itemId, itemId)))
    .limit(1);
  return {
    supplies: link !== undefined,
    vendorItemCode: link?.vendorItemCode ?? null,
    isPreferred: link?.isPreferred ?? false,
    preferredVendor: await readPreferredVendor(tx, itemId),
  };
}

/** How an item is bought today: its purchase unit, and how many of its stock unit one holds. */
const boughtColumns = {
  boughtUnit: sql<string>`coalesce(${schema.items.purchaseUnit}, ${schema.items.unit})`,
  boughtFactor: sql<string>`coalesce(${schema.items.purchaseUnitFactor}, 1.000)::numeric(12, 3)::text`,
};

/** The items a vendor supplies, by name; or one link when `itemId` is given. */
export async function readItemLinks(
  tx: RequestTx,
  vendorId: string,
  itemId?: string,
): Promise<ItemVendorDto[]> {
  const iv = schema.itemVendors;
  const i = schema.items;
  const rows = await tx
    .select({
      link: iv,
      item: {
        sku: i.sku,
        name: i.name,
        category: i.category,
        ...boughtColumns,
      },
    })
    .from(iv)
    .innerJoin(i, eq(i.id, iv.itemId))
    .where(
      itemId === undefined
        ? eq(iv.vendorId, vendorId)
        : and(eq(iv.vendorId, vendorId), eq(iv.itemId, itemId)),
    )
    .orderBy(asc(i.name), asc(iv.id));
  return rows.map((r) => ({
    id: r.link.id,
    vendorId: r.link.vendorId,
    itemId: r.link.itemId,
    sku: r.item.sku,
    itemName: r.item.name,
    category: r.item.category as ItemVendorDto['category'],
    unit: r.item.boughtUnit as ItemVendorDto['unit'],
    unitFactor: r.item.boughtFactor,
    vendorItemCode: r.link.vendorItemCode,
    isPreferred: r.link.isPreferred,
  }));
}

/**
 * The vendor sheet without a rate: the vendor, its people and the items it supplies. Built without
 * reading `vendor_quotes`, so no rate can reach it whoever calls it.
 */
export async function readVendorSheet(tx: RequestTx, vendorId: string): Promise<VendorSheetDto> {
  const vendor = await readVendor(tx, vendorId);
  return {
    vendor: toVendorDto(vendor),
    takenOffByUndo: vendor.archivedByImport !== null,
    contacts: await readContacts(tx, vendorId),
    items: await readItemLinks(tx, vendorId),
  };
}

/** Where a quote stands on `today` (an IST calendar date). */
export function quoteStatus(
  row: Pick<QuoteRow, 'validFrom' | 'validUntil' | 'withdrawnAt'>,
  today: string,
): VendorQuoteStatus {
  if (row.withdrawnAt !== null) return 'withdrawn';
  if (today < row.validFrom) return 'upcoming';
  if (today > row.validUntil) return 'expired';
  return 'live';
}

/** Today in IST, the day quotes are judged on. */
export function quoteDay(now: Date): string {
  return istCalendarDate(now);
}

/**
 * Supplier quotes for a holder of `procurement.rate.read` (checked here, and by row security on
 * every row): a vendor's, or one quote by id. Newest validity first.
 */
export async function readQuotes(
  tx: RequestTx,
  principal: Principal,
  now: Date,
  where: { vendorId: string } | { quoteId: string },
): Promise<VendorQuoteDto[]> {
  assertRateReader(principal);
  const q = schema.vendorQuotes;
  const v = schema.vendors;
  const i = schema.items;
  const rows = await tx
    .select({
      quote: q,
      vendorName: v.name,
      item: { sku: i.sku, name: i.name, ...boughtColumns },
    })
    .from(q)
    .innerJoin(v, eq(v.id, q.vendorId))
    .innerJoin(i, eq(i.id, q.itemId))
    .where('vendorId' in where ? eq(q.vendorId, where.vendorId) : eq(q.id, where.quoteId))
    .orderBy(desc(q.validUntil), asc(i.name), asc(q.id));
  const today = quoteDay(now);
  return rows.map((r) => ({
    id: r.quote.id,
    vendorId: r.quote.vendorId,
    vendorName: r.vendorName,
    itemId: r.quote.itemId,
    sku: r.item.sku,
    itemName: r.item.name,
    unit: r.quote.purchaseUnit as VendorQuoteDto['unit'],
    unitFactor: r.quote.unitFactor,
    packInUse:
      r.quote.purchaseUnit === r.item.boughtUnit && r.quote.unitFactor === r.item.boughtFactor,
    entityId: r.quote.entityId,
    rate: r.quote.rate,
    moq: r.quote.moq,
    leadTimeDays: r.quote.leadTimeDays,
    validFrom: r.quote.validFrom,
    validUntil: r.quote.validUntil,
    fileId: r.quote.fileId,
    status: quoteStatus(r.quote, today),
    recordedAt: r.quote.createdAt.toISOString(),
    withdrawnAt: r.quote.withdrawnAt?.toISOString() ?? null,
  }));
}
