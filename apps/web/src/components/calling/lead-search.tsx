'use client';

import type { LeadSearchHitDto } from '@shakti/contracts';
import { Button, Field, Input } from '@shakti/ui';
import { BesideRows } from '@shakti/ui/beside-row';
import { SearchIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { useId, useState, type RefObject, type SyntheticEvent } from 'react';
import { searchCallLeads } from '../../actions/calling';
import { SEARCH_MIN_CHARS } from '../../screens/contract-values';
import { useQuery } from '../screens/use-command';
import { Key } from './key';
import { QueueRow } from './queue-parts';
import { PartFailure } from './signal';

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
