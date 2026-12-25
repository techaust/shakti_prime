// What a vendor supplies, as its page lists it (docs/runs/phase7/vs-buying.md, point 13): each item
// with the quotes in force, and what has to be asked for again. Nothing here compares rates.
import type { ItemCategory, ItemUnit, ItemVendorDto, VendorQuoteDto } from '@shakti/contracts';

/** An item the vendor supplies, with one of its quotes; without one for whoever reads no rates. */
export interface SuppliedRow {
  key: string;
  itemId: string;
  name: string;
  sku: string;
  unit: ItemUnit;
  /** Not known of an item that only a quote names. */
  kind: ItemCategory | undefined;
  /** The vendor's own code for it. */
  code: string | null;
  preferred: boolean;
  /** On the list of what the vendor supplies; an item may also be known from a quote alone. */
  listed: boolean;
  quote: VendorQuoteDto | undefined;
}

const inForce = (quote: VendorQuoteDto) => quote.status === 'live' || quote.status === 'upcoming';

/**
 * A row for each quote in force; an item with none has its latest that ended, or a row of its own.
 * `earlier` holds every other quote, the latest first.
 */
export function suppliedRows(
  items: readonly ItemVendorDto[],
  quotes: readonly VendorQuoteDto[],
): { rows: SuppliedRow[]; earlier: VendorQuoteDto[] } {
  const listed = new Set(items.map((item) => item.itemId));
  const about: Omit<SuppliedRow, 'key' | 'quote'>[] = items.map((item) => ({
    itemId: item.itemId,
    name: item.itemName,
    sku: item.sku,
    unit: item.unit,
    kind: item.category,
    code: item.vendorItemCode,
    preferred: item.isPreferred,
    listed: true,
  }));
  const known = new Set(listed);
  for (const quote of quotes.filter(inForce)) {
    if (known.has(quote.itemId)) continue;
    known.add(quote.itemId);
    const { itemId, itemName: name, sku, unit } = quote;
    about.push({
      itemId,
      name,
      sku,
      unit,
      kind: undefined,
      code: null,
      preferred: false,
      listed: false,
    });
  }
  const shown = new Set<string>();
  const rows = about.flatMap((item): SuppliedRow[] => {
    const own = quotes.filter((quote) => quote.itemId === item.itemId);
    const now = own.filter(inForce);
    const last = own
      .filter((quote) => quote.status === 'expired')
      .toSorted((a, b) => b.validUntil.localeCompare(a.validUntil))
      .slice(0, 1);
    const drawn = now.length > 0 ? now : last;
    if (drawn.length === 0) return [{ ...item, key: item.itemId, quote: undefined }];
    return drawn.map((quote) => {
      shown.add(quote.id);
      return { ...item, key: quote.id, quote };
    });
  });
  const earlier = quotes
    .filter((quote) => !shown.has(quote.id))
    .toSorted((a, b) => b.validUntil.localeCompare(a.validUntil));
  return { rows, earlier };
}

/** The items whose last quote has ended, so that a new one is asked for. */
export const endedRows = (rows: readonly SuppliedRow[]): SuppliedRow[] =>
  rows.filter((row) => row.listed && row.quote?.status === 'expired');
