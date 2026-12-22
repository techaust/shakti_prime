// FN3 collections (docs/03-roadmap-appendix/phase5.md §7.2): the ageing view's download, in the
// screen's order and words, so the file and the screen read the same. Pure, so the screen and its
// tests share it. Amounts go as plain numbers, which a spreadsheet adds up.

import type { AgeingAmountsDto, AgeingDto } from '@shakti/contracts';
import { csvText } from './csv';

/** The buckets of an ageing row, in the order the screen and the file show them. */
export const AGEING_BUCKETS = [
  'first',
  'second',
  'third',
  'beyond',
] as const satisfies readonly (keyof AgeingAmountsDto)[];

export interface AgeingCsvLabels {
  customer: string;
  kind: string;
  /** Each bucket's heading, in `AGEING_BUCKETS`' order. */
  buckets: readonly [string, string, string, string];
  total: string;
  /** A row's kind: a dealer or a customer. */
  kindOf: (dealer: boolean) => string;
  /** The name shown for a customer the viewer does not read. */
  hidden: string;
  /** The last line's name. */
  totals: string;
}

/** The download: a heading row, a row per customer, then the totals. */
export function ageingCsv(ageing: AgeingDto, label: AgeingCsvLabels): string {
  const amounts = (a: AgeingAmountsDto) => [...AGEING_BUCKETS.map((b) => a[b]), a.total];
  return csvText([
    [label.customer, label.kind, ...label.buckets, label.total],
    ...ageing.rows.map((row) => [
      row.name ?? label.hidden,
      label.kindOf(row.dealer),
      ...amounts(row.amounts),
    ]),
    [label.totals, '', ...amounts(ageing.totals)],
  ]);
}
