import type { CompositeRuleListRowDto, TaxRateListRowDto } from '@shakti/contracts';
import { addDays } from './schedule';

/** The two views of Settings › Prices and tax, by its address. */
export type TaxView = 'rates' | 'split';

export function taxView(value: unknown): TaxView {
  return value === 'split' ? 'split' : 'rates';
}

/**
 * What applies today, what starts later with the soonest first, and what has ended, the others in
 * the order given. A rate still applies on its last day.
 */
export function byForce<
  T extends Pick<TaxRateListRowDto | CompositeRuleListRowDto, 'effectiveFrom' | 'lastDay'>,
>(rows: readonly T[], today: string): { inForce: T[]; toCome: T[]; earlier: T[] } {
  const ended = (row: T) => row.lastDay !== null && row.lastDay < today;
  const later = (row: T) => row.effectiveFrom > today;
  return {
    inForce: rows.filter((r) => !ended(r) && !later(r)),
    toCome: rows
      .filter(later)
      .sort((a, b) =>
        a.effectiveFrom === b.effectiveFrom ? 0 : a.effectiveFrom < b.effectiveFrom ? -1 : 1,
      ),
    earlier: rows.filter(ended),
  };
}

/** Whether a first day lies so far ahead that its year is most likely typed wrong. */
export function startsFarAhead(effectiveFrom: string, today: string): boolean {
  return effectiveFrom > addDays(today, 365);
}
