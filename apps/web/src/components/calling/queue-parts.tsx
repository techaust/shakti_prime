'use client';

import { cn } from '@shakti/ui';
import { BesideRow, BesideRows } from '@shakti/ui/beside-row';
import { OpenDownIcon } from '@shakti/ui/icons';
import { RadioField } from '@shakti/ui/radio-field';
import { useId, useState, type ReactNode } from 'react';

// The column of leads that Calling and Converting put beside the open one
// (docs/runs/phase7/vs-leads.md, points 3 and 6).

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
      className="flex min-w-0 flex-col gap-3 lg:border-border lg:border-r lg:pr-5"
    >
      <h2 id={`${id}-title`} className="text-h3 max-lg:sr-only" aria-live="polite">
        {title}
      </h2>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        onClick={() => {
          setUnfolded(open ? undefined : { on: current });
        }}
        className="border-border-strong bg-surface min-h-control-phone flex w-full min-w-0 items-center justify-between gap-3 rounded-lg border px-3.5 py-2 text-left font-medium lg:hidden"
      >
        <span className="min-w-0 break-words">{foldText}</span>
        <OpenDownIcon
          aria-hidden
          className={cn('size-4 shrink-0 transition-transform', open && 'rotate-180')}
        />
      </button>
      <div
        id={`${id}-list`}
        className={cn('flex min-w-0 flex-col gap-3', open ? undefined : 'max-lg:hidden')}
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
