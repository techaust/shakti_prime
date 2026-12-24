'use client';

import type { LeadSearchHitDto } from '@shakti/contracts';
import { Button, Field, Input, cn } from '@shakti/ui';
import { BesideRow, BesideRows } from '@shakti/ui/beside-row';
import { OpenDownIcon, SearchIcon } from '@shakti/ui/icons';
import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import { useId, useState, type ReactNode, type RefObject, type SyntheticEvent } from 'react';
import { searchCallLeads } from '../../actions/calling';
import { SEARCH_MIN_CHARS } from '../../screens/contract-values';
import { useQuery } from '../screens/use-command';
import { Key } from './key';
import { PartFailure } from './signal';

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
            'text-body-dense min-w-0 break-words',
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

/** Find a lead (`/`): the person's leads by name, village or the end of the phone number. */
export function LeadSearch({
  inputRef,
  keys,
  companies,
  onOpen,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  /** The keys are on, so `/` is shown beside the label. */
  keys: boolean;
  /** Named on each lead found, while the reader views several: one customer may be with two. */
  companies?: Record<number, string> | undefined;
  onOpen: (hit: LeadSearchHitDto) => void;
}) {
  const t = useTranslations('calling.search');
  const hints = useTranslations('calling.keys');
  const id = useId();
  const [hits, setHits] = useState<LeadSearchHitDto[]>();
  const [short, setShort] = useState(false);
  const { load, pending, failure } = useQuery<LeadSearchHitDto[]>();

  function find() {
    const q = inputRef.current?.value.trim() ?? '';
    const tooShort = q.length < SEARCH_MIN_CHARS;
    setShort(tooShort);
    if (tooShort) {
      setHits(undefined);
      inputRef.current?.focus();
    } else load(() => searchCallLeads({ q }), setHits);
  }

  return (
    <form
      role="search"
      aria-label={t('label')}
      onSubmit={(event: SyntheticEvent<HTMLFormElement>) => {
        event.preventDefault();
        find();
      }}
      className="flex min-w-0 flex-col gap-2"
    >
      <Field
        id={id}
        label={
          <>
            {t('label')} {keys ? <Key>{hints('search')}</Key> : null}
          </>
        }
        helper={t('helper')}
        error={short ? t('tooShort') : undefined}
        actions={
          <Button
            type="submit"
            size="icon"
            variant="secondary"
            pending={pending}
            aria-label={t('find')}
          >
            <SearchIcon aria-hidden />
          </Button>
        }
      >
        <Input
          ref={inputRef}
          type="search"
          autoComplete="off"
          onChange={() => {
            setShort(false);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') event.currentTarget.blur();
          }}
        />
      </Field>
      <PartFailure failure={failure} onRetry={find} />
      {hits === undefined ? null : hits.length === 0 ? (
        <p role="status" className="text-text-muted text-body-dense">
          {t('none')}
        </p>
      ) : (
        <BesideRows label={t('results')}>
          {hits.map((hit) => (
            <QueueRow
              key={hit.id}
              id={`found-${hit.id}`}
              name={hit.customerName}
              line={hit.village ?? ''}
              company={companies?.[hit.entityId]}
              chosen={false}
              onOpen={() => {
                setHits(undefined);
                onOpen(hit);
              }}
            />
          ))}
        </BesideRows>
      )}
    </form>
  );
}
