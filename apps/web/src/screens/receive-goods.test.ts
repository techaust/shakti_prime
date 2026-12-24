import type { PurchaseOrderLineDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { compareQty } from './purchase-orders';
import { movedOn, readReceipt, serialsMissing, type LineEntry } from './receive-goods';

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
      lines: [{ poLineId: 'cable', qty: '60', binId: 'bin' }],
      short: [],
      problems: [],
    });
  });

  it('names each line that is short, one left empty by all it waits for', () => {
    const read = readReceipt([cable, pump], { cable: entry({ qty: '45.5' }), pump: entry() });
    expect(read).toEqual({
      lines: [{ poLineId: 'cable', qty: '45.5', binId: 'bin' }],
      short: [
        { id: 'cable', item: 'Solar cable', came: '45.5', expected: '60', short: '14.5' },
        { id: 'pump', item: 'Pump', came: '0', expected: '2', short: '2' },
      ],
      problems: [],
    });
  });

  it('stops a count over what is still to come, and says by how much', () => {
    expect(readReceipt([cable], { cable: entry({ qty: '61' }) })).toEqual({
      lines: [],
      short: [],
      problems: [{ id: 'cable', box: 'qty', key: 'over', over: '1' }],
    });
  });

  it('takes a count with its thousands grouped, and sends it plain', () => {
    const drum = { ...cable, qty: '1500.000', qtyReceived: '0.000' };
    expect(readReceipt([drum], { cable: entry({ qty: '1,000' }) })).toEqual({
      lines: [{ poLineId: 'cable', qty: '1000', binId: 'bin' }],
      short: [{ id: 'cable', item: 'Solar cable', came: '1000', expected: '1500', short: '500' }],
      problems: [],
    });
    const many = { ...pump, qty: '1200.000' };
    expect(serialsMissing(many, entry({ qty: '1,000', serials: ['A'] }))).toBe(999);
    expect(readReceipt([cable], { cable: entry({ qty: '1.0.0' }) }).problems).toEqual([
      { id: 'cable', box: 'qty', key: 'qtyWrong' },
    ]);
  });

  it('says of a line somebody else received whole that it is in already', () => {
    const whole = { ...cable, qtyReceived: '100.000' };
    expect(readReceipt([whole], { cable: entry({ qty: '60' }) })).toMatchObject({
      lines: [],
      problems: [{ id: 'cable', box: 'qty', key: 'allIn' }],
    });
    expect(readReceipt([whole, pump], { cable: entry(), pump: entry() }).problems).toEqual([
      { id: 'cable', box: 'qty', key: 'nothing' },
    ]);
  });

  it('asks for the count of a line whose serials were scanned, and never drops them', () => {
    const lines = { cable: entry({ qty: '60' }), pump: entry({ serials: ['A'] }) };
    expect(readReceipt([cable, pump], lines).problems).toEqual([
      { id: 'pump', box: 'qty', key: 'countMissing' },
    ]);
    expect(readReceipt([panel], { panel: entry({ certificate: ['DCR-1'] }) }).problems).toEqual([
      { id: 'panel', box: 'qty', key: 'countMissing' },
    ]);
    expect(readReceipt([pump], { pump: entry({ qty: '0', serials: ['A'] }) }).problems).toEqual([
      { id: 'pump', box: 'serials', key: 'serialsOver', count: 1 },
    ]);
  });

  it('needs a serial for every unit counted, no more, and carries the certificate number', () => {
    const problems = (qty: string, serials: string[]) =>
      readReceipt([pump], { pump: entry({ qty, serials }) }).problems;
    expect(problems('2', ['A'])).toEqual([
      { id: 'pump', box: 'serials', key: 'serialsShort', count: 1 },
    ]);
    expect(problems('1', ['A', 'B'])).toEqual([
      { id: 'pump', box: 'serials', key: 'serialsOver', count: 1 },
    ]);
    expect(problems('1.5', [])).toEqual([{ id: 'pump', box: 'qty', key: 'wholeUnits' }]);
    expect(
      readReceipt([panel], { panel: entry({ qty: '1', serials: ['A'], certificate: ['C'] }) }),
    ).toMatchObject({
      lines: [{ qty: '1', serialNos: ['A'], dcrCertificateNo: 'C' }],
      short: [{ came: '1', short: '1' }],
      problems: [],
    });
  });

  it('refuses an empty receipt and a count that is not a number', () => {
    expect(readReceipt([cable], { cable: entry() }).problems).toEqual([
      { id: 'cable', box: 'qty', key: 'nothing' },
    ]);
    expect(readReceipt([cable], { cable: entry({ qty: 'ten' }) }).problems).toEqual([
      { id: 'cable', box: 'qty', key: 'qtyWrong' },
    ]);
  });
});

describe('serialsMissing', () => {
  it('counts the serials a line still waits for, in the unit they are kept in', () => {
    expect(serialsMissing(pump, entry({ qty: '2', serials: ['A'] }))).toBe(1);
    expect(serialsMissing({ ...pump, unitFactor: '10.000' }, entry({ qty: '2' }))).toBe(20);
    expect(serialsMissing(pump, entry())).toBe(0);
    expect(serialsMissing(cable, entry({ qty: '60' }))).toBe(0);
  });
});

describe('movedOn', () => {
  const receipt = (id: string, state: 'posted' | 'reversed', at: string) => ({
    id,
    grnNo: `GRN-${id}`,
    state,
    byName: 'Mahendra',
    at,
    lines: [],
  });
  const order = (qtyReceived: string) => ({ lines: [{ ...cable, qtyReceived }, pump] }) as never;

  it('says what is in now, line by line, and who saved it or took it back since', () => {
    const before = {
      order: order('40.000'),
      receipts: [receipt('1', 'posted', '2026-12-24T05:00:00.000Z')],
    };
    expect(movedOn(before, before)).toEqual({ lines: [], receipts: [] });
    const now = {
      order: order('60.000'),
      receipts: [
        receipt('1', 'reversed', '2026-12-24T06:00:00.000Z'),
        receipt('2', 'posted', '2026-12-24T07:00:00.000Z'),
      ],
    };
    const moved = movedOn(before, now);
    expect(moved.lines).toEqual([{ id: 'cable', item: 'Solar cable', was: '40', now: '60' }]);
    expect(moved.receipts.map((r) => [r.grnNo, r.reversed])).toEqual([
      ['GRN-2', false],
      ['GRN-1', true],
    ]);
  });
});
