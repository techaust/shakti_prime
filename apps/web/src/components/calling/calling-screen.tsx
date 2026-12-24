'use client';

import type {
  CallQueueItemDto,
  CallQueuePageDto,
  CallQueueView,
  LeadPageDto,
} from '@shakti/contracts';
import { Button, EmptyState, StatusBadge } from '@shakti/ui';
import { DoneIcon } from '@shakti/ui/icons';
import type { MoreItem } from '@shakti/ui/more-menu';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { listCallQueue } from '../../actions/calling';
import {
  inShownOrder,
  isTypingTarget,
  nextLead,
  outcomeForKey,
  queueGroups,
  shortcutFor,
} from '../../screens/calling';
import { useCopilot } from '../../screens/copilot/use-copilot';
import { leadPageHref } from '../../screens/lead-page';
import { leadHeader, useLeadQuestions, useLeadWords } from '../leads/lead-actions';
import { LeadBand } from '../leads/lead-band';
import { leadPlace } from '../leads/lead-place';
import { AboutLead, LastThings } from '../leads/lead-side';
import { useQuery } from '../screens/use-command';
import { Page } from '../shell/page';
import type { PageBack } from '../shell/page-header-parts';
import { CallArea } from './call-bar';
import { callableOf } from './callable-lead';
import { ExitChecks } from './exit-checks';
import { LastCallLine } from './last-call-line';
import { useLoadedAhead } from './loaded-ahead';
import { ShortTime } from './near-time';
import { Outcomes } from './outcomes';
import { LeadSearch, QueueFrame, QueueGroup, QueueRow } from './queue-parts';
import { PartFailure, SignalPlace } from './signal';
import { useLeadCall } from './use-lead-call';
import { useNumberKeys } from './use-number-keys';
import { useOpenLead } from './use-open-lead';

const loadDetails = () => import('./calling-details').then((m) => m.CallingDetails);
const loadStopCalls = () => import('../leads/stop-calls').then((m) => m.StopCallsDialog);

/** What stands below the outcomes; its code comes beside the page's own. */
const CallingDetails = dynamic(loadDetails, {
  loading: () => <Skeleton className="h-60 w-full" />,
});
const StopCallsDialog = dynamic(loadStopCalls, { loading: () => null });
const OPENS_LATER = [loadStopCalls];

/** How often the queue is read again while the page is in sight: new leads come in all day. */
const QUEUE_READ_MS = 60_000;

/** One lead in the queue: when its call is due, or when it came in, and what it wants. */
function CallRow({
  item,
  company,
  chosen,
  onOpen,
}: {
  item: CallQueueItemDto;
  company: string | undefined;
  chosen: boolean;
  onOpen: () => void;
}) {
  const t = useTranslations('calling');
  return (
    <QueueRow
      id={item.opportunityId}
      name={item.customerName}
      company={company}
      chosen={chosen}
      onOpen={onOpen}
      time={<ShortTime value={item.dueAt ?? item.createdAt} />}
      late={item.reason === 'first_call_late'}
      line={[
        item.consentWithdrawn ? t('doNotCall') : undefined,
        item.village,
        item.attempts > 0 ? t('tries', { count: item.attempts }) : t(`wants.${item.segment}`),
      ]
        .filter((part) => part !== undefined && part !== null)
        .join(', ')}
    />
  );
}

/**
 * Calling (PRD TEL-01, docs/08-design-system.md §6, Caller workspace; docs/runs/phase7/vs-leads.md,
 * point 3): the queue on one side and one lead at a time on the other, worked from the keyboard:
 * `N` the next lead, `1` to `9` the outcome on that key, `D` the call, `/` the search. An outcome
 * saves the call (`calls.log`) after ten seconds in which it can be taken back, and the next lead
 * opens by itself at once.
 */
export function CallingScreen({
  initialQueue,
  initialLead,
  companies,
  severalCompanies,
  callerId,
  callerName,
  entityId,
  back,
}: {
  initialQueue: CallQueuePageDto;
  initialLead: LeadPageDto | null;
  /** The names of the reader's companies. */
  companies: Record<number, string>;
  /** The reader views more than one, so a lead in the list says whose it is. */
  severalCompanies: boolean;
  /** A team member whose queue a team lead is viewing; absent for the reader's own. */
  callerId?: string;
  callerName?: string;
  /** The company the page was opened on, kept when the queue is read again. */
  entityId?: number;
  back?: PageBack;
}) {
  const t = useTranslations('calling');
  useLoadedAhead(OPENS_LATER);
  const nav = useTranslations('nav');
  const actions = useLeadWords();
  const [queue, setQueue] = useState(initialQueue);
  const [view, setView] = useState<CallQueueView>('now');
  const { lead, leaving, open, close, reread, headingRef, pending, failure } =
    useOpenLead(initialLead);
  const [stopping, setStopping] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const keys = useNumberKeys();

  const queueQuery = useQuery<CallQueuePageDto>();
  const moreQuery = useQuery<CallQueuePageDto>();
  const { load: loadQueue } = queueQuery;

  const readQueue = useCallback(
    (which: CallQueueView) => {
      loadQueue(
        () =>
          listCallQueue({
            view: which,
            limit: 50,
            ...(callerId === undefined ? {} : { callerId }),
            ...(entityId === undefined ? {} : { entityId }),
          }),
        setQueue,
      );
    },
    [loadQueue, callerId, entityId],
  );

  useEffect(() => {
    const read = () => {
      if (document.visibilityState === 'visible') readQueue(view);
    };
    const timer = window.setInterval(read, QUEUE_READ_MS);
    document.addEventListener('visibilitychange', read);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', read);
    };
  }, [readQueue, view]);

  // The queue as the page lists it, held for the callbacks that open the next lead.
  const latest = useRef<{ items: readonly CallQueueItemDto[]; openId: string | undefined }>({
    items: [],
    openId: undefined,
  });
  /** Opens the lead after `from`, or none when that was the last. */
  const goNext = useCallback(
    (from: string | undefined) => {
      const next = nextLead(latest.current.items, from);
      if (next !== undefined) open(next);
      return next !== undefined;
    },
    [open],
  );
  const leave = useCallback(
    (opportunityId: string) => {
      if (!goNext(opportunityId)) close();
    },
    [goNext, close],
  );

  const callable = useMemo(() => (lead === null ? null : callableOf(lead)), [lead]);
  const call = useLeadCall(callable, leaving, {
    onSaved: ({ opportunityId }) => {
      // The one that asked for a detail first is still open; a held one was left at its press.
      if (latest.current.openId === opportunityId) leave(opportunityId);
      setQueue((page) => without(page, opportunityId));
      readQueue(view);
    },
    onHeld: ({ opportunityId }) => {
      leave(opportunityId);
    },
  });
  const { logging, press } = call;
  const { pick, picked, held, sending } = logging;
  const copilot = useCopilot(lead?.can.log === true ? callable : null);
  const questions = useLeadQuestions(lead, (question) => {
    if (question === 'reopen') reread();
    else if (lead !== null) {
      setQueue((page) => without(page, lead.opportunityId));
      leave(lead.opportunityId);
    }
    readQueue(view);
  });

  // A call that is being saved is off the list, though the server still counts it.
  const hidden = [held?.input, ...sending.map((one) => one.input)].flatMap((input) =>
    input === undefined ? [] : [input.opportunityId],
  );
  const listed = queue.items.filter((item) => !hidden.includes(item.opportunityId));
  const shown = inShownOrder(listed);
  useEffect(() => {
    latest.current = {
      // The lead being left keeps its place, so that the next one is the one after it.
      items: inShownOrder(queue.items).filter(
        (item) =>
          item.opportunityId === lead?.opportunityId || !hidden.includes(item.opportunityId),
      ),
      openId: lead?.opportunityId,
    };
  });
  const gone = queue.items.length - listed.length;
  const counts = {
    now: Math.max(queue.counts.now - (view === 'now' ? gone : 0), 0),
    later: Math.max(queue.counts.later - (view === 'later' ? gone : 0), 0),
  };
  const all = counts.now + counts.later;
  const title =
    callerName === undefined
      ? t('queue.count', { count: all })
      : t('queue.countOf', { count: all, name: callerName });
  const next = nextLead(shown, lead?.opportunityId);

  const chooseView = useCallback(
    (to: CallQueueView) => {
      setView(to);
      readQueue(to);
    },
    [readQueue],
  );

  // The workspace's keys, on the whole page while no field or dialog has the keyboard.
  const keysOn = keys.on;
  const outcomes = lead?.dispositions;
  const openId = lead?.opportunityId;
  useEffect(() => {
    if (!keysOn) return undefined;
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || picked !== undefined || isTypingTarget(event.target)) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]') !== null) return;
      const shortcut = shortcutFor(event);
      if (shortcut === undefined) return;
      event.preventDefault();
      if (shortcut.kind === 'next') goNext(openId);
      else if (shortcut.kind === 'dial') press();
      else if (shortcut.kind === 'search') {
        // The last search is selected, so the next name typed replaces it.
        searchRef.current?.focus();
        searchRef.current?.select();
      } else if (outcomes !== undefined) {
        const outcome = outcomeForKey(outcomes, shortcut.key);
        if (outcome !== undefined) pick(outcome);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [keysOn, picked, goNext, press, pick, outcomes, openId]);

  function loadMore() {
    const cursor = queue.nextCursor;
    if (cursor === null) return;
    moreQuery.load(
      () =>
        listCallQueue({
          view,
          limit: 50,
          cursor,
          ...(callerId === undefined ? {} : { callerId }),
          ...(entityId === undefined ? {} : { entityId }),
        }),
      (page) => {
        setQueue((before) => ({ ...page, items: [...before.items, ...page.items] }));
      },
    );
  }

  const first: MoreItem[] = [
    ...(next === undefined
      ? []
      : [
          {
            id: 'skip',
            label: t('skip'),
            onSelect: () => {
              open(next);
            },
          },
        ]),
  ];
  const last: MoreItem[] =
    lead !== null && lead.can.write && !lead.consentWithdrawn && lead.can.log
      ? [
          {
            id: 'stop',
            label: t('stopCalls'),
            serious: true,
            onSelect: () => {
              setStopping(true);
            },
          },
        ]
      : [];

  // One company's list says it in the address it was opened by; a list of several, on each row.
  const rowsNamed = severalCompanies && entityId === undefined;
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <SignalPlace>
        <div className="grid min-w-0 grid-cols-1 items-start gap-x-6 gap-y-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
          <QueueFrame
            title={title}
            foldText={
              next === undefined ? title : t('queue.fold', { count: all, name: next.customerName })
            }
            current={openId}
            views={{
              label: t('queue.views'),
              value: view,
              onChange: chooseView,
              options: [
                { value: 'now', label: t('queue.now', { count: counts.now }) },
                { value: 'later', label: t('queue.later', { count: counts.later }) },
              ],
            }}
            search={
              <LeadSearch
                inputRef={searchRef}
                companies={severalCompanies ? companies : undefined}
                keys={keysOn}
                onOpen={(hit) => {
                  open({ entityId: hit.entityId, opportunityId: hit.id });
                }}
              />
            }
          >
            <PartFailure
              failure={queueQuery.failure ?? moreQuery.failure}
              onRetry={() => {
                readQueue(view);
              }}
            />
            {shown.length === 0 ? (
              // With no lead open the page itself says that every call is made.
              lead === null && view === 'now' ? null : (
                <p className="text-text-muted py-2">
                  {t(view === 'now' ? 'queue.empty' : 'queue.noneLater')}
                </p>
              )
            ) : (
              queueGroups(shown).map((group) => (
                <QueueGroup key={group.key} title={t(`group.${group.key}`)}>
                  {group.items.map((item) => (
                    <CallRow
                      key={item.opportunityId}
                      item={item}
                      company={rowsNamed ? companies[item.entityId] : undefined}
                      chosen={item.opportunityId === openId}
                      onOpen={() => {
                        open(item);
                      }}
                    />
                  ))}
                </QueueGroup>
              ))
            )}
            {queue.nextCursor === null ? null : (
              <Button
                variant="secondary"
                className="self-start"
                pending={moreQuery.pending}
                onClick={loadMore}
              >
                {t('queue.more')}
              </Button>
            )}
          </QueueFrame>
          <div className="flex min-w-0 flex-col gap-4" aria-busy={pending}>
            <LastCallLine logging={logging} onUndone={open} onOpen={open} />
            <PartFailure
              failure={failure}
              onRetry={() => {
                if (lead === null) goNext(undefined);
                else reread();
              }}
            />
            {lead === null ? (
              <Page title={nav('calling')} {...(back === undefined ? {} : { back })} tabs={<></>}>
                {failure !== undefined ? null : (
                  <EmptyState
                    icon={<DoneIcon />}
                    title={t('done.title')}
                    message={t(counts.later > 0 ? 'done.later' : 'done.nothing', {
                      count: counts.later,
                    })}
                    {...(counts.later > 0 && view === 'now'
                      ? {
                          action: (
                            <Button
                              variant="secondary"
                              onClick={() => {
                                chooseView('later');
                              }}
                            >
                              {t('done.openLater')}
                            </Button>
                          ),
                        }
                      : {})}
                  />
                )}
              </Page>
            ) : (
              <Page
                {...(back === undefined ? {} : { back })}
                title={
                  <span ref={headingRef} tabIndex={-1} className="outline-none">
                    {lead.customerName}
                  </span>
                }
                badge={<StatusBadge>{lead.stageName}</StatusBadge>}
                description={leadPlace(lead, companies[lead.entityId] ?? '')}
                {...leadHeader({
                  lead,
                  call,
                  keys: keysOn,
                  calling: { first, last },
                  askSummary: copilot.askBrief,
                  messages: { href: leadPageHref(lead.entityId, lead.opportunityId, 'messages') },
                  ask: questions.ask,
                  moreRef: questions.moreRef,
                  words: actions,
                })}
                tabs={<></>}
              >
                <div className="@container flex min-w-0 flex-col gap-5">
                  <CallArea call={call} />
                  <LeadBand lead={lead} />
                  <Outcomes
                    call={call}
                    outcomes={lead.dispositions}
                    keys={keys}
                    suggestedId={copilot.preselectId}
                  />
                  <CallingDetails
                    lead={lead}
                    copilot={copilot}
                    leaving={leaving}
                    keys={keysOn && lead.can.log}
                    onAdded={reread}
                  />
                </div>
              </Page>
            )}
          </div>
        </div>
        {questions.dialog}
        {lead !== null && stopping ? (
          <StopCallsDialog
            key={lead.opportunityId}
            lead={lead}
            returnFocusTo={() => [questions.moreRef.current?.querySelector('button') ?? null]}
            onClose={() => {
              setStopping(false);
            }}
            onStopped={() => {
              setStopping(false);
              reread();
              readQueue(view);
            }}
            onLose={() => {
              setStopping(false);
              questions.ask('lose');
            }}
          />
        ) : null}
      </SignalPlace>
    </div>
  );
}

/** The queue without a lead whose call is saved, until it is read again. */
function without(page: CallQueuePageDto, opportunityId: string): CallQueuePageDto {
  return { ...page, items: page.items.filter((item) => item.opportunityId !== opportunityId) };
}
