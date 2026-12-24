import type { PurchaseOrderLineDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { compareQty } from './purchase-orders';
import { readReceipt, type LineEntry } from './receive-goods';

const cable = {
  id: 'cable',
  itemName: 'Solar cable',
  purchaseUnit: 'metre',
  unitFactor: '1.000',
  qty: '100.000',
  qtyReceived: '40.000',
  isSerialTracked: false,
  isDcr: false,
} as unknown as PurchaseOrderLineDto;
const pump = {
  ...cable,
  id: 'pump',
  itemName: 'Pump',
  qty: '2.000',
  qtyReceived: '0.000',
  isSerialTracked: true,
} as PurchaseOrderLineDto;
const panel = { ...pump, id: 'panel', itemName: 'Panel', isDcr: true } as PurchaseOrderLineDto;

const entry = (over: Partial<LineEntry> = {}): LineEntry => ({
  qty: '',
  binId: 'bin',
  serials: [],
  certificate: [],
  ...over,
});

describe('compareQty', () => {
  it('says how much a count is short or over, to three decimals', () => {
    expect(compareQty('60', '60.000')).toEqual({ kind: 'same' });
    expect(compareQty('2.5', '3')).toEqual({ kind: 'short', by: '0.5' });
    expect(compareQty('3.125', '3')).toEqual({ kind: 'over', by: '0.125' });
    expect(compareQty('many', '3')).toBeUndefined();
    expect(compareQty('-1', '3')).toBeUndefined();
  });
});

describe('readReceipt', () => {
  it('sends what was counted, with nothing short when it all came', () => {
    expect(readReceipt([cable], { cable: entry({ qty: '60' }) })).toEqual({
      ok: true,
      lines: [{ poLineId: 'cable', qty: '60', binId: 'bin' }],
      short: [],
    });
  });

  it('names each line that is short, one left empty by all it waits for', () => {
    const read = readReceipt([cable, pump], { cable: entry({ qty: '45.5' }), pump: entry() });
    expect(read).toEqual({
      ok: true,
      lines: [{ poLineId: 'cable', qty: '45.5', binId: 'bin' }],
      short: [
        { id: 'cable', item: 'Solar cable', came: '45.5', expected: '60', short: '14.5' },
        { id: 'pump', item: 'Pump', came: '0', expected: '2', short: '2' },
      ],
    });
  });

  it('stops a count over what is still to come, and says by how much', () => {
    expect(readReceipt([cable], { cable: entry({ qty: '61' }) })).toEqual({
      ok: false,
      problem: { key: 'over', item: 'Solar cable', over: '1' },
    });
  });

  it('asks for the count of a line whose serials were scanned, and never drops them', () => {
    const lines = { cable: entry({ qty: '60' }), pump: entry({ serials: ['A'] }) };
    expect(readReceipt([cable, pump], lines)).toEqual({
      ok: false,
      problem: { key: 'countMissing', item: 'Pump' },
    });
    expect(readReceipt([panel], { panel: entry({ certificate: ['DCR-1'] }) })).toMatchObject({
      problem: { key: 'countMissing' },
    });
    expect(readReceipt([pump], { pump: entry({ qty: '0', serials: ['A'] }) })).toMatchObject({
      problem: { key: 'serialsShort' },
    });
  });

  it('needs a serial for every unit counted, and carries the certificate number', () => {
    expect(readReceipt([pump], { pump: entry({ qty: '2', serials: ['A'] }) })).toEqual({
      ok: false,
      problem: { key: 'serialsShort', item: 'Pump' },
    });
    expect(
      readReceipt([panel], { panel: entry({ qty: '1', serials: ['A'], certificate: ['C'] }) }),
    ).toMatchObject({
      lines: [{ qty: '1', serialNos: ['A'], dcrCertificateNo: 'C' }],
      short: [{ came: '1', short: '1' }],
    });
  });

  it('refuses an empty receipt and a count that is not a number', () => {
    expect(readReceipt([cable], { cable: entry() })).toEqual({
      ok: false,
      problem: { key: 'nothing' },
    });
    expect(readReceipt([cable], { cable: entry({ qty: 'ten' }) })).toEqual({
      ok: false,
      problem: { key: 'qtyWrong', item: 'Solar cable' },
    });
  });
});
