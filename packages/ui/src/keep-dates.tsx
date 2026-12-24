import type { ReactNode } from 'react';

/** A day as the app writes it: "24-12-2026". */
const DAY = /(\d{2}-\d{2}-\d{4})/;

/**
 * Words with their dates held together (docs/08-design-system.md §9): a browser may end a line at a
 * hyphen, and "24-" over "12-2026" is no date. The kit's lists, facts and bands do this by
 * themselves; a page does it for a sentence of its own: `keepDates(t('heldSince', { day }))`.
 */
export function keepDates(words: ReactNode): ReactNode {
  if (typeof words !== 'string' || !DAY.test(words)) return words;
  return words.split(DAY).map((part, i) =>
    i % 2 === 1 ? (
      <span key={i} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  );
}
