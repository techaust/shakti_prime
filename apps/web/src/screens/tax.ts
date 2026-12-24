import type { CompositeRuleRow, TaxRateListRowDto } from '@shakti/contracts';

/** The two views of Settings › Prices and tax, by its address. */
export type TaxView = 'rates' | 'split';

export function taxView(value: unknown): TaxView {
  return value === 'split' ? 'split' : 'rates';
}

/**
 * What applies today or starts later, and what has ended, each in the order given. The last day a
 * rate applies on is still its own.
 */
export function byForce<T extends Pick<TaxRateListRowDto | CompositeRuleRow, 'effectiveTo'>>(
  rows: readonly T[],
  today: string,
): { inForce: T[]; earlier: T[] } {
  const ended = (row: T) => row.effectiveTo !== null && row.effectiveTo < today;
  return { inForce: rows.filter((r) => !ended(r)), earlier: rows.filter(ended) };
}
