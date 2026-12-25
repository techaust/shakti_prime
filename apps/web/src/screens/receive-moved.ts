// What moved on in an order while somebody counted its goods
// (docs/03-roadmap-appendix/phase3.md §7.2): line by line, by whom and when.

import type { ReceiveGoodsDto } from '@shakti/contracts';
import { plainQty } from './order-quantities';

/** A line of which more, or less, is in than when the person began to count. */
export interface MovedLine {
  id: string;
  item: string;
  was: string;
  now: string;
}

/** What somebody else saved, or took back, since the person began to count. */
export interface MovedOn {
  lines: MovedLine[];
  /** By whom and when, the newest first, with the receipt's number. */
  receipts: { id: string; grnNo: string; reversed: boolean; byName: string | null; at: string }[];
}

/** Compares the order as the person began to count with the order as it is now. */
export function movedOn(
  before: Pick<ReceiveGoodsDto, 'order' | 'receipts'>,
  now: Pick<ReceiveGoodsDto, 'order' | 'receipts'>,
): MovedOn {
  const was = new Map(before.order.lines.map((line) => [line.id, plainQty(line.qtyReceived)]));
  const stood = new Map(before.receipts.map((receipt) => [receipt.id, receipt.state]));
  return {
    lines: now.order.lines.flatMap((line) => {
      const old = was.get(line.id) ?? '0';
      const is = plainQty(line.qtyReceived);
      return old === is ? [] : [{ id: line.id, item: line.itemName, was: old, now: is }];
    }),
    receipts: now.receipts
      .filter((receipt) => stood.get(receipt.id) !== receipt.state)
      .map(({ id, grnNo, state, byName, at }) => ({
        id,
        grnNo,
        reversed: state === 'reversed',
        byName,
        at,
      }))
      .toSorted((a, b) => (a.at < b.at ? 1 : -1)),
  };
}
