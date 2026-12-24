import type { ReactNode } from 'react';
import { cn } from './cn';

/**
 * Empty state (docs/08-design-system.md §6): one sentence and at most one primary action, under a
 * short title when the sentence needs one. With a title it stands on the page without a box, as
 * the approved design draws it; a screen that still passes only a sentence keeps its dashed box
 * until it is rebuilt.
 */
export function EmptyState({
  title,
  message,
  action,
  icon,
  className,
}: {
  title?: ReactNode;
  message: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-4 px-6 py-12 text-center',
        title === undefined && 'border-border rounded-lg border border-dashed',
        className,
      )}
    >
      {icon === undefined ? null : (
        <span aria-hidden className="text-text-subtle [&_svg]:size-6">
          {icon}
        </span>
      )}
      {title === undefined ? (
        <p className="text-text-muted max-w-sm">{message}</p>
      ) : (
        <div className="flex max-w-sm flex-col gap-1">
          <p className="font-semibold">{title}</p>
          <p className="text-text-muted">{message}</p>
        </div>
      )}
      {action ?? null}
    </div>
  );
}
