import {
  newId,
  type Principal,
  type SalesOrderState,
  type VisitOfferDto,
  type WhatsAppAnswerQueued,
} from '@shakti/contracts';
import {
  executeCommand,
  queueWhatsAppAnswer,
  STANDARD_MILESTONES,
  visitTimeWords,
  WORKSHOP_DEFAULTS,
  type StatusLine,
} from '@shakti/domain';
import { createTranslator } from 'next-intl';
import en from '../../../messages/en.json';
import { formatDate, formatRupees } from '../../print/format';

/*
 * The platform's own answers on a customer's WhatsApp chat (docs/03-roadmap-appendix/phase2.md
 * §7.1): fixed sentences from the message catalogue with the customer's own records filled in,
 * never a model's words. A worker has no person's locale; the catalogue is English (ADR 0014).
 * Amounts and dates are formatted by the print formatters from the stored values, never computed.
 */

/** The catalogue's answers. */
export function answerWords() {
  return createTranslator({ locale: 'en', messages: en, namespace: 'whatsappAnswers' });
}

type Words = ReturnType<typeof answerWords>;

/** The quote states STATUS lists (`app.status_summary()`). */
const QUOTE_STATES = ['sent', 'accepted', 'expired'] as const;

const ORDER_STATES = [
  'draft',
  'confirmed',
  'partially_dispatched',
  'dispatched',
  'invoiced',
  'closed',
  'cancelled',
] as const satisfies readonly SalesOrderState[];

const isOneOf = <T extends string>(values: readonly T[], value: string): value is T =>
  (values as readonly string[]).includes(value);

const PROJECT_STATES = ['active', 'on_hold', 'completed'] as const;

function stateWords(t: Words, line: StatusLine): string {
  if (line.kind === 'quote') {
    return isOneOf(QUOTE_STATES, line.state) ? t(`quoteStates.${line.state}`) : t('unknownState');
  }
  if (line.kind === 'project') {
    return isOneOf(PROJECT_STATES, line.state)
      ? t(`projectStates.${line.state}`)
      : t('unknownState');
  }
  return isOneOf(ORDER_STATES, line.state) ? t(`orderStates.${line.state}`) : t('unknownState');
}

/** A project's current step in words: the Executive's title, else the default step's name. */
function stepWords(t: Words, step: NonNullable<StatusLine['step']>): string {
  if (step.title !== null) return step.title;
  return isOneOf(STANDARD_MILESTONES, step.key) ? t(`defaultSteps.${step.key}`) : t('unknownStep');
}

/**
 * The STATUS answer (PRD WA-03): the customer's own quotes, orders and projects in the company,
 * newest first, as `app.status_summary()` read them for the chat, a project with its next step;
 * a plain sentence when there are none.
 */
export function statusAnswer(lines: readonly StatusLine[]): string {
  const t = answerWords();
  if (lines.length === 0) return t('statusNone');
  const rows = lines.map((line) => {
    if (line.kind === 'project') {
      const values = { ref: line.ref, state: stateWords(t, line) };
      return line.step !== null && line.state === 'active'
        ? t('statusProjectStep', { ...values, step: stepWords(t, line.step) })
        : t('statusProject', values);
    }
    const values = {
      ref: line.ref,
      state: stateWords(t, line),
      total: formatRupees(line.grandTotal ?? '0'),
    };
    if (line.kind === 'order') return t('statusOrder', values);
    return line.state === 'sent' && line.validUntil !== null
      ? t('statusQuoteOpen', { ...values, date: formatDate(line.validUntil) })
      : t('statusQuote', values);
  });
  return [t('statusHeading'), ...rows].join('\n');
}

/**
 * J9: the Concierge's reply offering a customer the free times of a visit
 * (docs/03-roadmap-appendix/phase4.md §8.2), numbered as the offer keeps them, so the customer's
 * reply picks one by its number alone. Each time is written as the visit's messages write it.
 */
export function visitOfferAnswer(offers: readonly VisitOfferDto[]): string {
  const t = answerWords();
  const times = [...offers]
    .sort((a, b) => a.position - b.position)
    .map((o) =>
      t('visitOfferTime', { number: o.position, time: visitTimeWords(new Date(o.startsAt)) }),
    );
  return t('visitOffer', { times: times.join('\n') });
}

/** A quote accepted on WhatsApp, or pressed again after it was. */
export function acceptedAnswer(quoteNo: string, soNo: string, already: boolean): string {
  const t = answerWords();
  return already ? t('alreadyAccepted', { quoteNo, soNo }) : t('accepted', { quoteNo, soNo });
}

/** A code that did not match, that missed too often, or that lapsed. */
export function codeAnswer(
  outcome: { outcome: 'wrong'; triesLeft: number } | { outcome: 'locked' | 'expired' },
): string {
  const t = answerWords();
  if (outcome.outcome === 'wrong') return t('codeWrong', { left: outcome.triesLeft });
  if (outcome.outcome === 'locked') {
    return t('codeLocked', { tries: WORKSHOP_DEFAULTS.whatsapp.otpTries });
  }
  return t('codeExpired');
}

/** What an answer is: a text, the one-time code, or the answer on a quote no longer open. */
export type Answer =
  | { kind: 'text'; body: string }
  | { kind: 'acceptance_code' }
  | { kind: 'quote_expired'; quoteNo: string };

/**
 * Queues an answer on the chat as the platform (`messaging.answer.queue`); the messaging worker
 * checks and sends it. `messageId` may be given (the code is made from it).
 */
export function queueAnswer(
  principal: Principal,
  requestId: string,
  chat: { entityId: number; threadId: string },
  answer: Answer,
  messageId: string = newId(),
): Promise<WhatsAppAnswerQueued> {
  return executeCommand(principal, { entityIds: [chat.entityId], requestId }, queueWhatsAppAnswer, {
    entityId: chat.entityId,
    threadId: chat.threadId,
    messageId,
    answer,
  });
}
