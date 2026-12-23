'use client';

import type { LeadPageDto, LeadStageDto } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { MessagesIcon, QuotesIcon } from '@shakti/ui/icons';
import type { MoreItem } from '@shakti/ui/more-menu';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useCallback, useRef, useState, type ReactNode, type RefObject } from 'react';
import { customerHref } from '../../screens/customers';
import { CallButton } from '../calling/call-bar';
import { useNearTime } from '../calling/near-time';
import type { LeadCall } from '../calling/use-lead-call';
import { PageMore } from '../shell/page-more';
import { useAnswerWords } from './answer-words';
import type { AskedLead, LeadQuestion } from './lead-questions';

const LeadQuestionDialog = dynamic(
  () => import('./lead-questions').then((m) => m.LeadQuestionDialog),
  { loading: () => null },
);

/**
 * The questions of a lead on a page: which one is asked, its dialog, and the sentence once it is
 * answered. The focus comes back to More, whose entry opened it.
 */
export function useLeadQuestions(
  lead: (AskedLead & { stages: readonly LeadStageDto[] }) | null,
  onAnswered: (question: LeadQuestion) => void,
) {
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

/**
 * What a person can do on a lead, for the page's header (docs/runs/phase7/vs-leads.md, point 2):
 * Make a quote is the main one for a person who quotes, with Call beside it; for the others it is
 * Call, with Message where the customer has a chat. The rest is under More. Everything follows the
 * one read's `can`; a reader who may do nothing gets no button but the way to the customer.
 */
export function leadHeader({
  lead,
  call,
  keys,
  quoting,
  onQuote,
  onMessages,
  ask,
  moreRef,
  words: t,
}: {
  lead: LeadPageDto;
  call: LeadCall;
  /** The letter keys are on, and shown. */
  keys: boolean;
  quoting: boolean;
  onQuote: () => void;
  onMessages: () => void;
  ask: (question: LeadQuestion) => void;
  moreRef: RefObject<HTMLSpanElement | null>;
  words: ReturnType<typeof useTranslations<'leadPage.actions'>>;
}): { primary?: ReactNode; secondary?: ReactNode; more: ReactNode } {
  const { can } = lead;
  const open = lead.state === 'open';
  const chats = lead.counts.chats > 0;
  const quote = can.quote && open;
  const calls = call.way !== 'none';
  const again = lead.state === 'lost' && lead.reopenUntil !== null && can.write;

  const items: MoreItem[] = [
    ...(chats && (quote || !calls)
      ? [{ id: 'message', label: t(can.message ? 'message' : 'readMessages'), onSelect: onMessages }]
      : []),
    { id: 'customer', label: t('customer'), href: customerHref(lead.accountId, lead.entityId) },
    ...(can.write && (open || lead.state === 'nurture')
      ? [
          {
            id: 'callBack',
            label: t('callBack'),
            onSelect: () => {
              ask('callBack');
            },
          },
        ]
      : []),
    ...(can.write && open
      ? [
          {
            id: 'move',
            label: t('move'),
            onSelect: () => {
              ask('move');
            },
          },
        ]
      : []),
    ...(can.assign && (open || lead.state === 'nurture')
      ? [
          {
            id: 'give',
            label: t('give'),
            onSelect: () => {
              ask('give');
            },
          },
        ]
      : []),
    ...(can.write && open
      ? [
          {
            id: 'later',
            label: t('later'),
            onSelect: () => {
              ask('later');
            },
          },
        ]
      : []),
    ...(can.write && lead.state === 'nurture'
      ? [
          {
            id: 'reopen',
            label: t('reopen'),
            onSelect: () => {
              ask('reopen');
            },
          },
        ]
      : []),
    ...(can.write && open && lead.sold
      ? [
          {
            id: 'win',
            label: t('win'),
            onSelect: () => {
              ask('win');
            },
          },
        ]
      : []),
    ...(can.write && (open || lead.state === 'nurture')
      ? [
          {
            id: 'lose',
            label: t('lose'),
            serious: true,
            onSelect: () => {
              ask('lose');
            },
          },
        ]
      : []),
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
  if (quote) {
    return {
      // While the quote is made, the builder's own button is the page's main one.
      ...(quoting
        ? {}
        : {
            primary: (
              <Button aria-keyshortcuts={keys ? 'Q' : undefined} onClick={onQuote}>
                <QuotesIcon aria-hidden />
                {t('quote')}
              </Button>
            ),
          }),
      ...(calls ? { secondary: <CallButton call={call} keys={keys} /> } : {}),
      more,
    };
  }
  return {
    ...(calls ? { primary: <CallButton call={call} main keys={keys} /> } : {}),
    ...(calls && chats && can.message
      ? {
          secondary: (
            <Button variant="secondary" onClick={onMessages}>
              <MessagesIcon aria-hidden />
              {t('messageShort')}
            </Button>
          ),
        }
      : {}),
    more,
  };
}
