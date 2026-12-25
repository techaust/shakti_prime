import type { ReactNode } from 'react';

/** One part of a form done in order: its number, its name and what belongs to it. */
export function NumberedPart({
  number,
  title,
  note,
  children,
}: {
  number: number;
  title: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={`part-${String(number)}`} className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id={`part-${String(number)}`} className="text-h3 min-w-0 break-words">
          {`${String(number)}. ${title}`}
        </h2>
        {note === undefined ? null : <span className="text-text-muted">{note}</span>}
      </div>
      {children}
    </section>
  );
}
