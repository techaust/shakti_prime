'use client';

import type {
  ConvertingBoardDto,
  ConvertingLeadDto,
  LeadPageDto,
  NextActionDto,
} from '@shakti/contracts';
import { EmptyState, Skeleton } from '@shakti/ui';
import { DoneIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadConvertingBoard } from '../../actions/converting';
import { isTypingTarget, outcomeForKey } from '../../screens/calling';
import {
  boardInput,
  convertingShortcut,
  groupByRule,
  groupByStage,
  leadKey,
  movedIndex,
  tabOfAction,
} from '../../screens/converting';
import { useCopilot } from '../../screens/copilot/use-copilot';
import type { LeadPageTab } from '../../screens/lead-page';
import { callableOf } from '../calling/callable-lead';
import { ShortTime } from '../calling/near-time';
import { LastCallLine, LeadSearch } from '../calling/parts-beside';
import { QueueFrame, QueueGroup, QueueRow } from '../calling/queue-parts';
import { PartFailure, SignalPlace } from '../calling/signal';
import { useLeadCall } from '../calling/use-lead-call';
import { useNumberKeys } from '../calling/use-number-keys';
import { useOpenLead } from '../calling/use-open-lead';
import { whenHere } from '../calling/when-here';
import { askFirst } from '../leads/ask-first';
import { leadHeader, useLeadQuestions, useLeadWords } from '../leads/lead-actions';
import { LeadBody } from '../leads/lead-body';
import { leadPlace } from '../leads/lead-place';
import { useSizeWords } from '../leads/size-words';
import { useQuery } from '../screens/use-command';
import { Page } from '../shell/page';
import type { PageBack } from '../shell/page-header-parts';

const KeysHelp = dynamic(
  whenHere(() => import('./keys-help').then((m) => m.KeysHelp)),
  {
    loading: () => <Skeleton className="h-9 w-40" />,
  },
);

/** How often the list is read again while the page is in sight. */
const BOARD_READ_MS = 60_000;

type View = 'todo' | 'all';

/**
 * Runs `focus` on the first element matching `selector` inside `root` as soon as one exists: a
 * part that loads its form after it opens (sizing, the quote) has none at first. Gives up after
 * two seconds.
 */
function focusSoon(root: HTMLElement | null, selector: string): void {
  let tries = 0;
  const attempt = () => {
    const target = root?.querySelector<HTMLElement>(selector);
    if (target !== null && target !== undefined) target.focus();
    else if ((tries += 1) < 20) window.setTimeout(attempt, 100);
  };
  window.requestAnimationFrame(attempt);
}

/** Where a lead stands, in the line under its name. */
function useLeadLine(): (lead: ConvertingLeadDto) => string {
  const t = useTranslations('converting.board');
  const states = useTranslations('quotes.state');
  const sizeWords = useSizeWords();
  return (lead) => {
    const size = sizeWords(lead.size);
    const quote = lead.quote;
    return [
      lead.village,
      size ?? lead.pipelineName,
      lead.heldOrder !== null
        ? t('orderHeld')
        : quote === null
          ? undefined
          : t('quoteIs', { number: quote.quoteNo, state: states(quote.state) }),
    ]
      .filter((part) => part !== undefined && part !== null)
      .join(', ');
  };
}

/**
 * Converting (PRD TEL-03, docs/08-design-system.md §6, Caller workspace; docs/runs/phase7/vs-leads.md,
 * point 6): what the rules say to do next and the converter's leads by stage on one side, the open
 * lead on the other with its size, calls, chats and quote, worked from the keyboard
 * (`convertingShortcut`). It opens on the first thing to do. After a call is saved the same lead
 * stays open: a converter goes on to the size and the quote.
 */
export function ConvertingScreen({
  initialBoard,
  initialLead,
  companies,
  severalCompanies,
  ownerId,
  ownerName,
  entityId,
  back,
}: {
  initialBoard: ConvertingBoardDto;
  initialLead: LeadPageDto | null;
  /** The names of the reader's companies. */
  companies: Record<number, string>;
  /** The reader views more than one, so a lead in the list says whose it is. */
  severalCompanies: boolean;
  /** A person of the team whose leads a team lead is viewing; absent for the reader's own. */
  ownerId?: string;
  ownerName?: string;
  /** The company the page was opened on (`?company=`), kept when the board is read again. */
  entityId?: number;
  back?: PageBack;
}) {
  const t = useTranslations('converting');
  const actions = useLeadWords();
  const nav = useTranslations('nav');
  const [board, setBoard] = useState(initialBoard);
  const [view, setView] = useState<View>(initialBoard.actions.length === 0 ? 'all' : 'todo');
  const [tab, setTab] = useState<LeadPageTab>(() => tabOfAction(initialBoard.actions[0]));
  const [quoting, setQuoting] = useState(false);
  const [help, setHelp] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const keys = useNumberKeys();
  const lineOf = useLeadLine();

  const { load: loadBoard, failure: boardFailure } = useQuery<ConvertingBoardDto>();
  const { lead, leaving, open, close, reread, headingRef, pending, failure } =
    useOpenLead(initialLead);

  const refreshBoard = useCallback(() => {
    loadBoard(() => loadConvertingBoard(boardInput({ ownerId, entityId })), setBoard);
  }, [loadBoard, ownerId, entityId]);
  useEffect(() => {
    const read = () => {
      if (document.visibilityState === 'visible') refreshBoard();
    };
    const timer = window.setInterval(read, BOARD_READ_MS);
    document.addEventListener('visibilitychange', read);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', read);
    };
  }, [refreshBoard]);

  const openLead = useCallback(
    (ref: { entityId: number; opportunityId: string }, to: LeadPageTab = 'size') => {
      const go = () => {
        open(ref, () => {
          setTab(to);
          setQuoting(false);
        });
      };
      // The part that is open stays as it stands, with what is typed in it.
      if (ref.opportunityId === lead?.opportunityId && to === tab && !quoting) go();
      else askFirst(go);
    },
    [open, lead?.opportunityId, tab, quoting],
  );

  // A call saved, a size saved or a quote made: the lead and the board are read again.
  const changed = useCallback(() => {
    refreshBoard();
    reread();
  }, [refreshBoard, reread]);

  const callable = useMemo(() => (lead === null ? null : callableOf(lead)), [lead]);
  const call = useLeadCall(callable, leaving, { onSaved: changed });
  const { logging, press } = call;
  const { pick, picked } = logging;
  const copilot = useCopilot(lead?.can.log === true ? callable : null);
  const questions = useLeadQuestions(lead, (question) => {
    if (question === 'give' || question === 'lose' || question === 'later') {
      const next = board.actions.find((a) => a.opportunityId !== lead?.opportunityId);
      if (next === undefined) close();
      else openLead(next, tabOfAction(next));
      refreshBoard();
    } else changed();
  });

  const openId = lead?.opportunityId;
  const rules = groupByRule(board.actions);
  const stages = groupByStage(board.leads);
  const facts = new Map(board.leads.map((one) => [one.opportunityId, one]));
  // The rows in the order the list shows them, for J and K.
  const rows: readonly { key: string; opportunityId: string; tab?: LeadPageTab }[] =
    view === 'todo'
      ? rules.flatMap((group) =>
          group.actions.map((action) => ({
            key: `${action.rule}:${leadKey(action)}`,
            opportunityId: action.opportunityId,
            tab: tabOfAction(action),
          })),
        )
      : stages.flatMap((group) =>
          group.leads.map((one) => ({ key: leadKey(one), opportunityId: one.opportunityId })),
        );
  // A lead with two things to do has two rows; the one of the open tab is the open one.
  const openRows = rows.filter((row) => row.opportunityId === openId);
  const openKey = (openRows.find((row) => row.tab === tab) ?? openRows[0])?.key;
  const latest = useRef(rows);
  useEffect(() => {
    latest.current = rows;
  });

  const moveTo = useCallback(
    (step: 1 | -1) => {
      const all = latest.current;
      const focused = document.activeElement;
      let at = all.findIndex((row) => buttons.current.get(row.key) === focused);
      if (at < 0) at = all.findIndex((row) => row.key === openKey);
      const to = movedIndex(all.length, at, step);
      const target = to === undefined ? undefined : all[to];
      if (target === undefined) return;
      const button = buttons.current.get(target.key);
      button?.focus();
      button?.scrollIntoView({ block: 'nearest' });
    },
    [openKey],
  );
  const holdButton = (key: string) => (button: HTMLButtonElement | null) => {
    if (button === null) buttons.current.delete(key);
    else buttons.current.set(key, button);
  };

  const onTab = useCallback(
    (next: LeadPageTab, then?: () => void) => {
      if (next === tab && !quoting) {
        then?.();
        return;
      }
      askFirst(() => {
        setTab(next);
        setQuoting(false);
        then?.();
      });
    },
    [tab, quoting],
  );
  const onQuoting = useCallback((open: boolean, then?: () => void) => {
    askFirst(() => {
      setQuoting(open);
      then?.();
    });
  }, []);
  const mayQuote = lead !== null && lead.can.quote && lead.state === 'open';
  const outcomes = lead?.dispositions;
  const first: NextActionDto | undefined = board.actions[0];
  const keysOn = keys.on;

  // The workspace's keys, on the whole page while no field or dialog has the keyboard.
  useEffect(() => {
    if (!keysOn) return undefined;
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || picked !== undefined || isTypingTarget(event.target)) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]') !== null) return;
      const shortcut = convertingShortcut(event);
      if (shortcut === undefined) return;
      const needsLead = !['search', 'help', 'move', 'next'].includes(shortcut.kind);
      if (needsLead && (outcomes === undefined || leaving)) return;
      if (shortcut.kind === 'outcome' && (tab !== 'calls' || quoting)) return;
      if (shortcut.kind === 'quote' && !mayQuote) return;
      event.preventDefault();
      switch (shortcut.kind) {
        case 'search':
          // The last search is selected, so the next name typed replaces it.
          searchRef.current?.focus();
          searchRef.current?.select();
          break;
        case 'help':
          setHelp((shown) => !shown);
          break;
        case 'move':
          moveTo(shortcut.step);
          break;
        case 'next':
          if (first !== undefined) openLead(first, tabOfAction(first));
          break;
        case 'log':
          onTab('calls', () => {
            focusSoon(bodyRef.current, 'li > button[aria-keyshortcuts]');
          });
          break;
        case 'callback': {
          const outcome = outcomes?.find((d) => d.nextAction === 'callback');
          onTab('calls', () => {
            if (outcome !== undefined) pick(outcome);
          });
          break;
        }
        case 'sizing':
          onTab('size', () => {
            focusSoon(bodyRef.current, 'form select, form input');
          });
          break;
        case 'quote':
          if (quoting) break;
          onQuoting(true, () => {
            focusSoon(bodyRef.current, 'form select, form input, [role="status"] a');
          });
          break;
        case 'dial':
          press();
          break;
        case 'outcome': {
          const outcome =
            outcomes === undefined ? undefined : outcomeForKey(outcomes, shortcut.key);
          if (outcome !== undefined) pick(outcome);
          break;
        }
      }
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [
    keysOn,
    picked,
    outcomes,
    leaving,
    tab,
    quoting,
    mayQuote,
    first,
    moveTo,
    openLead,
    onTab,
    onQuoting,
    press,
    pick,
  ]);

  const count = board.actions.length;
  const title =
    ownerName === undefined
      ? t('queue.count', { count })
      : t('queue.countOf', { count, name: ownerName });
  const next = board.actions.find((action) => action.opportunityId !== openId);
  const asOf = Date.parse(board.asOf);
  // One company's list was opened by its name; in a list of several each lead says whose it is.
  const companyOf = (of: { entityId: number }) =>
    severalCompanies && entityId === undefined ? companies[of.entityId] : undefined;

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <SignalPlace>
        <div className="grid min-w-0 grid-cols-1 items-start gap-x-6 gap-y-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
          <QueueFrame<View>
            title={title}
            foldText={
              next === undefined ? title : t('queue.fold', { count, name: next.customerName })
            }
            current={openId}
            views={{
              label: t('queue.views'),
              value: view,
              onChange: setView,
              options: [
                { value: 'todo', label: t('queue.todo', { count }) },
                { value: 'all', label: t('queue.all', { count: board.leads.length }) },
              ],
            }}
            search={
              <LeadSearch
                inputRef={searchRef}
                companies={severalCompanies ? companies : undefined}
                keys={keysOn}
                onOpen={(hit) => {
                  openLead({ entityId: hit.entityId, opportunityId: hit.id });
                }}
              />
            }
          >
            <PartFailure failure={boardFailure} onRetry={refreshBoard} />
            {count === 0 && board.leads.length > 0 ? (
              <p className="text-text-muted">
                {t(view === 'todo' ? 'next.empty' : 'next.emptyAll')}
              </p>
            ) : null}
            {board.leads.length === 0 ? (
              <p className="text-text-muted">{t('board.empty')}</p>
            ) : view === 'todo' ? (
              rules.map((group) => (
                <QueueGroup key={group.rule} title={t(`next.rule.${group.rule}`)}>
                  {group.actions.map((action) => {
                    const key = `${action.rule}:${leadKey(action)}`;
                    const about = facts.get(action.opportunityId);
                    return (
                      <QueueRow
                        key={key}
                        id={key}
                        name={action.customerName}
                        line={about === undefined ? '' : lineOf(about)}
                        company={companyOf(action)}
                        {...(action.at === null ? {} : { time: <ShortTime value={action.at} /> })}
                        late={action.rule === 'callback_due'}
                        chosen={key === openKey}
                        buttonRef={holdButton(key)}
                        onOpen={() => {
                          openLead(action, tabOfAction(action));
                        }}
                      />
                    );
                  })}
                </QueueGroup>
              ))
            ) : (
              stages.map((group) => (
                <QueueGroup
                  key={group.key}
                  title={t('board.stage', { name: group.name, count: group.leads.length })}
                >
                  {group.leads.map((one) => {
                    const key = leadKey(one);
                    const due = one.nextCall?.dueAt;
                    return (
                      <QueueRow
                        key={key}
                        id={key}
                        name={one.customerName}
                        line={lineOf(one)}
                        company={companyOf(one)}
                        {...(due === undefined ? {} : { time: <ShortTime value={due} /> })}
                        late={due !== undefined && Date.parse(due) <= asOf}
                        chosen={key === openKey}
                        buttonRef={holdButton(key)}
                        onOpen={() => {
                          openLead(one);
                        }}
                      />
                    );
                  })}
                </QueueGroup>
              ))
            )}
            {board.truncated ? (
              <p className="text-text-muted text-body-dense">{t('board.truncated')}</p>
            ) : null}
            <KeysHelp open={help} onToggle={setHelp} />
          </QueueFrame>
          <div className="flex min-w-0 flex-col gap-4" aria-busy={pending}>
            <LastCallLine
              logging={logging}
              onUndone={(ref) => {
                openLead(ref, 'calls');
              }}
              onOpen={(ref) => {
                openLead(ref, 'calls');
              }}
            />
            <PartFailure failure={failure} onRetry={reread} />
            {lead === null ? (
              <Page
                title={nav('converting')}
                {...(back === undefined ? {} : { back })}
                tabs={<></>}
              >
                {failure !== undefined ? null : (
                  <EmptyState
                    icon={<DoneIcon />}
                    title={t(board.leads.length === 0 ? 'none.title' : 'none.closedTitle')}
                    message={t(board.leads.length === 0 ? 'none.message' : 'lead.empty')}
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
                description={leadPlace(lead, companies[lead.entityId] ?? '')}
                {...leadHeader({
                  lead,
                  call,
                  keys: keysOn,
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
                  moreRef: questions.moreRef,
                  words: actions,
                })}
                tabs={<></>}
              >
                <div ref={bodyRef}>
                  <LeadBody
                    lead={lead}
                    tab={tab}
                    onTab={onTab}
                    quoting={quoting}
                    onQuoting={onQuoting}
                    call={call}
                    copilot={copilot}
                    keys={keys}
                    onChanged={changed}
                  />
                </div>
              </Page>
            )}
          </div>
        </div>
        {questions.dialog}
      </SignalPlace>
    </div>
  );
}
