import type { PurchaseOrderDto, PurchaseOrderWithRatesDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  followed,
  movedLines,
  savedDraft,
  storedRate,
  type DraftBoxes,
  type SavedDraft,
} from './order-moved';

const line = (itemId: string, qty: string, unitRate: string | null = null) => ({
  id: `line-${itemId}`,
  itemId,
  itemName: `Item ${itemId}`,
  sku: itemId,
  purchaseUnit: 'nos',
  qty,
  unitRate,
});
const order = (over: object = {}) =>
  ({
    id: 'order',
    vendorId: 'v',
    vendorName: 'Rajputana Cables',
    deliverToWarehouseId: 'north',
    hubName: 'North godown',
    expectedAt: '2026-12-30',
    notes: null,
    lines: [line('a', '10.000', '68.5000'), line('b', '4.000')],
    totals: null,
    ...over,
  }) as unknown as PurchaseOrderWithRatesDto;

const boxesOf = (draft: SavedDraft): DraftBoxes => ({
  hubId: draft.hubId,
  expected: { iso: draft.expectedAt ?? undefined, text: '', from: draft.expectedAt ?? undefined },
  notes: draft.notes ?? '',
  lines: draft.lines,
});
const was = savedDraft(order());
const qtys = (boxes: DraftBoxes) => boxes.lines.map((l) => [l.itemId, l.qty]);

describe('savedDraft', () => {
  it('sends the rates of the lines only where the order gave them', () => {
    expect(was.seen.lines).toEqual([
      { itemId: 'a', qty: '10.000', unitRate: '68.5000' },
      { itemId: 'b', qty: '4.000', unitRate: null },
    ]);
    const plain = Object.fromEntries(
      Object.entries(order()).filter(([field]) => field !== 'totals'),
    ) as unknown as PurchaseOrderDto;
    const unread = savedDraft(plain);
    expect(unread.seen.lines[0]).toEqual({ itemId: 'a', qty: '10.000' });
    expect(unread.lines[0]?.savedRate).toBeUndefined();
  });
});

describe('followed', () => {
  it('takes everything of the order where nothing was written', () => {
    const now = savedDraft(
      order({
        deliverToWarehouseId: 'south',
        expectedAt: null,
        notes: 'Call before unloading',
        lines: [line('c', '2.000'), line('a', '12.000', '70.0000')],
      }),
    );
    const boxes = followed(boxesOf(was), was, now);
    expect(boxes).toEqual(boxesOf(now));
  });

  it('keeps each box a person wrote in, and the rest of its line follows', () => {
    const mine = boxesOf(was);
    mine.notes = 'Mine';
    mine.expected = { iso: undefined, text: '01-0', from: '2026-12-30' };
    mine.lines = mine.lines.map((l) => (l.itemId === 'a' ? { ...l, qty: '15' } : l));
    const now = savedDraft(
      order({
        notes: 'Theirs',
        expectedAt: null,
        lines: [line('a', '12.000', '70.0000'), line('b', '5.000')],
      }),
    );
    const boxes = followed(mine, was, now);
    expect(boxes.notes).toBe('Mine');
    expect(boxes.expected.text).toBe('01-0');
    expect(qtys(boxes)).toEqual([
      ['a', '15'],
      ['b', '5'],
    ]);
    expect(boxes.lines[0]).toMatchObject({ savedRate: '70' });
    expect(boxes.lines[0]?.typedRate).toBeUndefined();
  });

  it('keeps a rate that was typed, and lets go of one typed as it was', () => {
    const typed = (rate: string): DraftBoxes => ({
      ...boxesOf(was),
      lines: was.lines.map((l) => (l.itemId === 'a' ? { ...l, typedRate: rate } : l)),
    });
    const now = savedDraft(order({ lines: [line('a', '10.000', '70.0000')] }));
    expect(followed(typed('66'), was, now).lines[0]).toMatchObject({ typedRate: '66' });
    expect(followed(typed('68.5'), was, now).lines[0]).toMatchObject({ savedRate: '70' });
    expect(followed(typed('68.5'), was, now).lines[0]?.typedRate).toBeUndefined();
  });

  it('keeps a line taken off here off, and one written in here on', () => {
    const mine = boxesOf(was);
    const added = { itemId: 'd', name: 'Item d', sku: 'd', unit: 'nos' as const, qty: '1' };
    mine.lines = [{ itemId: 'b', name: 'Item b', sku: 'b', unit: 'nos', qty: '9' }, added];
    const now = savedDraft(order({ lines: [line('a', '11.000')] }));
    expect(qtys(followed(mine, was, now))).toEqual([
      ['b', '9'],
      ['d', '1'],
    ]);
  });

  it('lets a line go that a colleague took off and nobody wrote in', () => {
    const now = savedDraft(order({ lines: [line('b', '4.000')] }));
    expect(qtys(followed(boxesOf(was), was, now))).toEqual([['b', '4']]);
  });
});

describe('movedLines', () => {
  it('names each line that is another now, is new or is gone, and no other', () => {
    const now = savedDraft(order({ lines: [line('a', '10.000', '70.0000'), line('c', '1.000')] }));
    expect(movedLines(was, now).map((l) => [l.itemId, l.was?.qty, l.now?.qty])).toEqual([
      ['a', '10', '10'],
      ['c', undefined, '1'],
      ['b', '4', undefined],
    ]);
    expect(movedLines(was, savedDraft(order()))).toEqual([]);
  });
});

it('writes a rate with the four decimals the order keeps', () => {
  expect(['68', '68.5', '12.3456'].map(storedRate)).toEqual(['68.0000', '68.5000', '12.3456']);
});
