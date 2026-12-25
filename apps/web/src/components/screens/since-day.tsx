'use client';

import { formatDate } from '../../screens/format';
import { istDay } from '../../screens/ist';
import { ShortTime, useToday } from '../calling/near-time';

/** Whether a moment is of another year than today, in India; not known before the browser says. */
export const ofAnotherYear = (value: string, today: string | undefined): boolean =>
  today !== undefined && istDay(new Date(value)).slice(0, 4) !== today.slice(0, 4);

/**
 * A moment in a list that goes back years: as every narrow row says it, and with its year when that
 * is not this one, since "07-07" of last year reads as this July.
 */
export function SinceDay({ value }: { value: string }) {
  if (!ofAnotherYear(value, useToday())) return <ShortTime value={value} />;
  return (
    <time dateTime={value} className="whitespace-nowrap">
      {formatDate(value)}
    </time>
  );
}
