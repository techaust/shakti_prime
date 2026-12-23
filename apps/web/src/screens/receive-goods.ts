// What the Receive goods screen makes of the counts typed into it, before anything is sent
// (docs/03-roadmap-appendix/phase3.md §7.2): which lines go on the receipt, what is short of the
// order, and the first thing to put right. The command checks all of it again.

import type { PurchaseOrderLineDto } from '@shakti/contracts';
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

/** The first thing to put right, as its sentence's key under `procurement.receive`. */
export type ReceiptProblem =
  | { key: 'nothing' }
  | { key: 'countMissing' | 'qtyWrong' | 'serialsShort'; item: string }
  | { key: 'over'; item: string; over: string };

export type ReadReceipt =
  { ok: true; lines: ReceiptLine[]; short: ShortLine[] } | { ok: false; problem: ReceiptProblem };

/**
 * Reads the counts typed against the order's open lines. A line left empty is not on the receipt
 * and shows as short by all it waits for; one with serials scanned but no count is asked about,
 * never dropped.
 */
export function readReceipt(
  open: readonly PurchaseOrderLineDto[],
  entries: Readonly<Record<string, LineEntry>>,
): ReadReceipt {
  const lines: ReceiptLine[] = [];
  const short: ShortLine[] = [];
  for (const line of open) {
    const entry = entries[line.id];
    const item = line.itemName;
    const typed = entry?.qty.trim() ?? '';
    const scanned = entry !== undefined && entry.serials.length + entry.certificate.length > 0;
    if (typed === '' && scanned) return { ok: false, problem: { key: 'countMissing', item } };
    const expected = outstanding(line.qty, line.qtyReceived);
    const gap = compareQty(typed === '' ? '0' : typed, expected);
    if (gap === undefined) return { ok: false, problem: { key: 'qtyWrong', item } };
    if (gap.kind === 'over') return { ok: false, problem: { key: 'over', item, over: gap.by } };
    const came = typed === '' ? '0' : plainQty(typed);
    if (gap.kind === 'short') {
      short.push({ id: line.id, item, came, expected, short: gap.by });
    }
    if (entry === undefined || Number(typed) === 0) {
      if (scanned) return { ok: false, problem: { key: 'serialsShort', item } };
      continue;
    }
    if (line.isSerialTracked && entry.serials.length !== unitsToScan(typed, line.unitFactor)) {
      return { ok: false, problem: { key: 'serialsShort', item } };
    }
    lines.push({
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
  if (lines.length === 0) return { ok: false, problem: { key: 'nothing' } };
  return { ok: true, lines, short };
}
