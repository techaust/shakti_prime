'use client';

import { cn } from '@shakti/ui';
import { BesideRow, BesideRows } from '@shakti/ui/beside-row';
import { useId, type ReactNode } from 'react';

// The rows of the column of leads (`queue-parts.tsx`), in a file of their own: their code comes
// beside the page's.

/** The rows of the list under one reason: "Asked us to call back". */
export function QueueGroup({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-1">
      <h3 id={id} className="text-text-muted text-caption font-medium">
        {title}
      </h3>
      <BesideRows label={title}>{children}</BesideRows>
    </section>
  );
}

/** One lead in the list: the name on a line of its own with its time, and a line under it. */
export function QueueRow({
  id,
  name,
  line,
  company,
  time,
  late = false,
  chosen,
  buttonRef,
  onOpen,
}: {
  id: string;
  name: string;
  line: ReactNode;
  /** The lead's company, while the list holds leads of several. */
  company?: string | undefined;
  /** When its call is due, or when the lead came in. */
  time?: ReactNode;
  /** That time has passed. */
  late?: boolean;
  chosen: boolean;
  buttonRef?: (button: HTMLButtonElement | null) => void;
  onOpen: () => void;
}) {
  return (
    <BesideRow id={id} chosen={chosen}>
      <button type="button" ref={buttonRef} onClick={onOpen}>
        <span className="flex min-w-0 items-baseline justify-between gap-2">
          <span className="min-w-0 font-medium break-words">{name}</span>
          {time === undefined ? null : (
            <span
              className={cn(
                'text-body-dense shrink-0 tabular-nums',
                late ? 'text-danger font-medium' : chosen ? 'text-text' : 'text-text-muted',
              )}
            >
              {time}
            </span>
          )}
        </span>
        <span
          className={cn(
            'text-body-dense inline-block min-w-0 break-words first-letter:uppercase',
            chosen ? 'text-text' : 'text-text-muted',
          )}
        >
          {line}
        </span>
        {company === undefined ? null : (
          <span
            className={cn(
              'text-body-dense min-w-0 break-words',
              chosen ? 'text-text' : 'text-text-muted',
            )}
          >
            {company}
          </span>
        )}
      </button>
    </BesideRow>
  );
}
