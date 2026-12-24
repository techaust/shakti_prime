import { describe, expect, it } from 'vitest';
import { formatQty } from './inventory';
import type { StockCountReviewLineDto, StockCountSheetRowDto } from '@shakti/contracts';
import {
  ALL_BINS_UP_TO,
  countBins,
  countedQtyFromTyped,
  countsAsk,
  countHref,
  countReviewHref,
  countSheetHref,
  countStateTone,
  formatSignedQty,
  linesChangingStock,
  resolveSerial,
  foundOutsideCount,
  reviewItems,
  shownBin,
  statesOf,
} from './stock-counts';

const BIN_A = '01990000-0000-7000-8000-00000000000a';
const BIN_B = '01990000-0000-7000-8000-00000000000b';

/** A sheet row of an item in a bin, in the given state. */
function row(binId: string, state: StockCountSheetRowDto['state'], n = 0): StockCountSheetRowDto {
  return {
    binId,
    binCode: binId === BIN_A ? 'A1' : 'B1',
    itemId: `01990000-0000-7000-8000-${String(n).padStart(12, '0')}`,
    sku: `SKU-${String(n)}`,
    itemName: `Item ${String(n)}`,
    unit: 'nos',
    isSerialTracked: false,
    serialPattern: null,
    state,
    countedQty: state === 'counted' ? '1.000' : null,
    serialNos: null,
  };
}

describe('stock count screens', () => {
  it('link a count, its review and its sheet in the count’s company', () => {
    const id = '01990000-0000-7000-8000-000000000001';
    expect(countHref(2, id)).toBe(`/inventory/counts/${id}?company=2`);
    expect(countReviewHref(2, id)).toBe(`/inventory/counts/${id}/review?company=2`);
    expect(countSheetHref(2, id)).toBe(`/inventory/counts/${id}/sheet?company=2`);
  });

  it('link a count on one bin', () => {
    expect(countHref(1, 'c', BIN_A)).toBe(`/inventory/counts/c?company=1&bin=${BIN_A}`);
  });

  it('list the bins of a sheet in order, each with its items left', () => {
    const rows = [row(BIN_A, 'counted', 1), row(BIN_A, 'to_count', 2), row(BIN_B, 'recount', 3)];
    expect(countBins(rows)).toEqual([
      { binId: BIN_A, binCode: 'A1', left: 1 },
      { binId: BIN_B, binCode: 'B1', left: 1 },
    ]);
  });

  it('show every bin of a small count, and one bin of a large one', () => {
    const small = [row(BIN_A, 'counted', 1), row(BIN_B, 'to_count', 2)];
    expect(shownBin(small, undefined)).toBeNull();
    expect(shownBin(small, BIN_B)).toBe(BIN_B);
    // A bin the sheet does not have is not shown.
    expect(shownBin(small, '01990000-0000-7000-8000-0000000000ff')).toBeNull();
    const large = [
      ...Array.from({ length: ALL_BINS_UP_TO }, (_, n) => row(BIN_A, 'counted', n)),
      row(BIN_B, 'to_count', ALL_BINS_UP_TO),
    ];
    // The first bin with items left.
    expect(shownBin(large, undefined)).toBe(BIN_B);
    expect(shownBin(large, BIN_A)).toBe(BIN_A);
    const done = large.map((r) => ({ ...r, state: 'counted' as const }));
    expect(shownBin(done, undefined)).toBe(BIN_A);
  });

  it('give each state its badge tone', () => {
    expect(countStateTone('open')).toBe('neutral');
    expect(countStateTone('counting')).toBe('info');
    expect(countStateTone('review')).toBe('warning');
    expect(countStateTone('posted')).toBe('success');
    expect(countStateTone('cancelled')).toBe('neutral');
  });

  it('count the lines a post changes: over and short, never a match or an uncounted one', () => {
    const lines = ['2.000', '-1.000', '0.000', '-0.000', null].map((variance) => ({ variance }));
    expect(linesChangingStock(lines)).toBe(2);
    expect(linesChangingStock([])).toBe(0);
  });

  it('take a counted quantity of zero or more with up to three decimals', () => {
    expect(countedQtyFromTyped(' 38 ')).toBe('38');
    expect(countedQtyFromTyped('0')).toBe('0');
    expect(countedQtyFromTyped('1,250.5')).toBe('1250.5');
    expect(countedQtyFromTyped('2.125')).toBe('2.125');
    expect(countedQtyFromTyped('2.1255')).toBeUndefined();
    expect(countedQtyFromTyped('-1')).toBeUndefined();
    expect(countedQtyFromTyped('')).toBeUndefined();
    expect(countedQtyFromTyped('ten')).toBeUndefined();
    expect(countedQtyFromTyped('1234567890')).toBeUndefined();
  });

  it('resolve a scanned or typed serial in the scan field’s shape', () => {
    expect(resolveSerial('  ', [], null)).toEqual({ status: 'empty' });
    expect(resolveSerial(' SP-001 ', [], null)).toEqual({ status: 'ok', code: 'SP-001' });
    // A repeat in any case is the same serial.
    expect(resolveSerial('sp-001', ['SP-001'], null)).toEqual({
      status: 'repeat',
      code: 'sp-001',
    });
    // The item's pattern is anchored at both ends.
    expect(resolveSerial('SP-001', [], 'SP-\\d{3}')).toEqual({ status: 'ok', code: 'SP-001' });
    expect(resolveSerial('XSP-0011', [], 'SP-\\d{3}')).toEqual({
      status: 'pattern',
      code: 'XSP-0011',
    });
    // A pattern that does not compile checks nothing.
    expect(resolveSerial('anything', [], '([')).toEqual({ status: 'ok', code: 'anything' });
    expect(resolveSerial('anything', [], '')).toEqual({ status: 'ok', code: 'anything' });
  });

  it('show a difference with its sign, and zero with none', () => {
    expect(formatSignedQty('2.000', formatQty)).toBe('+2');
    expect(formatSignedQty('-1.500', formatQty)).toBe('-1.5');
    expect(formatSignedQty('-123456.000', formatQty)).toBe('-1,23,456');
    expect(formatSignedQty('0.000', formatQty)).toBe('0');
    expect(formatSignedQty('-0.000', formatQty)).toBe('0');
  });
});

/** A review line that matches the records, with what a case changes. */
const reviewed = (over: Partial<StockCountReviewLineDto>): StockCountReviewLineDto => ({
  lineId: BIN_A,
  binId: BIN_A,
  binCode: 'A1',
  itemId: BIN_B,
  sku: 'SKU-1',
  itemName: 'Pump',
  unit: 'nos',
  serialId: null,
  serialNo: null,
  expectedAtStart: '40.000',
  movedDuringCount: '0.000',
  expectedAtCount: '40.000',
  firstCount: '40.000',
  recount: null,
  counted: '40.000',
  recountOpen: false,
  variance: '0.000',
  foundFrom: null,
  value: null,
  postRefusal: null,
  ...over,
});

describe('the counts list’s address', () => {
  it('names a tab, and a state names its own tab', () => {
    expect(countsAsk(undefined, undefined)).toEqual({ view: 'open' });
    expect(countsAsk('finished', undefined)).toEqual({ view: 'finished' });
    expect(countsAsk('open', 'posted')).toEqual({ view: 'finished', state: 'posted' });
    expect(countsAsk(undefined, 'review')).toEqual({ view: 'open', state: 'review' });
    expect(countsAsk(undefined, 'nothing')).toEqual({ view: 'open' });
  });

  it('puts every state on one tab', () => {
    expect(statesOf('open')).toEqual(['open', 'counting', 'review']);
    expect(statesOf('finished')).toEqual(['posted', 'cancelled']);
  });
});

describe('reviewItems()', () => {
  it('reads one line as it stands', () => {
    const [item] = reviewItems([reviewed({ counted: '38.500', variance: '-1.500' })]);
    expect(item).toMatchObject({ counted: '38.500', difference: '-1.500', differs: true });
    expect(reviewItems([])).toEqual([]);
  });

  it('puts an item’s serial numbers together, and names the missing and the extra', () => {
    const serial = (serialNo: string, expected: string, counted: string, variance: string) =>
      reviewed({
        lineId: serialNo,
        serialId: BIN_B,
        serialNo,
        expectedAtCount: expected,
        counted,
        variance,
        value: '-100.00',
      });
    const items = reviewItems([
      serial('S-1', '1.000', '1.000', '0.000'),
      serial('S-2', '1.000', '0.000', '-1.000'),
      serial('S-3', '0.000', '1.000', '1.000'),
      reviewed({ binId: BIN_B, binCode: 'B1' }),
    ]);
    expect(items).toHaveLength(2);
    // One missing and one too many: the number agrees, and it differs all the same.
    expect(items[0]).toMatchObject({
      expected: '2.000',
      counted: '2.000',
      difference: '0.000',
      differs: true,
      missing: ['S-2'],
      extra: ['S-3'],
      value: '-300.00',
    });
    expect(items[1]).toMatchObject({ binCode: 'B1', differs: false, value: null });
  });

  it('names the bin the records had a serial number in, and whether that bin is counted too', () => {
    const found = (serialNo: string, inCount: boolean) =>
      reviewed({
        lineId: serialNo,
        serialId: BIN_B,
        serialNo,
        foundFrom: { binCode: 'A2', hubCode: 'SH-1', hubName: 'Roadside shed', inCount },
      });
    const [item] = reviewItems([found('SP-004', false)]);
    expect(item?.found).toEqual([
      { serialNo: 'SP-004', binCode: 'A2', hubName: 'Roadside shed', inCount: false },
    ]);
    // Counted too: its own line takes it out of the old bin, so the net value needs no words.
    expect(foundOutsideCount(reviewItems([found('SP-004', false)]))).toBe(true);
    expect(foundOutsideCount(reviewItems([found('SP-004', true)]))).toBe(false);
    expect(foundOutsideCount(reviewItems([reviewed({})]))).toBe(false);
  });

  it('gives no sum while a part is not counted, and keeps why it cannot post', () => {
    const [item] = reviewItems([
      reviewed({ lineId: 'a' }),
      reviewed({ lineId: 'b', counted: null, variance: null, recountOpen: true }),
    ]);
    expect(item).toMatchObject({ counted: null, difference: null, recountOpen: true });
  });

  it('shows the first count of an item counted twice', () => {
    const [item] = reviewItems([reviewed({ firstCount: '38.000', recount: '40.000' })]);
    expect(item).toMatchObject({ countedTwice: true, firstCount: '38.000' });
  });
});
