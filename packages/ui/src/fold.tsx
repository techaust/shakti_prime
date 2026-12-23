import type { ReactNode } from 'react';
import { ICON_SIZE, OpenIcon } from './icons';
import { join } from './join';

/**
 * What most people do not need, behind its name (docs/08-design-system.md §6): "Earlier rates",
 * with how many there are. It is the browser's own `details`, with no script, so the browser opens
 * it for a word it finds inside and for a link to something inside. Such a link is a plain `<a>`
 * on the same page: Next's `Link` moves there without the browser, which then opens nothing.
 */
export function Fold({
  title,
  count,
  open,
  children,
}: {
  title: ReactNode;
  /** How many it holds, as the caller writes numbers. */
  count?: ReactNode;
  /** It starts open; a person can still close it. */
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={open} className="group/fold min-w-0">
      <summary
        className={join(
          'hover:text-accent-text flex min-h-control cursor-pointer list-none items-center gap-1.5 rounded-sm font-medium',
          'max-md:min-h-control-phone [&::-webkit-details-marker]:hidden',
        )}
      >
        <OpenIcon
          aria-hidden
          className={join(
            ICON_SIZE.inline,
            'text-text-muted shrink-0 transition-transform duration-(--motion-fast) group-open/fold:rotate-90',
          )}
        />
        <span className="min-w-0 break-words">{title}</span>
        {count === undefined ? null : (
          <span className="text-text-muted text-caption tabular-nums">{count}</span>
        )}
      </summary>
      {/* Under the words of its name, clear of the sign. */}
      <div className="min-w-0 pt-1 pb-3 pl-5.5">{children}</div>
    </details>
  );
}
