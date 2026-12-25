import type { ReactNode } from 'react';
import { formatDate } from '../../screens/format';

const asTime = (at: string) =>
  function time(words: ReactNode) {
    return (
      <time dateTime={at} className="whitespace-nowrap tabular-nums">
        {words}
      </time>
    );
  };

/** A day as people read it, marked up as a time and never broken at its hyphens. */
export const Day = ({ at }: { at: string }) => asTime(at)(formatDate(at));

/**
 * The values of a message with a day in its sentence, `"It runs out on <time>{day}</time>."`, so the
 * words around it stay one message in the catalogue: `t.rich('until', dayValues(quote.validUntil))`.
 */
export const dayValues = (at: string) => ({ day: formatDate(at), time: asTime(at) });

/** The same for the line under a record's title, which begins with its number. */
export const numberAndDay = (number: string, at: string) => ({
  ...dayValues(at),
  number,
  no: (words: ReactNode) => <span className="tabular-nums">{words}</span>,
});
