'use client';

import type { LeadPageDto } from '@shakti/contracts';
import { Button, DeferredMenu } from '@shakti/ui';
import { MessagesIcon, MoreIcon, QuotesIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { CallButton } from '../calling/call-button';
import { useLoadedAhead } from '../calling/loaded-ahead';
import type { LeadCall } from '../calling/use-lead-call';
import { whenHere } from '../calling/when-here';
import { usePartOnPress } from '../screens/use-part-on-press';
import type { LeadAsk } from './answered-question';
import type { LeadMoreProps, MessagesPlace } from './lead-more-items';

const loadQuestion = () => import('./answered-question').then((m) => m.AnsweredQuestion);
const loadEntries = () => import('./lead-more-items').then((m) => m.LeadMoreItems);
/** Fetched once the page stands, and until they are here, so that they open should the signal go. */
const OPENS_LATER = [whenHere(loadEntries), whenHere(loadQuestion)];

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

/**
 * More, whose entries come with its menu: as the pointer or the keyboard reaches it, or a moment
 * after the page stands. It waits while the question that was chosen is on its way.
 */
function LeadMore({ waits, ...props }: LeadMoreProps & { waits: boolean }) {
  const t = useLeadWords();
  const shell = useTranslations('shell');
  const label = t('more', { name: props.lead.customerName });
  return (
    <DeferredMenu
      modal={false}
      failed={shell('moreFailed')}
      load={loadEntries}
      pending={waits}
      trigger={
        <Button variant="secondary" size="icon" aria-label={label} title={label}>
          <MoreIcon aria-hidden />
        </Button>
      }
    >
      {(menu, Entries) => <Entries menu={menu} {...props} />}
    </DeferredMenu>
  );
}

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
  /** More of Calling: what an outcome does already is then left out. */
  calling?: LeadMoreProps['calling'];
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
  // While they are open here, nothing offers to open them.
  const chats = lead.counts.chats > 0 && !('open' in messages && messages.open);
  const quotes = quote !== undefined && can.quote && open;
  const calls = call.way !== 'none';
  const again = lead.state === 'lost' && lead.reopenUntil !== null && can.write;
  const messageBeside = !quotes && !again && calls && chats && can.message;

  const more = (
    <span ref={moreRef} className="flex">
      <LeadMore
        lead={lead}
        calling={calling}
        askSummary={askSummary}
        messages={chats && !messageBeside ? messages : undefined}
        ask={ask}
        waits={waits}
      />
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
