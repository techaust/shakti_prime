import type { PurchaseOrderDto, PurchaseOrderWithRatesDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { shownRate, type DraftLine } from './order-draft';
import {
  followed,
  movedLines,
  repacked,
  savedDraft,
  type DraftBoxes,
  type SavedDraft,
} from './order-moved';
import { storedRate } from './order-packs';

const piece = { unit: 'nos', factor: '1.000' } as const;
const set = { unit: 'set', factor: '6.000' } as const;
const line = (
  itemId: string,
  qty: string,
  unitRate: string | null = null,
  // The pack it was ordered in, and the one its item is bought in now.
  [ordered, boughtIn]: readonly [object, object] = [piece, piece],
) => ({
  id: `line-${itemId}`,
  itemId,
  itemName: `Item ${itemId}`,
  sku: itemId,
  purchaseUnit: (ordered as typeof piece).unit,
  unitFactor: (ordered as typeof piece).factor,
  boughtIn,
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
  expected: {
    iso: draft.expectedAt ?? undefined,
    text: '',
    from: draft.expectedAt ?? undefined,
    turn: 0,
  },
  notes: draft.notes ?? '',
  lines: draft.lines,
});
const was = savedDraft(order());
/** What the rate's box of a line shows; the word where there is no line. */
const rateOf = (of: DraftLine | undefined) => (of === undefined ? 'no line' : shownRate(of));
const qtys = (boxes: DraftBoxes) => boxes.lines.map((l) => [l.itemId, l.qty]);

describe('savedDraft', () => {
  it('sends the rates of the lines only where the order gave them', () => {
    expect(was.seen.lines).toEqual([
      { itemId: 'a', qty: '10.000', purchaseUnit: 'nos', unitFactor: '1.000', unitRate: '68.5000' },
      { itemId: 'b', qty: '4.000', purchaseUnit: 'nos', unitFactor: '1.000', unitRate: null },
    ]);
    const plain = Object.fromEntries(
      Object.entries(order()).filter(([field]) => field !== 'totals'),
    ) as unknown as PurchaseOrderDto;
    const unread = savedDraft(plain);
    expect(unread.seen.lines[0]).toEqual({
      itemId: 'a',
      qty: '10.000',
      purchaseUnit: 'nos',
      unitFactor: '1.000',
    });
    expect(unread.lines[0]?.savedRate).toBeUndefined();
  });

  it('empties the boxes of an item bought in another pack since, and says what was ordered', () => {
    const [first] = savedDraft(
      order({ lines: [line('a', '10.000', '68.5000', [piece, set])] }),
    ).lines;
    expect(first).toMatchObject({
      ...set,
      qty: '',
      before: { ...piece, qty: '10', rate: '68.5' },
    });
    expect(rateOf(first)).toBe('');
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
    // The day's box is made anew, as it keeps what was typed in it.
    expect(boxes).toEqual({ ...boxesOf(now), expected: { ...boxesOf(now).expected, turn: 1 } });
  });

  it('makes the day’s box anew also where the order says the day it started with', () => {
    const none = savedDraft(order({ expectedAt: null }));
    const typed: DraftBoxes = {
      ...boxesOf(none),
      expected: { iso: '2026-12-30', text: '30-12-2026', from: undefined, turn: 0 },
    };
    // A colleague saved the day that is typed here, then took it off again.
    const saved = followed(typed, none, was);
    expect(saved.expected).toMatchObject({ iso: '2026-12-30', text: '30-12-2026', turn: 0 });
    const off = followed(saved, was, none);
    expect(off.expected).toEqual({ iso: undefined, text: '', from: undefined, turn: 1 });
  });

  it('leaves the hub empty where the draft’s own is gone, until a colleague gives another', () => {
    const boxes = { ...boxesOf(was), hubId: '' };
    const noted = savedDraft(order({ notes: 'Theirs' }));
    expect(followed(boxes, was, noted).hubId).toBe('');
    const moved = savedDraft(order({ deliverToWarehouseId: 'south' }));
    expect(followed(boxes, was, moved).hubId).toBe('south');
    expect(followed({ ...boxes, hubId: 'east' }, was, moved).hubId).toBe('east');
  });

  it('keeps each box a person wrote in, and the rest of its line follows', () => {
    const mine = boxesOf(was);
    mine.notes = 'Mine';
    mine.expected = { iso: undefined, text: '01-0', from: '2026-12-30', turn: 0 };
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
    const added = { itemId: 'd', name: 'Item d', sku: 'd', ...piece, qty: '1' };
    mine.lines = [{ itemId: 'b', name: 'Item b', sku: 'b', ...piece, qty: '9' }, added];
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

  it('says beside a line kept that way that its rate went with the order’s line', () => {
    const mine = boxesOf(was);
    mine.lines = mine.lines.map((l) => (l.itemId === 'a' ? { ...l, qty: '15' } : l));
    const now = savedDraft(order({ lines: [line('b', '4.000')] }));
    const kept = followed(mine, was, now).lines.find((l) => l.itemId === 'a');
    expect(kept).toMatchObject({ ...piece, qty: '15', before: { rate: '68.5' } });
    expect(rateOf(kept)).toBe('');
  });

  it('carries no quantity and no rate into another pack, whoever wrote it', () => {
    const inSets = savedDraft(
      order({
        lines: [line('a', '10.000', '68.5000', [piece, set]), line('b', '3.000', null, [set, set])],
      }),
    );
    const mine = boxesOf(was);
    mine.lines = mine.lines.map((l) => ({ ...l, qty: '15', typedRate: '70' }));
    for (const boxes of [mine, boxesOf(was)]) {
      const [a, b] = followed(boxes, was, inSets).lines;
      expect(a).toMatchObject({ ...set, qty: '' });
      expect(rateOf(a)).toBe('');
      expect(b).toMatchObject({ ...set, qty: boxes === mine ? '' : '3' });
      expect(rateOf(b)).toBe('');
    }
  });

  it('empties a line the order does not have when its item is bought in another pack', () => {
    const mine = boxesOf(was);
    const added = { itemId: 'd', name: 'Item d', sku: 'd', ...piece, qty: '12', typedRate: '9' };
    mine.lines = [...mine.lines, added];
    const packs = [{ itemId: 'd', ...set }];
    const told = { ...set, qty: '', before: { ...piece, qty: '12', rate: '9' } };
    const last = followed(mine, was, was, packs).lines.at(-1);
    expect(last).toMatchObject(told);
    expect(last?.typedRate).toBeUndefined();
    // So on a new order, whose other lines stay.
    const [b, d] = repacked([...mine.lines.slice(1, 2), added], packs);
    expect(b).toEqual(mine.lines[1]);
    expect(d).toEqual(last);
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
    // Ten sets are not ten pieces, nor is ten of a pack twice the size.
    for (const packs of [
      [set, set],
      [piece, set],
    ] as const) {
      const other = savedDraft(
        order({ lines: [line('a', '10.000', '68.5000', packs), line('b', '4.000')] }),
      );
      expect(movedLines(was, other).map((l) => l.itemId)).toEqual(['a']);
    }
  });
});

it('writes a rate with the four decimals the order keeps', () => {
  expect(['68', '68.5', '12.3456'].map(storedRate)).toEqual(['68.0000', '68.5000', '12.3456']);
});
