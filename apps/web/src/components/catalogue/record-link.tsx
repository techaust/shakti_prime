import type { DataGridColumn } from '@shakti/ui';
import type { Route } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * The name of a row, which opens its page, with a quieter line under it. On a phone its padding
 * makes it 44 px high to a finger and, as it stands in the line, moves nothing beside or under it.
 */
export function RecordLink({ href, name, under }: { href: Route; name: string; under: ReactNode }) {
  return (
    <>
      <Link
        data-opens-row
        href={href}
        className="hover:text-accent-text font-semibold break-words underline-offset-4 hover:underline max-md:py-3"
      >
        {name}
      </Link>
      <span className="text-text-muted text-body-dense block font-normal">{under}</span>
    </>
  );
}

/** What stands under a name: on a phone the code first, which a computer has a column for. */
export function CodeUnder({ code, children }: { code: string; children?: ReactNode }) {
  return (
    <>
      <span className="md:hidden">
        {code}
        {children === undefined ? '' : ' · '}
      </span>
      {children}
    </>
  );
}

/** The column of the codes, which the list can be ordered by. */
export const codeColumn = <Row,>(
  header: string,
  code: (row: Row) => string,
): DataGridColumn<Row> => ({ id: 'code', header, sortable: true, hideOnPhone: true, cell: code });
