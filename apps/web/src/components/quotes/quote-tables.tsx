'use client';

import type {
  LineAvailabilityDto,
  QuoteLineDto,
  QuoteTotalsDto,
  SupplyKind,
} from '@shakti/contracts';
import { LineTaxes, SalesLines } from '../sales-builder/lines';
import { SalesTotals } from '../sales-builder/totals';

/**
 * A quote's lines and its totals apart, for a screen that lays them out itself, as the Agent Inbox
 * does with a suggested quote; a quote's and an order's own page draw both (`LinesWithTotals`).
 */
export function QuoteLinesTable({
  lines,
  caption,
  availability,
}: {
  lines: QuoteLineDto[];
  caption: string;
  /** H2: each line's stock, under its name when given. */
  availability?: LineAvailabilityDto | undefined;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <SalesLines lines={lines} caption={caption} availability={availability} />
      <LineTaxes lines={lines} />
    </div>
  );
}

/** A quote's totals: before GST, each tax the supply carries, rounding and total. */
export function QuoteTotals({
  totals,
  supplyKind,
}: {
  totals: QuoteTotalsDto;
  supplyKind: SupplyKind;
}) {
  return (
    <div className="w-full max-w-72 self-end">
      <SalesTotals totals={totals} supplyKind={supplyKind} />
    </div>
  );
}
