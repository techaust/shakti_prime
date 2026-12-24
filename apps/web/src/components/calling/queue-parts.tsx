'use client';

import { cn } from '@shakti/ui';
import { OpenDownIcon } from '@shakti/ui/icons';
import { RadioField } from '@shakti/ui/radio-field';
import { useId, useState, type ReactNode } from 'react';

// The column of leads that Calling and Converting put beside the open one
// (docs/runs/phase7/vs-leads.md, points 3 and 6). Its rows are in `queue-rows.tsx`.

/**
 * The list of leads beside the open one: how many there are, its two views, the search and the
 * rows. On a phone it folds to one line, which says how many and who is next (K4), and folds again
 * when a lead opens.
 */
export function QueueFrame<V extends string>({
  title,
  foldText,
  views,
  search,
  current,
  children,
}: {
  /** "13 calls to make". */
  title: string;
  /** The line it folds to on a phone. */
  foldText: string;
  views: {
    label: string;
    value: V;
    options: readonly { value: V; label: string }[];
    onChange: (view: V) => void;
  };
  search: ReactNode;
  /** The open lead: another one folds the list on a phone. */
  current: string | undefined;
  children: ReactNode;
}) {
  const id = useId();
  const [unfolded, setUnfolded] = useState<{ on: string | undefined }>();
  if (unfolded !== undefined && unfolded.on !== current) setUnfolded(undefined);
  const open = unfolded !== undefined;
  return (
    <section
      aria-labelledby={`${id}-title`}
      className="flex min-w-0 flex-col gap-3 min-[64rem]:border-border min-[64rem]:border-r min-[64rem]:pr-5"
    >
      <h2 id={`${id}-title`} className="text-h3 max-[64rem]:sr-only" aria-live="polite">
        {title}
      </h2>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        onClick={() => {
          setUnfolded(open ? undefined : { on: current });
        }}
        className="border-border-strong bg-surface min-h-control-phone flex w-full min-w-0 items-center justify-between gap-3 rounded-lg border px-3.5 py-2 text-left font-medium min-[64rem]:hidden"
      >
        <span className="min-w-0 break-words">{foldText}</span>
        <OpenDownIcon
          aria-hidden
          className={cn('size-4 shrink-0 transition-transform', open && 'rotate-180')}
        />
      </button>
      <div
        id={`${id}-list`}
        className={cn('flex min-w-0 flex-col gap-3', open ? undefined : 'max-[64rem]:hidden')}
      >
        <RadioField
          legend={views.label}
          legendHidden
          look="chips"
          name={`${id}-view`}
          value={views.value}
          options={views.options}
          onValueChange={views.onChange}
        />
        {search}
        {children}
      </div>
    </section>
  );
}
