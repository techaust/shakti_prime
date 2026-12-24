// What the Receive goods screen makes of the counts typed into it, before anything is sent
// (docs/03-roadmap-appendix/phase3.md §7.2): which lines go on the receipt, what is short of the
// order, and the first thing to put right. The command checks all of it again.

import type { PurchaseOrderLineDto, ReceiveGoodsDto } from '@shakti/contracts';
import { compareQty, outstanding, plainQty, unitsToScan } from './purchase-orders';

/** One line as the person fills it; the count starts empty, so only what was counted is saved. */
export interface LineEntry {
  qty: string;
  binId: string;
  serials: string[];
  /** J8: a DCR item's certificate number, scanned or typed, for every serial of the line. */
  certificate: string[];
}

/** What a line of a receipt carries to `procurement.grn.post`. */
export interface ReceiptLine {
  poLineId: string;
  qty: string;
  binId: string | null;
  serialNos?: string[];
  dcrCertificateNo?: string;
}

/** A line of which less came in than the order still expects. */
export interface ShortLine {
  id: string;
  item: string;
  came: string;
  expected: string;
  short: string;
}

/** What has to be put right in a line, and the box it is wrong in. */
export type LineProblem =
  | { box: 'qty'; key: 'nothing' | 'countMissing' | 'qtyWrong' | 'wholeUnits' | 'allIn' }
  | { box: 'qty'; key: 'over'; over: string }
  | { box: 'serials'; key: 'serialsShort' | 'serialsOver'; count: number };

/** A receipt as its form stands: what goes into stock, what is short, and what is still wrong. */
export interface ReadReceipt {
  lines: ReceiptLine[];
  short: ShortLine[];
  /** By line, in the order of the page; the receipt is saved only while there is none. */
  problems: (LineProblem & { id: string })[];
}

/** A typed count as it is sent: people group the thousands of a long one, "1,000". */
const countOf = (typed: string): string => typed.trim().replaceAll(',', '');

/** The serials a line still has to be given for its count: below zero when it has too many. */
export function serialsMissing(line: PurchaseOrderLineDto, entry: LineEntry): number {
  const count = line.isSerialTracked ? unitsToScan(countOf(entry.qty), line.unitFactor) : undefined;
  return count === undefined ? 0 : count - entry.serials.length;
}

function problemOf(
  line: PurchaseOrderLineDto,
  entry: LineEntry,
  gap: ReturnType<typeof compareQty>,
): LineProblem | undefined {
  const typed = countOf(entry.qty);
  if (typed === '') {
    return entry.serials.length + entry.certificate.length > 0
      ? { box: 'qty', key: 'countMissing' }
      : undefined;
  }
  if (gap === undefined) return { box: 'qty', key: 'qtyWrong' };
  if (outstanding(line.qty, line.qtyReceived) === '0' && Number(typed) > 0) {
    return { box: 'qty', key: 'allIn' };
  }
  if (gap.kind === 'over') return { box: 'qty', key: 'over', over: gap.by };
  if (!line.isSerialTracked) return undefined;
  if (Number(typed) === 0) {
    return entry.serials.length === 0
      ? undefined
      : { box: 'serials', key: 'serialsOver', count: entry.serials.length };
  }
  if (unitsToScan(typed, line.unitFactor) === undefined) return { box: 'qty', key: 'wholeUnits' };
  const missing = serialsMissing(line, entry);
  return missing === 0
    ? undefined
    : {
        box: 'serials',
        key: missing > 0 ? 'serialsShort' : 'serialsOver',
        count: Math.abs(missing),
      };
}

/**
 * Reads the counts typed against the order's open lines. A line left empty is not on the receipt
 * and shows as short by all it waits for; one with serials scanned but no count is asked about,
 * never dropped.
 */
export function readReceipt(
  open: readonly PurchaseOrderLineDto[],
  entries: Readonly<Record<string, LineEntry>>,
): ReadReceipt {
  const read: ReadReceipt = { lines: [], short: [], problems: [] };
  for (const line of open) {
    const entry = entries[line.id];
    if (entry === undefined) continue;
    const typed = countOf(entry.qty);
    const expected = outstanding(line.qty, line.qtyReceived);
    const gap = compareQty(typed === '' ? '0' : typed, expected);
    const problem = problemOf(line, entry, gap);
    if (problem !== undefined) read.problems.push({ id: line.id, ...problem });
    if (gap?.kind === 'short') {
      const came = typed === '' ? '0' : plainQty(typed);
      read.short.push({ id: line.id, item: line.itemName, came, expected, short: gap.by });
    }
    if (gap === undefined || gap.kind === 'over' || Number(typed) === 0) continue;
    read.lines.push({
      poLineId: line.id,
      qty: typed,
      binId: entry.binId === '' ? null : entry.binId,
      ...(line.isSerialTracked ? { serialNos: entry.serials } : {}),
      // J8: the line's DCR certificate number, when one was given.
      ...(line.isDcr && line.isSerialTracked && entry.certificate[0] !== undefined
        ? { dcrCertificateNo: entry.certificate[0] }
        : {}),
    });
  }
  const [first] = open;
  if (read.lines.length === 0 && read.problems.length === 0 && first !== undefined) {
    read.problems.push({ id: first.id, box: 'qty', key: 'nothing' });
  }
  return read;
}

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
