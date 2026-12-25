import type { PurchaseOrderLineDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { movedOn } from './receive-moved';

const cable = {
  id: 'cable',
  itemName: 'Solar cable',
  qtyReceived: '40.000',
} as unknown as PurchaseOrderLineDto;
const pump = { ...cable, id: 'pump', itemName: 'Pump', qtyReceived: '0.000' };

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
