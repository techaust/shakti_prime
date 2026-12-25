'use client';

import type { LeadPageDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { loadLeadPage, recheckLeadPage } from '../../actions/leads-page';
import { outcomeForKey, shortcutFor } from '../../screens/calling';
import { leadPageHref, type LeadPageTab } from '../../screens/lead-page';
import { keepPage, nothingInHand } from '../../calls/in-hand';
import { isPageKey } from '../../screens/page-key';
import { useCopilot } from '../../screens/copilot/use-copilot';
import { callableOf } from '../calling/callable-lead';
import { LastCallLine } from '../calling/parts-beside';
import { readOrPassedOn, usePassedOn } from '../calling/passed-on';
import { PartFailure, SignalPlace } from '../calling/signal';
import { useLeadCall } from '../calling/use-lead-call';
import { useNumberKeys } from '../calling/use-number-keys';
import { useReadAgain } from '../calling/use-read-again';
import { settle } from '../screens/settle';
import { useQuery } from '../screens/use-command';
import { leavePage } from '../shell/leave-page';
import { PageLayout } from '../shell/page-layout';
import { askFirst } from './ask-first';
import { leadHeader, useLeadQuestions, useLeadWords } from './lead-actions';
import { LeadBody } from './lead-body';
import { leadPlace } from './lead-place';

/** What stands here once a result handed the lead to a colleague. */
const HandedOn = dynamic(() => import('./handed-on').then((m) => m.HandedOn));

/**
 * A lead's own page (`/leads/[entityId]/[opportunityId]`, docs/runs/phase7/vs-leads.md, point 1):
 * its name, the stages with their days, what it waits for, and its size, calls and chats, with what
 * the reader may do on it. The tab is in the address, so a link opens the same part.
 */
export function LeadPageScreen({
  initial,
  initialTab,
  company,
}: {
  initial: LeadPageDto;
  initialTab: LeadPageTab;
  /** The lead's company, by its name. */
  company: string;
}) {
  const actions = useLeadWords();
  const nav = useTranslations('nav');
  const router = useRouter();
  const [lead, setLead] = useState(initial);
  const [tab, setTab] = useState(initialTab);
  const [quoting, setQuoting] = useState(false);
  const keys = useNumberKeys();
  const { load, failure } = useQuery<LeadPageDto | null>();
  const passedOn = usePassedOn();
  /** The reader's own result handed the lead on: it is not theirs to read any more. */
  const [gone, setGone] = useState(false);
  const { entityId, opportunityId } = lead;

  const { has: wasPassedOn, note: notePassedOn } = passedOn;
  const read = useCallback(
    (by: typeof loadLeadPage) => {
      load(
        async () =>
          readOrPassedOn(
            await settle(() => by({ entityId, opportunityId })),
            wasPassedOn(opportunityId),
          ),
        (answer) => {
          if (answer === null) setGone(true);
          else setLead(answer);
        },
      );
    },
    [load, wasPassedOn, entityId, opportunityId],
  );
  const reread = useCallback(() => {
    read(loadLeadPage);
  }, [read]);

  const onTab = useCallback(
    (next: LeadPageTab) => {
      if (next === tab && !quoting) return;
      askFirst(() => {
        setTab(next);
        setQuoting(false);
        window.history.replaceState(null, '', leadPageHref(entityId, opportunityId, next));
      });
    },
    [entityId, opportunityId, tab, quoting],
  );
  const onQuoting = useCallback((open: boolean) => {
    askFirst(() => {
      setQuoting(open);
    });
  }, []);

  const callable = useMemo(() => (gone ? null : callableOf(lead)), [gone, lead]);
  const call = useLeadCall(callable, false, {
    onSaved: (saved) => {
      notePassedOn(saved);
      reread();
    },
    readAgain: reread,
  });
  useReadAgain(call.logging, {
    lead: () => {
      if (!gone) read(recheckLeadPage);
    },
  });
  const mayLog = lead.can.log && !gone;
  const copilot = useCopilot(mayLog ? callable : null);
  const questions = useLeadQuestions(lead, reread);

  // A customer who rings never takes the page away from a call, a question or a waiting outcome.
  const { dialling, logging } = call;
  const holds =
    (dialling.shown ?? logging.shown ?? logging.picked) !== undefined ||
    logging.held !== null ||
    logging.saving ||
    logging.sending.length + logging.left.length > 0;
  useEffect(() => (holds ? keepPage() : undefined), [holds]);

  // `D` calls, and on Calls a number saves the call with that outcome.
  const { press } = call;
  const { pick, picked } = logging;
  const outcomes = tab === 'calls' && !quoting ? lead.dispositions : undefined;
  useEffect(() => {
    if (!keys.on || !mayLog) return undefined;
    function onKey(event: KeyboardEvent) {
      if (picked !== undefined || !isPageKey(event)) return;
      const shortcut = shortcutFor(event);
      if (shortcut?.kind === 'dial') {
        event.preventDefault();
        press();
      } else if (shortcut?.kind === 'outcome' && outcomes !== undefined) {
        const outcome = outcomeForKey(outcomes, shortcut.key);
        if (outcome === undefined) return;
        event.preventDefault();
        pick(outcome);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [keys.on, mayLog, outcomes, picked, press, pick]);

  const toLeads = { href: '/leads', label: nav('leads') };
  const lastCall = (
    <LastCallLine
      logging={logging}
      onUndone={() => {
        onTab('calls');
      }}
      onOpen={(to) => {
        if (to.opportunityId === opportunityId) onTab('calls');
        // A call left on another lead, before this page was opened.
        else {
          leavePage(() => {
            router.push(leadPageHref(to.entityId, to.opportunityId, 'calls'));
          });
        }
      }}
      onPassedOn={() => {
        if (nothingInHand()) read(recheckLeadPage);
      }}
    />
  );
  if (gone) {
    return (
      <PageLayout width="detail" back={toLeads} title={lead.customerName} tabs={<></>}>
        {lastCall}
        <HandedOn />
      </PageLayout>
    );
  }

  return (
    <PageLayout
      width="detail"
      back={toLeads}
      title={lead.customerName}
      description={leadPlace(lead, company)}
      {...leadHeader({
        lead,
        call,
        keys: keys.on,
        quote: {
          making: quoting,
          onMake: () => {
            onQuoting(true);
          },
        },
        messages: {
          open: tab === 'messages' && !quoting,
          onSelect: () => {
            onTab('messages');
          },
        },
        askSummary: copilot.askBrief,
        ask: questions.ask,
        waits: questions.waits,
        moreRef: questions.moreRef,
        quoteRef: questions.quoteRef,
        words: actions,
      })}
      tabs={<></>}
    >
      <SignalPlace>
        <PartFailure failure={failure} onRetry={reread} />
        {lastCall}
        <LeadBody
          lead={lead}
          tab={tab}
          onTab={onTab}
          quoting={quoting}
          onQuoting={onQuoting}
          quoteButton={questions.quoteRef}
          call={call}
          copilot={copilot}
          keys={keys}
          onChanged={() => {
            reread();
          }}
        />
      </SignalPlace>
      {questions.dialog}
    </PageLayout>
  );
}
