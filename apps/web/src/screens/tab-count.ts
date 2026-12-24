import { TAB_COUNT_LIMIT } from './contract-values';
import { formatCount } from './format';

/** A tab's number as people read it: a count stops at 99. */
export function tabCount(count: number | null | undefined): string | undefined {
  if (count === null || count === undefined) return undefined;
  return count >= TAB_COUNT_LIMIT ? `${formatCount(TAB_COUNT_LIMIT - 1)}+` : formatCount(count);
}
