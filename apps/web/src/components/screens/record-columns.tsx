import { cn } from '@shakti/ui';
import type { ReactNode } from 'react';

/**
 * A record beside its few key facts. The room it has decides, measured in the reader's own text size:
 * with large text, or on a phone, the two stand one under the other.
 */
export function RecordColumns({
  aside,
  asideLabel,
  narrow = 'factsFirst',
  children,
}: {
  aside?: ReactNode;
  asideLabel: string;
  /** Which of the two is on top when they stand one under the other. */
  narrow?: 'factsFirst' | 'factsLast';
  children: ReactNode;
}) {
  return (
    <div className="@container min-w-0">
      <div className="grid min-w-0 gap-6 @min-[44rem]:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="flex min-w-0 flex-col gap-7">{children}</div>
        {aside === undefined ? null : (
          <aside
            aria-label={asideLabel}
            className={cn(
              'flex min-w-0 flex-col gap-6',
              narrow === 'factsFirst' && '@max-[44rem]:order-first',
            )}
          >
            {aside}
          </aside>
        )}
      </div>
    </div>
  );
}
