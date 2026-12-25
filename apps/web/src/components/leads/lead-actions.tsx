'use client';

import type { LeadPageDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { MessagesIcon, QuotesIcon } from '@shakti/ui/icons';
import type { MoreItem } from '@shakti/ui/more-menu';
import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import Link from 'next/link';
import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { customerHref } from '../../screens/customers';
import { CallButton } from '../calling/call-button';
import { useLoadedAhead } from '../calling/loaded-ahead';
import type { LeadCall } from '../calling/use-lead-call';
import { whenHere } from '../calling/when-here';
import { usePartOnPress } from '../screens/use-part-on-press';
import { PageMore } from '../shell/page-more';
import type { LeadAsk } from './answered-question';
import type { LeadQuestion } from './lead-questions';

const loadQuestion = () => import('./answered-question').then((m) => m.AnsweredQuestion);
/** Fetched once the page stands, and until it is here, so that it opens should the signal go. */
const OPENS_LATER = [whenHere(loadQuestion)];

/**
 * The questions of a lead on a page: which one is asked, its dialog, and the sentence once it is
 * answered. The dialog's code comes as one is asked (`usePartOnPress`): More waits meanwhile
 * (`waits`), and with no signal the page says so and the next press asks again. The focus comes back
 * to More, whose entry opened it; `quoteRef` is Make a quote, which takes the focus back once the
 * quote is closed.
 */
export function useLeadQuestions(
  lead: LeadPageDto | null,
  onAnswered: (question: LeadAsk) => void,
) {
  useLoadedAhead(OPENS_LATER);
  const { pending: waits, opened, open, close } = usePartOnPress(loadQuestion);
  const [asked, setAsked] = useState<{ question: LeadAsk; opportunityId: string }>();
  const moreRef = useRef<HTMLSpanElement>(null);
  const quoteRef = useRef<HTMLButtonElement>(null);
  const opportunityId = lead?.opportunityId;
  // Another lead opened meanwhile takes the question away: it was about the one before.
  if (asked !== undefined && asked.opportunityId !== opportunityId) setAsked(undefined);
  const more = () => moreRef.current?.querySelector('button') ?? null;
  /** Asks a question, for the button that was pressed or an entry of More. */
  const ask = (question: LeadAsk, button: HTMLElement | null = more()) => {
    if (opportunityId === undefined || button === null) return;
    setAsked({ question, opportunityId });
    open(button);
  };
  const over = () => {
    setAsked(undefined);
    close();
  };
  const Dialog = opened?.part;
  const dialog: ReactNode =
    lead === null || asked === undefined || Dialog === undefined ? null : (
      <Dialog
        key={`${asked.question}:${asked.opportunityId}`}
        question={asked.question}
        lead={lead}
        returnFocusTo={() => [more()]}
        onCancel={over}
        onAnswered={(question, last) => {
          if (last) over();
          onAnswered(question);
        }}
      />
    );
  return { ask, waits, dialog, moreRef, quoteRef };
}

/** The words of the buttons and of More. */
export const useLeadWords = () => useTranslations('leadPage.actions');

/** Where a customer's messages open: here, as a tab that may be open, or on the lead's own page. */
export type MessagesPlace = { onSelect: () => void; open: boolean } | { href: Route };

/**
 * What a person can do on a lead, for the page's header (docs/runs/phase7/vs-leads.md, points 2 and
 * 3). Where quotes are made, Make a quote is the main one for a person who quotes, with Call beside
 * it; elsewhere, and for the others, it is Call, with Message where the customer has a chat. The
 * rest is under More. Everything follows the one read's `can`: a reader who may do nothing gets no
 * button but the way to the customer.
 */
export function leadHeader({
  lead,
  call,
  keys,
  quote,
  calling,
  askSummary,
  messages,
  ask,
  waits = false,
  moreRef,
  quoteRef,
  words: t,
}: {
  lead: LeadPageDto;
  call: LeadCall;
  /** The letter keys are on, and shown. */
  keys: boolean;
  /** The page makes quotes in place: whether one is being made, and how to begin. */
  quote?: { making: boolean; onMake: () => void };
  /** Calling's own entries; what an outcome does already is then left out of More. */
  calling?: { first: MoreItem[]; last: MoreItem[] };
  /** Has the assistant write its short summary of the customer; left out while it cannot. */
  askSummary?: (() => void) | undefined;
  messages: MessagesPlace;
  ask: (question: LeadAsk, button?: HTMLElement) => void;
  /** The question that was asked is on its way. */
  waits?: boolean;
  moreRef: RefObject<HTMLSpanElement | null>;
  /** Make a quote, where the page has it. */
  quoteRef?: RefObject<HTMLButtonElement | null>;
  words: ReturnType<typeof useLeadWords>;
}): { primary?: ReactNode; secondary?: ReactNode; more: ReactNode } {
  const { can } = lead;
  const open = lead.state === 'open';
  const live = open || lead.state === 'nurture';
  // While they are open here, nothing offers to open them.
  const chats = lead.counts.chats > 0 && !('open' in messages && messages.open);
  const quotes = quote !== undefined && can.quote && open;
  const calls = call.way !== 'none';
  const again = lead.state === 'lost' && lead.reopenUntil !== null && can.write;
  const item = (question: LeadQuestion, offered: boolean, serious = false): MoreItem[] =>
    offered
      ? [
          {
            id: question,
            label: t(question),
            ...(serious ? { serious } : {}),
            onSelect: () => {
              ask(question);
            },
          },
        ]
      : [];
  const messageBeside = !quotes && !again && calls && chats && can.message;

  const items: MoreItem[] = [
    ...(calling?.first ?? []),
    ...(askSummary === undefined
      ? []
      : [{ id: 'summary', label: t('summary'), onSelect: askSummary }]),
    ...(chats && !messageBeside
      ? [
          {
            id: 'message',
            label: t(can.message ? 'message' : 'readMessages'),
            ...('href' in messages ? messages : { onSelect: messages.onSelect }),
          },
        ]
      : []),
    // Whoever asked for no more calls gets no call back and no follow-up calls either.
    { id: 'customer', label: t('customer'), href: customerHref(lead.accountId, lead.entityId) },
    ...item('callBack', calling === undefined && can.write && live && !lead.consentWithdrawn),
    ...item('move', calling === undefined && can.write && open),
    ...item('give', can.assign && live),
    ...item('later', can.write && open && !lead.consentWithdrawn),
    ...item('reopen', can.write && lead.state === 'nurture'),
    ...item('win', calling === undefined && can.write && open && lead.sold),
    // On Calling an outcome closes a lead, but none can be given once the customer asked for no calls.
    ...item('lose', (calling === undefined || lead.consentWithdrawn) && can.write && live, true),
    ...(calling?.last ?? []),
  ];
  const more = (
    <span ref={moreRef} className="flex">
      <PageMore label={t('more', { name: lead.customerName })} items={items} pending={waits} />
    </span>
  );

  if (again) {
    return {
      primary: (
        <Button
          pending={waits}
          onClick={(event) => {
            ask('reopen', event.currentTarget);
          }}
        >
          {t('reopen')}
        </Button>
      ),
      more,
    };
  }
  if (quotes) {
    return {
      // While the quote is made, the builder's own button is the page's main one.
      ...(quote.making
        ? {}
        : {
            primary: (
              <Button
                ref={quoteRef}
                aria-keyshortcuts={keys ? 'Q' : undefined}
                onClick={quote.onMake}
              >
                <QuotesIcon aria-hidden />
                {t('quote')}
              </Button>
            ),
          }),
      ...(calls ? { secondary: <CallButton call={call} keys={keys} /> } : {}),
      more,
    };
  }
  const words = (
    <>
      <MessagesIcon aria-hidden />
      {t('messageShort')}
    </>
  );
  return {
    ...(calls ? { primary: <CallButton call={call} main keys={keys} /> } : {}),
    ...(messageBeside
      ? {
          secondary:
            'href' in messages ? (
              <Button variant="secondary" asChild>
                <Link href={messages.href}>{words}</Link>
              </Button>
            ) : (
              <Button variant="secondary" onClick={messages.onSelect}>
                {words}
              </Button>
            ),
        }
      : {}),
    more,
  };
}
