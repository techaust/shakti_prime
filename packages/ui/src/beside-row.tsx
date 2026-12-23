import { cloneElement, type ReactElement, type ReactNode } from 'react';
import { join } from './join';

/** The rows of a `ListBeside`; a list with groups has one of these under each heading. */
export function BesideRows({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul aria-label={label} className="flex min-w-0 flex-col gap-0.5">
      {children}
    </ul>
  );
}

/**
 * One row to choose, drawn by a server too: the caller's own link to the item's address, or a
 * button, with the row's words in it. The way back finds the row by its `id`.
 */
export function BesideRow({
  id,
  chosen = false,
  children,
}: {
  id: string;
  /** This is the item that stands beside the list. */
  chosen?: boolean;
  children: ReactElement<{
    className?: string;
    'aria-current'?: 'true' | undefined;
    'data-beside-row'?: string;
  }>;
}) {
  return (
    <li className="min-w-0">
      {cloneElement(children, {
        'data-beside-row': id,
        'aria-current': chosen ? 'true' : undefined,
        className: join(
          'flex w-full min-w-0 flex-col gap-0.5 rounded-md py-2 pr-3 text-left break-words',
          'max-md:min-h-control-phone justify-center transition-colors duration-(--motion-fast) ease-out',
          // The list clips what leaves it, so the ring stands inside the row.
          'focus-visible:-outline-offset-2',
          // Its bar is there only when chosen: a contrast theme would draw a clear one too.
          chosen ? 'border-accent bg-accent-soft border-l-2 pl-3' : 'hover:bg-surface-3 pl-3.5',
        ),
      })}
    </li>
  );
}
