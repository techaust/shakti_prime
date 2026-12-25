import type { ItemVendorDto, VendorQuoteDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { endedRows, suppliedRows } from './vendor-supplies';

const id = (n: number) => `01990000-0000-7000-8000-00000000d${String(n).padStart(3, '0')}`;
const item = (n: number, over: Partial<ItemVendorDto> = {}): ItemVendorDto => ({
  id: id(100 + n),
  vendorId: id(1),
  itemId: id(n),
  sku: `SKU-${String(n)}`,
  itemName: `Item ${String(n)}`,
  category: 'pump',
  unit: 'nos',
  unitFactor: '1.000',
  vendorItemCode: null,
  isPreferred: false,
  ...over,
});
const quote = (n: number, of: number, over: Partial<VendorQuoteDto> = {}): VendorQuoteDto => ({
  id: id(200 + n),
  vendorId: id(1),
  vendorName: 'Marudhar Pumps',
  itemId: id(of),
  sku: `SKU-${String(of)}`,
  itemName: `Item ${String(of)}`,
  unit: 'nos',
  unitFactor: '1.000',
  packInUse: true,
  entityId: 1,
  rate: '100.0000',
  moq: null,
  leadTimeDays: null,
  validFrom: '2030-01-01',
  validUntil: '2030-03-31',
  fileId: null,
  status: 'live',
  recordedAt: '2030-01-01T06:00:00.000Z',
  withdrawnAt: null,
  ...over,
});

describe('what a vendor supplies', () => {
  it('is a row for each quote in force, with the item once when it has none', () => {
    const { rows, earlier } = suppliedRows(
      [item(1, { vendorItemCode: 'P-1', isPreferred: true }), item(2)],
      [quote(1, 1), quote(2, 1, { entityId: null, status: 'upcoming' })],
    );
    expect(rows.map((row) => [row.itemId, row.quote?.id])).toEqual([
      [id(1), id(201)],
      [id(1), id(202)],
      [id(2), undefined],
    ]);
    expect(rows[0]).toMatchObject({ code: 'P-1', preferred: true, listed: true, kind: 'pump' });
    expect(earlier).toEqual([]);
  });

  it('shows the latest quote that ended while there is no other, and asks for a new one', () => {
    const { rows, earlier } = suppliedRows(
      [item(1), item(2)],
      [
        quote(1, 1, { status: 'expired', validUntil: '2030-01-31' }),
        quote(2, 1, { status: 'expired', validUntil: '2030-02-28' }),
        quote(3, 2),
        quote(4, 2, { status: 'expired', validUntil: '2030-02-10' }),
        quote(5, 2, { status: 'withdrawn' }),
      ],
    );
    expect(rows.map((row) => row.quote?.id)).toEqual([id(202), id(203)]);
    expect(endedRows(rows).map((row) => row.itemId)).toEqual([id(1)]);
    // Every other quote stays to be read, the latest first.
    expect(earlier.map((one) => one.id)).toEqual([id(205), id(204), id(201)]);
  });

  it('keeps an item that only a quote in force names, and asks for none of an item taken off', () => {
    const { rows, earlier } = suppliedRows(
      [],
      [quote(1, 1), quote(2, 2, { status: 'expired' }), quote(3, 3, { status: 'withdrawn' })],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ itemId: id(1), listed: false, kind: undefined });
    expect(endedRows(rows)).toEqual([]);
    expect(earlier.map((one) => one.id).toSorted()).toEqual([id(202), id(203)]);
  });
});
