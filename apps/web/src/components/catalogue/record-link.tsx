import type { DataGridColumn } from '@shakti/ui';
import type { Route } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

/** The name of a row, which opens its page, with a quieter line under it. */
export function RecordLink({ href, name, under }: { href: Route; name: string; under: ReactNode }) {
  return (
    <>
      <Link
        data-opens-row
        href={href}
        className="hover:text-accent-text max-md:min-h-control-phone max-md:-my-2 inline-flex items-center font-semibold break-words underline-offset-4 hover:underline"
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
