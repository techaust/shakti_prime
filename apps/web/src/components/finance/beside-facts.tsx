import type { ReactNode } from 'react';

/** The main part of a money record with its facts in a box at the right; on a phone, under it. */
export function BesideFacts({
  label,
  facts,
  children,
}: {
  /** What the box holds, for screen readers. */
  label: string;
  facts: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid min-w-0 items-start gap-x-9 gap-y-7 lg:grid-cols-3">
      <div className="flex min-w-0 flex-col gap-7 lg:col-span-2">{children}</div>
      <aside
        aria-label={label}
        className="border-border bg-surface min-w-0 rounded-xl border px-4.5 py-4"
      >
        {facts}
      </aside>
    </div>
  );
}
