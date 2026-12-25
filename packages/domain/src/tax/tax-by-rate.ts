import type { Money } from '@shakti/contracts';
import { moneyFromPaise, toPaise } from '../money/paise';

/** A document's line, as far as its tax goes: a rate of its own, or a works contract's two. */
export interface RatedLine {
  taxRatePct: string | null;
  goodsRatePct: string | null;
  servicesRatePct: string | null;
  taxableValue: Money;
  cgst: Money;
  sgst: Money;
  igst: Money;
}

/**
 * The tax of a document for each GST rate: its lines added up by rate, the lowest rate first. A
 * works contract is taxed at two rates on one line, so it stands as a row of its own under both,
 * after the others, and is never split again here. The rows add up to the document's value before
 * GST and to its CGST, SGST and IGST, because each of those is the sum of the same lines
 * (`computeDocument`).
 */
export function taxByRate(lines: readonly RatedLine[]): RatedLine[] {
  const rows = new Map<string, { of: RatedLine; sums: [bigint, bigint, bigint, bigint] }>();
  for (const line of lines) {
    const key = [line.taxRatePct, line.goodsRatePct, line.servicesRatePct]
      .map((rate) => (rate === null ? '' : String(Number(rate))))
      .join('/');
    const row = rows.get(key) ?? { of: line, sums: [0n, 0n, 0n, 0n] };
    row.sums[0] += toPaise(line.taxableValue);
    row.sums[1] += toPaise(line.cgst);
    row.sums[2] += toPaise(line.sgst);
    row.sums[3] += toPaise(line.igst);
    rows.set(key, row);
  }
  const order = (row: RatedLine) =>
    row.taxRatePct === null
      ? 1000 + Number(row.goodsRatePct ?? '0') + Number(row.servicesRatePct ?? '0') / 1000
      : Number(row.taxRatePct);
  return [...rows.values()]
    .map(({ of, sums }) => ({
      taxRatePct: of.taxRatePct,
      goodsRatePct: of.goodsRatePct,
      servicesRatePct: of.servicesRatePct,
      taxableValue: moneyFromPaise(sums[0]),
      cgst: moneyFromPaise(sums[1]),
      sgst: moneyFromPaise(sums[2]),
      igst: moneyFromPaise(sums[3]),
    }))
    .sort((a, b) => order(a) - order(b));
}
