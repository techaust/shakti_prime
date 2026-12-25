import type { ReactNode } from 'react';

/**
 * A list on a phone, a few short lines a row: the name with its amount at the right, and under them
 * what it is and what it waits for. Wider screens show the same rows as a table (`children`).
 */
export function ShortRows<T>({
  label,
  rows,
  rowKey,
  name,
  amount,
  under,
  children,
}: {
  /** What the list holds, as the table's caption says it. */
  label: string;
  rows: readonly T[];
  rowKey: (row: T) => string;
  name: (row: T) => ReactNode;
  /** With what it is, for a screen reader; the eye reads it from its place. */
  amount?: ((row: T) => ReactNode) | undefined;
  under: (row: T) => ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <div className="max-md:hidden">{children}</div>
      <ul aria-label={label} className="flex flex-col md:hidden">
        {rows.map((row) => (
          <li
            key={rowKey(row)}
            className="border-border flex flex-col gap-0.5 border-b py-3 first:pt-0"
          >
            <div className="flex items-baseline gap-3">
              <div className="min-w-0 grow font-semibold break-words">{name(row)}</div>
              {amount === undefined ? null : (
                <div className="shrink-0 tabular-nums">{amount(row)}</div>
              )}
            </div>
            <div className="text-text-muted text-body-dense flex min-w-0 flex-col items-start gap-0.5 break-words">
              {under(row)}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
