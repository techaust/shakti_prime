import type { ReactNode } from 'react';
import { formatDate } from '../../screens/format';

/** A calendar day (`2026-11-15`) as people read it, never broken over two lines. */
export function Day({ value }: { value: string }) {
  return (
    <time dateTime={value} className="whitespace-nowrap tabular-nums">
      {formatDate(value)}
    </time>
  );
}

/**
 * The values of a sentence that holds a day (`"Last on <time>{day}</time>"`), so that the words
 * around it stay one message in the catalogue; `momentValues` does the same for a moment.
 */
export function dayValues(value: string): { day: string; time: (chunks: ReactNode) => ReactNode } {
  return {
    day: formatDate(value),
    time: (chunks) => (
      <time dateTime={value} className="whitespace-nowrap">
        {chunks}
      </time>
    ),
  };
}
