'use client';

import type {
  CallLeadDto,
  DispositionDto,
  LeadSearchHitDto,
  LogCallResultDto,
} from '@shakti/contracts';
import { Button, cn, Input } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useId, useState, type ReactNode, type RefObject, type SyntheticEvent } from 'react';
import { searchCallLeads } from '../../actions/calling';
import type { ViewedCompanies } from '../../screens/calling';
import { SEARCH_MIN_CHARS } from '../../screens/contract-values';
import { formatDateTime, formatPhone } from '../../screens/format';
import { FailureMessage } from '../screens/failure';
import { mayBeSaved } from '../screens/settle';
import { useQuery, type CommandFailure } from '../screens/use-command';
import type { UnsavedCall } from './use-call-logging';

// The parts the Cold Caller workspace and the Lead Converter workspace share: a titled panel, a
// key hint, the number to dial, the outcome buttons and the sentence a saved call gets.

/** One titled part of the workspace. */
export function Panel({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section
      aria-labelledby={id}
      className="border-border bg-surface flex min-w-0 flex-col gap-3 rounded-lg border p-4"
    >
      <h2 id={id} className="text-h3">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** The company a lead is with, while several are viewed. */
export function LeadCompany({
  companies,
  entityId,
}: {
  companies: ViewedCompanies;
  entityId: number;
}) {
  const name = companies?.[entityId];
  return name === undefined ? null : (
    <span className="text-text-muted max-w-full truncate text-sm">{name}</span>
  );
}

/** A key the caller can press, as the hints show it. */
export function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className="border-border-strong bg-surface-2 text-text-muted rounded-sm border px-1.5 font-mono text-xs">
      {children}
    </kbd>
  );
}

/** The customer of a lead with who asked, when that is another name than the customer's. */
export function customerAndAsker(lead: { customerName: string; askedBy: string | null }): string {
  return lead.askedBy === null || lead.askedBy === lead.customerName
    ? lead.customerName
    : `${lead.customerName} · ${lead.askedBy}`;
}

/**
 * Whom to ask for on the lead's number, under the customer's name, which may be another's: the
 * person who asked, or that it is not known and whose number it then is.
 */
export function WhoAsked({ lead }: { lead: CallLeadDto }) {
  const t = useTranslations('calling.lead');
  const { askedBy, anotherAsked, contactName } = lead;
  const whose =
    askedBy !== null || !contactName || lead.phoneLast4 === null
      ? undefined
      : t('whoseNumber', { name: contactName });
  return (
    <p className="break-words">
      {[
        askedBy === null
          ? anotherAsked === null
            ? t('askerUnknown')
            : undefined
          : t('askFor', { name: askedBy.name }),
        anotherAsked === null
          ? undefined
          : anotherAsked.name === null
            ? t('anotherAsked')
            : t('anotherAskedNamed', { name: anotherAsked.name }),
        whose,
      ]
        .filter((words) => words !== undefined)
        .join(' ')}
    </p>
  );
}

/** The lead's number in full, asked for with `D`, or why it cannot be shown now. */
export function DialNumber({
  lead,
  shown,
  failure,
  pending,
  leaving,
  onShow,
}: {
  lead: CallLeadDto;
  shown: string | undefined;
  failure: CommandFailure | undefined;
  pending: boolean;
  /** Another lead is on its way: the number of the one being left is not asked for. */
  leaving: boolean;
  onShow: () => void;
}) {
  const t = useTranslations('calling.lead');
  const keys = useTranslations('calling.keys');
  if (lead.phoneLast4 === null) return <p className="text-text-muted">{t('noPhone')}</p>;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-text-muted">{t('phoneEnding', { last4: lead.phoneLast4 })}</span>
        {lead.consentWithdrawn ? null : (
          <Button
            size="sm"
            variant="secondary"
            pending={pending}
            disabled={leaving}
            onClick={onShow}
          >
            {t('showNumber')} <Key>{keys('dial')}</Key>
          </Button>
        )}
      </div>
      {shown === undefined ? null : (
        <p className="flex flex-col">
          <span className="text-text-muted text-sm">{t('numberLabel')}</span>
          <span className="text-h2 tabular-nums">{formatPhone(shown)}</span>
        </p>
      )}
      <FailureMessage failure={failure} />
    </div>
  );
}

/**
 * The outcomes on their number keys, which save the call (with a detail when one is needed). The
 * outcome the Caller Co-pilot suggests for the call just made (`suggestedId`) is marked, and the
 * caller still chooses: nothing is saved until they do.
 */
export function Outcomes({
  lead,
  pending,
  onPick,
  suggestedId = null,
}: {
  lead: CallLeadDto;
  pending: boolean;
  onPick: (outcome: DispositionDto) => void;
  suggestedId?: string | null;
}) {
  const t = useTranslations('calling');
  const suggestedNote = useId();
  const disabled = !lead.canLog || lead.consentWithdrawn;
  return (
    <Panel id="calling-outcomes" title={t('outcomes.title')}>
      {lead.state !== 'open' && lead.state !== 'nurture' ? (
        <p className="text-text-muted">{t('lead.closed')}</p>
      ) : lead.consentWithdrawn ? (
        <p className="text-danger">{t('lead.consentWithdrawn')}</p>
      ) : !lead.canLog ? (
        <p className="text-text-muted">{t('lead.cannotLog')}</p>
      ) : (
        <p className="text-text-muted text-sm">{t('outcomes.hint')}</p>
      )}
      {lead.dispositions.length === 0 ? (
        <p className="text-text-muted">{t('outcomes.none')}</p>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {lead.dispositions.map((outcome) => {
            const suggested = outcome.id === suggestedId;
            return (
              <Button
                key={outcome.id}
                variant={suggested ? 'primary' : 'secondary'}
                className="justify-start"
                disabled={disabled || pending}
                aria-keyshortcuts={String(outcome.key)}
                aria-describedby={suggested ? suggestedNote : undefined}
                onClick={() => {
                  onPick(outcome);
                }}
              >
                <Key>{outcome.key}</Key>
                <span className="truncate">{outcome.label}</span>
              </Button>
            );
          })}
        </div>
      )}
      {lead.dispositions.some((outcome) => outcome.id === suggestedId) ? (
        <p id={suggestedNote} className="text-text-muted text-sm">
          {t('outcomes.suggested')}
        </p>
      ) : null}
    </Panel>
  );
}

/**
 * The calls that were not saved on leads other than the open one, each by its customer's name: the
 * answer came after the caller had gone on. Each stays until its call is saved or it is closed. A
 * save whose answer never came may have been kept, so that one asks the caller to check first.
 */
export function UnsavedCalls({
  calls,
  onOpen,
  onClose,
}: {
  calls: readonly UnsavedCall[];
  onOpen: (call: UnsavedCall) => void;
  onClose: (opportunityId: string) => void;
}) {
  const t = useTranslations('calling.unsaved');
  const common = useTranslations('common');
  return calls.map((call) => (
    <div
      key={call.opportunityId}
      className="border-danger bg-surface flex min-w-0 flex-col gap-2 rounded-md border p-3 text-sm"
    >
      <p role="alert" className="break-words">
        {t(mayBeSaved(call.failure) ? 'unsure' : 'refused', { name: call.customerName })}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            onOpen(call);
          }}
        >
          {t('open')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            onClose(call.opportunityId);
          }}
        >
          {common('close')}
        </Button>
      </div>
    </div>
  ));
}

/** What a saved call did, in words, for the toast. */
export function savedMessage(
  t: ReturnType<typeof useTranslations<'calling'>>,
  result: LogCallResultDto,
): string {
  const when = result.nextCall === null ? undefined : formatDateTime(result.nextCall.dueAt);
  if (result.attemptsUsedUp && when !== undefined) return t('logged.usedUp', { when });
  switch (result.nextAction) {
    case 'callback':
      return when === undefined ? t('logged.saved') : t('logged.callback', { when });
    case 'retry':
      return when === undefined ? t('logged.saved') : t('logged.nextTry', { when });
    case 'qualified':
      return t('logged.qualified');
    case 'not_interested':
    case 'wrong_number':
      return t('logged.lost');
    case 'nurture':
      return t('logged.nurture');
  }
}

/**
 * The workspace's search (`/`): the caller's leads by name, village or phone. A customer of two
 * companies is a lead of each under one name, so with several companies viewed each names its own.
 */
export function Search({
  inputRef,
  companies,
  onOpen,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  companies: ViewedCompanies;
  onOpen: (hit: LeadSearchHitDto) => void;
}) {
  const t = useTranslations('calling.search');
  const keys = useTranslations('calling.keys');
  const id = useId();
  const [hits, setHits] = useState<LeadSearchHitDto[] | undefined>();
  const search = useQuery<LeadSearchHitDto[]>();

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const q = inputRef.current?.value.trim() ?? '';
    if (q.length < SEARCH_MIN_CHARS) return;
    search.load(() => searchCallLeads({ q }), setHits);
  }

  return (
    <form role="search" onSubmit={submit} className="flex flex-col gap-2">
      <label htmlFor={id} className="text-text-muted text-sm">
        {t('label')} <Key>{keys('search')}</Key>
      </label>
      <Input
        id={id}
        ref={inputRef}
        type="search"
        autoComplete="off"
        aria-describedby={`${id}-helper`}
        onKeyDown={(e) => {
          if (e.key === 'Escape') e.currentTarget.blur();
        }}
      />
      <p id={`${id}-helper`} className="text-text-muted text-xs">
        {t('helper')}
      </p>
      <FailureMessage failure={search.failure} />
      {hits === undefined ? null : hits.length === 0 ? (
        <p className="text-text-muted text-sm">{t('none')}</p>
      ) : (
        <ul aria-label={t('results')} className="flex flex-col gap-1">
          {hits.map((hit) => {
            const words = [customerAndAsker(hit), hit.village]
              .filter((v) => v !== null)
              .join(' · ');
            return (
              <li key={hit.id}>
                <Button
                  variant="ghost"
                  className={cn(
                    'w-full justify-start',
                    companies !== undefined &&
                      'h-auto min-w-0 py-2 text-left whitespace-normal max-md:h-auto',
                  )}
                  onClick={() => {
                    setHits(undefined);
                    onOpen(hit);
                  }}
                >
                  {companies === undefined ? (
                    <span className="truncate">{words}</span>
                  ) : (
                    // The company on a line of its own, so a long name never pushes it out of sight.
                    <span className="flex min-w-0 flex-col items-start">
                      <span className="break-words">{words}</span>{' '}
                      <LeadCompany companies={companies} entityId={hit.entityId} />
                    </span>
                  )}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </form>
  );
}
