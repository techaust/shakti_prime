import type { ReactNode } from 'react';
import { formatDate } from '../../screens/format';

export interface Happening {
  id: string;
  /** The day or the moment it was recorded. */
  at: string;
  title: ReactNode;
  detail?: ReactNode;
}

/** What has happened, the newest first, each with its day. */
export function Happened({ label, items }: { label: string; items: readonly Happening[] }) {
  const newest = [...items].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return (
    <ol aria-label={label} className="flex min-w-0 flex-col gap-3.5">
      {newest.map(({ id, at, title, detail }) => (
        <li key={id} className="flex min-w-0 flex-wrap gap-x-4 gap-y-0.5">
          <time
            dateTime={at}
            data-dynamic
            className="text-text-muted min-w-24 shrink-0 tabular-nums whitespace-nowrap"
          >
            {formatDate(at)}
          </time>
          <span className="flex min-w-0 flex-1 basis-56 flex-col break-words">
            <span>{title}</span>
            {detail === undefined || detail === null ? null : (
              <span className="text-text-muted">{detail}</span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}
