'use client';

import type { CallOutcomeDto } from '@shakti/contracts';
import { cn } from '@shakti/ui';
import { CheckField } from '@shakti/ui/checkbox';
import { NoticeBand } from '@shakti/ui/notice-band';
import { Question } from '@shakti/ui/question';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useEffect, useId, useRef, useState } from 'react';
import { useFailureSentence } from '../screens/failure';
import type { CommandFailure } from '../screens/use-command';
import { Key } from './key';
import { useLoadedAhead } from './loaded-ahead';
import { useNearMoment } from './near-time';
import { neverAnswered } from './signal';
import type { LeadCall } from './use-lead-call';
import { whenHere } from './when-here';

// The detail dialog loads when an outcome first needs it. Without a `loading` of its own the whole
// page would give way to its loading screen meanwhile, the open lead and its call with it.
const loadDialog = whenHere(() => import('./outcome-dialog').then((m) => m.OutcomeDialog));
const OutcomeDialog = dynamic(loadDialog, { loading: () => null });
/** Asked for while the customer is on the line, so it must be here should the signal go. */
const OPENS_LATER = [loadDialog];

/** What an outcome does to this lead, as the server worked it out. */
function Effect({ outcome }: { outcome: CallOutcomeDto }) {
  const t = useTranslations('calling');
  const near = useNearMoment();
  const { effect } = outcome;
  switch (effect.kind) {
    case 'calls_again':
      return t.rich('effect.calls_again', near(effect.at));
    case 'follow_up_later':
    case 'asks_follow_up_reason':
    case 'keeps_follow_up':
      return effect.at === null
        ? t(`effect.${effect.kind}_undated`)
        : t.rich(`effect.${effect.kind}`, near(effect.at));
    default:
      return t(`effect.${effect.kind}`);
  }
}

/** Why the call was not saved, where the person pressed; the focus comes here (K2). */
function NotSaved({ failure }: { failure: CommandFailure }) {
  const t = useTranslations('calling.notSaved');
  const sentence = useFailureSentence(failure);
  const app = useTranslations('app');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
    box.current?.scrollIntoView({ block: 'nearest' });
  }, [failure.attempt]);
  const lost = neverAnswered(failure);
  return (
    <div ref={box} tabIndex={-1} className="scroll-my-20 rounded-lg outline-offset-2">
      <NoticeBand
        tone="failed"
        title={t(lost ? 'unsure' : 'title')}
        detail={
          lost ? (
            t('unsureDetail')
          ) : (
            <>
              {sentence}
              {failure.reference === undefined ? null : (
                <span className="text-text-subtle text-caption mt-1 block">
                  {app('reference', { reference: failure.reference })}
                </span>
              )}
            </>
          )
        }
      />
    </div>
  );
}

/** How soon after the question comes a press on it can still be the one that brought it. */
const SAME_PRESS_MS = 500;

/**
 * Asks whether a result is meant for a customer nobody called from here: the caller may have called
 * from another phone, or a second press may have landed on the next lead. The way out has the
 * keyboard, and a press quicker than the question can be read leaves it standing.
 */
function NotCalled({
  name,
  backTo,
  onKeep,
  onLeave,
}: {
  name: string;
  /** Where the keyboard goes when the button that asked is off by then. */
  backTo: () => HTMLElement | null;
  onKeep: () => void;
  onLeave: () => void;
}) {
  const t = useTranslations('calling.notCalled');
  const common = useTranslations('common');
  const [askedAt] = useState(() => performance.now());
  return (
    <Question
      open
      onOpenChange={onLeave}
      title={t('title', { name })}
      detail={t('detail')}
      confirmLabel={t('save')}
      keepLabel={t('keep')}
      failed={common('openFailed')}
      returnFocusTo={() => [backTo()]}
      onConfirm={() => {
        if (performance.now() - askedAt >= SAME_PRESS_MS) onKeep();
      }}
    />
  );
}

/**
 * How did the call go? The outcomes of the lead's line of business, in the company's own order and
 * on its number keys, each with what it does. One press saves the call, or asks for the detail it
 * needs; the one the assistant suggests is marked, and the person still chooses. A refused save
 * stands above them.
 */
export function Outcomes({
  call,
  outcomes,
  keys,
  suggestedId = null,
}: {
  call: LeadCall;
  outcomes: readonly CallOutcomeDto[];
  keys: { on: boolean; setOn: (on: boolean) => void };
  suggestedId?: string | null;
}) {
  const t = useTranslations('calling.outcomes');
  useLoadedAhead(OPENS_LATER);
  const suggestedNote = useId();
  // The button that was pressed goes off with its press, and the keyboard would be left at the
  // start of the page: it stays with the outcomes.
  const list = useRef<HTMLUListElement>(null);
  const waits = call.logging.onItsWay;
  useEffect(() => {
    if (waits && list.current?.contains(document.activeElement)) list.current.focus();
  }, [waits]);
  const { lead, logging } = call;
  if (lead?.canLog !== true) return null;
  const { picked, saving, onItsWay, leaving, failure } = logging;
  const off = saving || onItsWay || leaving || lead.consentWithdrawn || call.dialling.placing;
  // What was refused is the one to press again.
  const marked = logging.failedOutcomeId ?? suggestedId;
  return (
    <Section
      title={t('title')}
      link={
        <div className="text-text-muted font-normal max-md:hidden pointer-coarse:hidden">
          <CheckField
            label={t('useKeys')}
            checked={keys.on}
            onChange={(event) => {
              keys.setOn(event.target.checked);
            }}
          />
        </div>
      }
    >
      {picked === undefined && failure !== undefined ? <NotSaved failure={failure} /> : null}
      {outcomes.length === 0 ? (
        <p className="text-text-muted">{t('none')}</p>
      ) : (
        // Two beside each other, or one where large letters would break a word.
        <ul
          ref={list}
          tabIndex={-1}
          className="grid outline-none grid-cols-[repeat(auto-fit,minmax(min(100%,max(8.5rem,50%-0.25rem)),1fr))] gap-2 @2xl:grid-cols-4"
        >
          {outcomes.map((outcome) => {
            const suggested = outcome.id === marked;
            return (
              <li key={outcome.id} className="flex min-w-0">
                <button
                  type="button"
                  disabled={off}
                  aria-keyshortcuts={keys.on ? String(outcome.key) : undefined}
                  aria-describedby={suggested ? suggestedNote : undefined}
                  onClick={() => {
                    logging.pick(outcome);
                  }}
                  className={cn(
                    'hover:bg-highlight flex min-h-control-phone w-full min-w-0 flex-col gap-0.5 rounded-lg border px-3 py-2.5 text-left transition-colors duration-(--motion-fast) disabled:cursor-not-allowed disabled:opacity-60',
                    suggested ? 'border-accent bg-accent-soft' : 'border-border-strong bg-surface',
                  )}
                >
                  <span className="flex min-w-0 items-start justify-between gap-2">
                    <span className="min-w-0 font-medium break-words">{outcome.label}</span>
                    {keys.on ? <Key>{outcome.key}</Key> : null}
                  </span>
                  <span className="text-text-muted text-body-dense min-w-0 break-words">
                    <Effect outcome={outcome} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {outcomes.some((outcome) => outcome.id === marked) ? (
        <p id={suggestedNote} className="text-text-muted text-body-dense">
          {t(logging.failedOutcomeId === undefined ? 'suggested' : 'pressAgain')}
        </p>
      ) : null}
      {picked?.need === 'called' ? (
        <NotCalled
          key={lead.opportunityId}
          name={lead.customerName}
          backTo={() => list.current}
          onKeep={() => {
            logging.pick(picked.outcome, true);
          }}
          onLeave={() => {
            logging.setPicked(undefined);
          }}
        />
      ) : null}
      {picked === undefined || picked.need === 'called' ? null : (
        <OutcomeDialog
          outcome={picked.outcome}
          need={picked.need}
          pending={saving}
          failure={failure}
          onSave={(detail) => {
            logging.saveCall(picked.outcome, detail);
          }}
          onCancel={() => {
            logging.setPicked(undefined);
          }}
        />
      )}
    </Section>
  );
}
