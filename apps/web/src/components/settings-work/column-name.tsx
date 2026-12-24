import type { ReactNode } from 'react';

/**
 * A column's heading, with a shorter name beside the value where the table is cards (`PlainTable`
 * draws those by its own width), since a card gives a label two fifths of a phone.
 */
export function ColumnName({ short, children }: { short: string; children: ReactNode }) {
  return (
    <>
      <span className="hidden @md:inline">{children}</span>
      <span className="@md:hidden">{short}</span>
    </>
  );
}
