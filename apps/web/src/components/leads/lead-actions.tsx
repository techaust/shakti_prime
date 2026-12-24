'use client';

import type { LeadPageDto, LeadStageDto } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { MessagesIcon, QuotesIcon } from '@shakti/ui/icons';
import type { MoreItem } from '@shakti/ui/more-menu';
import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useRef, useState, type ReactNode, type RefObject } from 'react';
import { customerHref } from '../../screens/customers';
import { CallButton } from '../calling/call-bar';
import { useLoadedAhead } from '../calling/loaded-ahead';
import { useNearTime } from '../calling/near-time';
import type { LeadCall } from '../calling/use-lead-call';
import { PageMore } from '../shell/page-more';
import { useAnswerWords } from './answer-words';
import type { AskedLead, LeadQuestion } from './lead-questions';

const loadQuestion = () => import('./lead-questions').then((m) => m.LeadQuestionDialog);
const LeadQuestionDialog = dynamic(loadQuestion, { loading: () => null });
const OPENS_LATER = [loadQuestion];

/**
 * The questions of a lead on a page: which one is asked, its dialog, and the sentence once it is
 * answered. The focus comes back to More, whose entry opened it.
 */
export function useLeadQuestions(
  lead: (AskedLead & { stages: readonly LeadStageDto[] }) | null,
  onAnswered: (question: LeadQuestion) => void,
) {
  useLoadedAhead(OPENS_LATER);
  const [asked, setAsked] = useState<{ question: LeadQuestion; opportunityId: string }>();
  const moreRef = useRef<HTMLSpanElement>(null);
  const words = useAnswerWords();
  const near = useNearTime();
  const opportunityId = lead?.opportunityId;
  const ask = useCallback(
    (question: LeadQuestion) => {
      if (opportunityId !== undefined) setAsked({ question, opportunityId });
    },
    [opportunityId],
  );
  // Another lead opened meanwhile takes the question away: it was about the one before.
  const open = asked?.opportunityId === opportunityId ? asked : undefined;
  const dialog: ReactNode =
    lead === null || open === undefined ? null : (
      <LeadQuestionDialog
        key={`${open.question}:${open.opportunityId}`}
        question={open.question}
        lead={lead}
        stages={lead.stages}
        returnFocusTo={() => [moreRef.current?.querySelector('button') ?? null]}
        onCancel={() => {
          setAsked(undefined);
        }}
        onAnswered={(answer) => {
          setAsked(undefined);
          const stage =
            'lead' in answer
              ? (lead.stages.find((s) => s.id === answer.lead.stageId)?.name ?? '')
              : '';
          toast.success(words(answer, lead, stage, near));
          onAnswered(answer.question);
        }}
      />
    );
  return { ask, dialog, moreRef };
}

/** The words of the buttons and of More. */
export const useLeadWords = () => useTranslations('leadPage.actions');

/** Where a customer's messages open: here, as a tab, or on the lead's own page. */
export type MessagesPlace = { onSelect: () => void } | { href: Route };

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
  moreRef,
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
  ask: (question: LeadQuestion) => void;
  moreRef: RefObject<HTMLSpanElement | null>;
  words: ReturnType<typeof useLeadWords>;
}): { primary?: ReactNode; secondary?: ReactNode; more: ReactNode } {
  const { can } = lead;
  const open = lead.state === 'open';
  const live = open || lead.state === 'nurture';
  const chats = lead.counts.chats > 0;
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
      ? [{ id: 'message', label: t(can.message ? 'message' : 'readMessages'), ...messages }]
      : []),
    { id: 'customer', label: t('customer'), href: customerHref(lead.accountId, lead.entityId) },
    ...item('callBack', calling === undefined && can.write && live),
    ...item('move', calling === undefined && can.write && open),
    ...item('give', can.assign && live),
    ...item('later', can.write && open),
    ...item('reopen', can.write && lead.state === 'nurture'),
    ...item('win', calling === undefined && can.write && open && lead.sold),
    ...item('lose', calling === undefined && can.write && live, true),
    ...(calling?.last ?? []),
  ];
  const more = (
    <span ref={moreRef} className="flex">
      <PageMore label={t('more', { name: lead.customerName })} items={items} />
    </span>
  );

  if (again) {
    return {
      primary: (
        <Button
          onClick={() => {
            ask('reopen');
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
              <Button aria-keyshortcuts={keys ? 'Q' : undefined} onClick={quote.onMake}>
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
