// The morning card's pure helpers (AG3, docs/runs/phase6/ag3-chief-of-staff.md point 10). Browser
// code: types only from the contracts.
import type { ChiefCheckDto } from '@shakti/contracts';

/**
 * Which line a check's time takes on the card: when the oldest began to wait (`since`), when the
 * first lapses (`firstLapses`), or, for a lapsing check with an item already past its time, when
 * that first one lapsed (`lapsedAt`): the first item is the earliest, so it is the lapsed one.
 * None when the check found nothing.
 */
export function checkTimeLine(
  check: Pick<ChiefCheckDto, 'at' | 'time' | 'pastLimit'>,
): 'since' | 'firstLapses' | 'lapsedAt' | null {
  if (check.at === null) return null;
  if (check.time === 'since') return 'since';
  return (check.pastLimit ?? 0) > 0 ? 'lapsedAt' : 'firstLapses';
}
