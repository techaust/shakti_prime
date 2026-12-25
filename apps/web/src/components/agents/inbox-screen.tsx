'use client';

import type { InboxItemDto, InboxPageDto, InboxWaitingDto } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { BesideRow, BesideRows } from '@shakti/ui/beside-row';
import { BackIcon, ICON_SIZE } from '@shakti/ui/icons';
import { ListBeside } from '@shakti/ui/list-beside';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  approveSuggestion,
  completeRoutedWork,
  dismissSuggestion,
  editSuggestion,
  listInbox,
  rejectSuggestion,
} from '../../actions/agents';
import { errorWords } from '../../i18n/error-words';
import { useSayError } from '../../i18n/use-error-words';
import { inboxKeyAction } from '../../screens/inbox-keys';
import {
  actYourself,
  boxesOf,
  callsToAddTogether,
  canCarryOut,
  emptyBox,
  groupOf,
  groupsOf,
  inboxAddress,
  inboxHref,
  kindOf,
  lesserDecision,
  openOf,
  pressOf,
  suggestedQuote,
  waitingGroups,
  whenOf,
  type CallsOfOne,
  type InboxDecision,
  type InboxPress,
} from '../../screens/inbox';
import { useRowInSight } from '../assistants/row-in-sight';
import { DateTime } from '../date-time';
import { FailureMessage } from '../screens/failure';
import { keepWords, keptWords, NO_WORDS, watchKeptWords } from '../screens/kept-words';
import { answerLost } from '../screens/settle';
import { askBeforeLeaving } from '../screens/unsaved';
import { HOLD_MS, useHeld, type HeldAction } from '../screens/use-held';
import { useQuery, type CommandFailure } from '../screens/use-command';
import type { BoxProblem } from './inbox-item';
import {
  addPage,
  changeItems,
  refreshList,
  startList,
  withoutItems,
  type InboxList,
} from './inbox-list';
import type { Unsent } from './inbox-leaving';
import { useInboxWords } from './inbox-words';

// The list comes first. Whatever a press opens, and what is said of a refusal or on the way out, is
// fetched once it stands: these often come with a lost line, when nothing more can be fetched.
const loadItem = () => import('./inbox-item');
const loadNotice = () => import('@shakti/ui/held-notice');
const ListFilters = dynamic(() => import('../shell/list-filters').then((m) => m.ListFilters));
const InboxItem = dynamic(() => loadItem().then((m) => m.InboxItem));
const HeldNotice = dynamic(() => loadNotice().then((m) => m.HeldNotice));
const loadNotes = () => import('./inbox-notes');
const Refused = dynamic(() => loadNotes().then((m) => m.Refused));
const Gone = dynamic(() => loadNotes().then((m) => m.Gone));
const Nothing = dynamic(() => loadNotes().then((m) => m.Nothing));
const WatchReplies = dynamic(() => import('./watch-replies').then((m) => m.WatchReplies));
const KeysFold = dynamic(() => import('../assistants/keys-fold').then((m) => m.KeysFold));

const loadQuestion = () => import('./inbox-question');
const InboxQuestion = dynamic(() => loadQuestion().then((m) => m.InboxQuestion));
const loadTogether = () => import('./add-together');
const AddTogether = dynamic(() => loadTogether().then((m) => m.AddTogether));
const loadLeaving = () => import('./inbox-leaving');
type Leaving = Awaited<ReturnType<typeof loadLeaving>>['InboxLeaving'];

const PAGE_SIZE = 50;

/** A second press so soon after the last is the same press, now over another item's button. */
const SAME_PRESS_MS = 500;

/** Tells a press that comes with the one before it, from when that one was taken. */
function useSamePress() {
  const at = useRef(0);
  const isSame = useCallback(() => Date.now() - at.current < SAME_PRESS_MS, []);
  const taken = useCallback(() => {
    at.current = Date.now();
  }, []);
  return { isSame, taken };
}

/** Typing in a field, or a key on a control that uses it, is never a shortcut. */
function typing(target: EventTarget): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

/** Sends one press by the action that exists for it. */
function send({ input, key }: HeldAction<InboxPress>) {
  const { entityId, itemId, decision, changes } = input;
  const ref = { entityId, itemId };
  if (decision === 'approve') {
    return changes === undefined
      ? approveSuggestion(ref, key)
      : editSuggestion({ ...ref, changes }, key);
  }
  if (decision === 'reject') return rejectSuggestion(ref, key);
  return decision === 'dismiss' ? dismissSuggestion(ref, key) : completeRoutedWork(ref, key);
}

/** An answer that did not go through, with the press it was. */
interface Refusal {
  press: HeldAction<InboxPress>;
  failure: CommandFailure;
  /** The item was read again since, and it still waits here. */
  waits?: boolean;
}

/** Puts the item chosen in the address without asking the server for the page again. */
function choose(params: URLSearchParams, item: string | null, how: 'push' | 'replace'): void {
  const next = new URLSearchParams(params);
  if (item === null) next.delete('item');
  else next.set('item', item);
  const search = next.toString();
  const address = search === '' ? window.location.pathname : `?${search}`;
  if (how === 'push') window.history.pushState(null, '', address);
  else window.history.replaceState(null, '', address);
}

/**
 * What waits in the Agent Inbox (docs/03-roadmap-appendix/phase1.md §7.1): a list by kind beside
 * the item chosen, which the address keeps, so the way back returns to the list. A person's answer
 * waits ten seconds with an Undo before it is sent (`useHeld`); meanwhile the item is out of the
 * list and the next one is open. An answer that is refused puts the item back in its place with
 * the reason and the words the person typed.
 *
 * Keyboard: J and K (or the arrows on the list) move between items, E goes to the first box, O
 * opens the record; A carries out, R and D leave the item or mark it done, each of which opens a
 * question first (WCAG 2.2, 2.1.4); U takes the last answer back. A key acts on the row that holds
 * the focus, else on the open item.
 */
export function InboxScreen({
  initial,
  counts,
  companies,
  person,
  opened,
  openedFailure,
}: {
  initial: InboxPageDto;
  counts: InboxWaitingDto['groups'];
  companies: Record<number, string>;
  /** Who is signed in: what they typed is kept for them alone. */
  person: string;
  /** The item the address names, when the first page lacks it; null when it is not in the inbox. */
  opened?: InboxItemDto | null | undefined;
  /** Why the item the address names could not be read. */
  openedFailure?: CommandFailure | undefined;
}) {
  const t = useTranslations('agentInbox');
  const words = useInboxWords();
  const router = useRouter();
  const params = useSearchParams();
  const chosenId = params.get('item');
  // As the server read them: a kind it does not know is no filter.
  const { group, company } = inboxAddress(Object.fromEntries(params));
  const choice = `${group ?? ''}:${company ?? ''}`;
  const [list, setList] = useState<InboxList>(() => startList(initial, choice, opened));
  if (list.from !== initial) setList(refreshList(list, initial, choice, opened));
  const drafts = useSyncExternalStore(
    watchKeptWords,
    () => keptWords(person),
    () => NO_WORDS,
  );
  const setDrafts = (change: (now: typeof drafts) => typeof drafts) => {
    keepWords(person, change);
  };
  const [answered, setAnswered] = useState<readonly string[]>([]);
  const [left, setLeft] = useState<readonly string[]>([]);
  const [refusals, setRefusals] = useState<Readonly<Record<string, Refusal>>>({});
  const [problem, setProblem] = useState<(BoxProblem & { itemId: string }) | undefined>();
  const [asking, setAsking] = useState<
    { itemId: string; decision: InboxDecision; from: HTMLElement } | undefined
  >();
  const [adding, setAdding] = useState<CallsOfOne | undefined>();
  const [Leaving, setLeaving] = useState<Leaving>();
  const [unsent, setUnsent] = useState<Unsent | undefined>();
  const sayError = useSayError();
  const more = useQuery<InboxPageDto>();
  const lastPress = useSamePress();
  const pushed = useRef(false);
  const beside = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // One that fails is tried again when it is shown.
    for (const load of [
      () => loadItem().then((m) => m.loadQuotePanel()),
      loadNotice,
      loadQuestion,
      loadNotes,
      loadTogether,
    ]) {
      load().catch(() => undefined);
    }
    loadLeaving().then(
      (m) => {
        setLeaving(() => m.InboxLeaving);
      },
      () => undefined,
    );
  }, []);
  const several = Object.keys(companies).length > 1;

  const without = <T,>(all: Readonly<Record<string, T>>, id: string) =>
    Object.fromEntries(Object.entries(all).filter(([key]) => key !== id));
  /** An item in the words of its kind, for the notices: "Reply to Asha". */
  const whatOf = (item: InboxItemDto | undefined) =>
    item === undefined
      ? ''
      : words.what({
          group: groupOf(item),
          subjectName: item.subjectName,
          projectNo: item.project?.projectNo ?? null,
          subjectType: item.subjectType,
        });

  /** Reads a refused item as it is now; undefined when no answer came. */
  async function readAgain({
    itemId,
    entityId,
  }: InboxPress): Promise<'waits' | 'gone' | undefined> {
    const read = await listInbox({ limit: 1, itemId, entityId }).catch(() => undefined);
    if (read?.ok !== true) return undefined;
    const [now] = read.data.items;
    if (now === undefined) {
      setLeft((ids) => [...ids, itemId]);
      return 'gone';
    }
    setList((all) => changeItems(all, (items) => items.map((i) => (i.id === itemId ? now : i))));
    setRefusals((all) => {
      const refusal = all[itemId];
      return refusal === undefined ? all : { ...all, [itemId]: { ...refusal, waits: true } };
    });
    return 'waits';
  }

  const hold = useHeld<InboxPress, unknown>({
    send,
    onSent: ({ input }) => {
      const item = list.known[input.itemId];
      setAnswered((now) => [...now, input.itemId]);
      setList((now) => withoutItems(now, [input.itemId]));
      setDrafts((now) => without(now, input.itemId));
      const kind = item === undefined ? 'other' : kindOf(groupOf(item));
      toast.success(t(`kinds.${kind}.${input.decision === 'approve' ? 'done' : 'kept'}`));
      router.refresh();
    },
    onRefused: (press, failure, page) => {
      const { itemId } = press.input;
      if (page.gone) {
        // Nobody reads the item again here, so only what is known is said: that it did not go
        // through, and why.
        const title = t('refused.left', { what: whatOf(list.known[itemId]) });
        void errorWords.ready(failure.error).then(() => {
          toast.error(title, { description: sayError(failure.error, failure.reference) });
        });
        return;
      }
      setRefusals((now) => ({ ...now, [itemId]: { press, failure } }));
      // Somebody else may have answered it, or the customer written again: read it as it is now.
      void readAgain(press.input).then((stands) => {
        // Only now that the server answers: with no signal the browser would leave the page for
        // its own "no internet" one, and the typed words with it.
        if (stands !== undefined) router.refresh();
      });
    },
    onLeaving: (presses, leave) => {
      // Its question could not be fetched either: nothing stands in the way out.
      if (Leaving === undefined) {
        leave();
        return;
      }
      setUnsent({
        what: presses.map((p) => whatOf(list.known[p.input.itemId])),
        typed: presses.some((p) => p.input.changes !== undefined),
        leave,
      });
    },
  });

  /** Out of the list: answered, or waiting to be sent, or on its way. */
  const away = new Set([
    ...answered,
    ...hold.sending.map((a) => a.input.itemId),
    ...(hold.held === null ? [] : [hold.held.input.itemId]),
  ]);
  const shown = list.items.filter((i) => !away.has(i.id));
  const groups = groupsOf(shown, list.cursor === null ? [] : counts, company);
  const inOrder = groups.flatMap((g) => g.items);
  const known = chosenId === null ? undefined : list.known[chosenId];
  const chosen = known === undefined || away.has(known.id) ? undefined : known;
  useRowInSight(chosen?.id);
  const isGone = (id: string) =>
    left.includes(id) || (opened === null && list.known[id] === undefined);
  /** The items with words the person changed and has not sent. */
  const typed = Object.values(list.known).filter(
    (i) =>
      !away.has(i.id) && !isGone(i.id) && pressOf(i, 'approve', drafts[i.id]).changes !== undefined,
  );
  const askedItem = asking === undefined ? undefined : list.known[asking.itemId];

  function open(id: string | null, how: 'push' | 'replace' = 'push') {
    if (how === 'push') pushed.current = true;
    choose(new URLSearchParams(params), id, how);
  }

  function back() {
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
    } else open(null, 'replace');
  }

  /** Holds the answer for ten seconds and opens the next item. */
  function decide(item: InboxItemDto, decision: InboxDecision) {
    if (away.has(item.id) || lastPress.isSame()) return;
    // The visit a reply is about may have ended while the question about it was open.
    if (decision === 'approve' && !canCarryOut(item)) return;
    const draft = drafts[item.id];
    const empty = decision === 'approve' ? emptyBox(item, draft) : undefined;
    if (empty !== undefined) {
      setProblem((now) => ({ itemId: item.id, name: empty, attempt: (now?.attempt ?? 0) + 1 }));
      if (item.id !== chosenId) open(item.id);
      return;
    }
    lastPress.taken();
    setProblem(undefined);
    const at = inOrder.findIndex((i) => i.id === item.id);
    const next = inOrder[at + 1] ?? inOrder[at - 1];
    hold.hold(pressOf(item, decision, draft), refusals[item.id]?.press);
    setRefusals((now) => without(now, item.id));
    open(next?.id ?? null, chosenId === null ? 'push' : 'replace');
  }

  function undo() {
    const press = hold.undo();
    if (press !== null) open(press.input.itemId, chosenId === null ? 'push' : 'replace');
  }

  /** The item a key acts on: the row that holds the focus, else the one that is open. */
  function itemAt(target: EventTarget): { item: InboxItemDto | undefined; onRow: boolean } {
    const row = (target as Element).closest('[data-beside-row]')?.getAttribute('data-beside-row');
    const id = row ?? chosen?.id;
    return { item: shown.find((i) => i.id === id), onRow: row != null };
  }

  function move(from: InboxItemDto | undefined, by: 1 | -1, onRow: boolean) {
    const at = inOrder.findIndex((i) => i.id === from?.id);
    const to = inOrder[at + by];
    if (to === undefined) return;
    if (onRow || chosen === undefined) {
      beside.current?.querySelector<HTMLElement>(`[data-beside-row="${to.id}"]`)?.focus();
    } else open(to.id, 'replace');
  }

  function toFirstBox(item: InboxItemDto) {
    if (suggestedQuote(item) && !actYourself(item)) {
      void loadItem().then((m) => {
        askBeforeLeaving(() => {
          router.push(m.builderOf(item));
        });
      });
      return;
    }
    if (boxesOf(item).length === 0) return;
    if (item.id !== chosen?.id) open(item.id);
    // The item draws first, and takes the focus as it opens; the box then takes it.
    window.setTimeout(() => {
      beside.current
        ?.querySelector<HTMLElement>(`[id^="inbox-${item.id}-"]:is(input, textarea)`)
        ?.focus();
    }, 50);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // A key pressed in a question over the page is the question's own: React hands it on here.
    if (!event.currentTarget.contains(event.target as Node)) return;
    if (typing(event.target) || event.repeat) return;
    if (event.key.toLowerCase() === 'u' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (hold.held === null) return;
      event.preventDefault();
      undo();
      return;
    }
    const action = inboxKeyAction(event);
    if (action === undefined) return;
    const { item, onRow } = itemAt(event.target);
    if (action === 'next' || action === 'previous') {
      // Beside a long item the arrows scroll it, as they do on any page.
      if (event.key.startsWith('Arrow') && !onRow) return;
      event.preventDefault();
      move(item, action === 'next' ? 1 : -1, onRow);
      return;
    }
    if (item === undefined || isGone(item.id)) return;
    if (action === 'edit') {
      event.preventDefault();
      toFirstBox(item);
    } else if (action === 'open') {
      event.preventDefault();
      void loadItem().then((m) => {
        const record = m.recordOf(item);
        if (record === undefined) return;
        askBeforeLeaving(() => {
          router.push(record.href);
        });
      });
    } else {
      const decision = action === 'approve' ? 'approve' : lesserDecision(item);
      const fits =
        action === 'approve' ? canCarryOut(item) : actYourself(item) === (action === 'dismiss');
      if (!fits) return;
      event.preventDefault();
      setAsking({ itemId: item.id, decision, from: event.target as HTMLElement });
    }
  }

  const heldItem = hold.held === null ? undefined : list.known[hold.held.input.itemId];
  const heldText = (seconds: number): string => {
    if (hold.held === null) return '';
    const { decision } = hold.held.input;
    if (decision === 'dismiss') return t('item.goesAway', { seconds });
    const kind = heldItem === undefined ? 'other' : kindOf(groupOf(heldItem));
    return t(`kinds.${kind}.${decision === 'approve' ? 'goes' : 'stays'}`, { seconds });
  };
  // Those not open now; the open one says it above its boxes.
  const refused = Object.entries(refusals).filter(([id]) => id !== chosen?.id && !away.has(id));
  const kinds = waitingGroups(counts);
  const filtered = group !== undefined || company !== undefined;

  return (
    <div
      className="flex flex-col gap-5"
      data-beside-open={chosen === undefined ? undefined : ''}
      onKeyDown={onKeyDown}
    >
      <div className={chosen === undefined ? 'contents' : 'contents max-md:hidden'}>
        {kinds.length > 1 || several || filtered ? (
          <ListFilters
            label={t('filters.label')}
            startsOver={['item']}
            filters={[
              {
                param: 'kind',
                label: t('filters.kind'),
                all: t('filters.everyKind'),
                options: [...new Set([...kinds, ...(group === undefined ? [] : [group])])].map(
                  (g) => ({
                    value: g,
                    label: t('filters.kindCount', {
                      kind: t(`kinds.${kindOf(g)}.heading`),
                      count: openOf(counts, { group: g, company }),
                    }),
                  }),
                ),
              },
              ...(several
                ? [
                    {
                      param: 'company',
                      label: t('filters.company'),
                      all: t('filters.everyCompany'),
                      options: Object.entries(companies).map(([value, label]) => ({
                        value,
                        label,
                      })),
                    },
                  ]
                : []),
            ]}
          />
        ) : null}
      </div>
      {shown.some((i) => i.answers !== null) ? (
        <WatchReplies
          items={shown}
          opened={askedItem ?? chosen}
          update={(change) => {
            setList((now) => changeItems(now, change));
          }}
        />
      ) : null}
      {refused.map(([id, refusal]) => (
        <Refused
          key={id}
          what={whatOf(list.known[id])}
          reason={refusal.failure.error}
          gone={left.includes(id)}
          waits={refusal.waits === true}
          onOpen={() => {
            open(id, chosenId === null ? 'push' : 'replace');
          }}
        />
      ))}
      {inOrder.length === 0 && chosen === undefined && chosenId === null ? (
        <Nothing filtered={filtered} waits={list.cursor !== null} />
      ) : (
        <div ref={beside}>
          <ListBeside
            listLabel={t('list.label')}
            list={
              <div className="flex flex-col gap-5">
                {groups.map((g) => (
                  <InboxGroupRows
                    key={g.group}
                    heading={t(`kinds.${kindOf(g.group)}.heading`)}
                    count={g.open}
                    // With this kind alone listed, Load more brings the rest.
                    rest={
                      group === undefined && g.open > g.items.length
                        ? {
                            count: g.open - g.items.length,
                            href: inboxHref({ group: g.group, company }),
                          }
                        : undefined
                    }
                    together={
                      g.group === 'crm.task.create'
                        ? callsToAddTogether(g.items).map((calls) => ({
                            calls,
                            all: calls.items.length === g.items.length,
                          }))
                        : []
                    }
                    onTogether={setAdding}
                  >
                    {g.items.map((item) => (
                      <BesideRow key={item.id} id={item.id} chosen={item.id === chosen?.id}>
                        <Link
                          href={inboxHref({
                            group,
                            company,
                            item: item.id,
                          })}
                          prefetch={false}
                          onClick={(event) => {
                            if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                            event.preventDefault();
                            open(item.id, chosenId === null ? 'push' : 'replace');
                          }}
                        >
                          <Row
                            item={item}
                            company={several ? companies[item.entityId] : undefined}
                            refused={refusals[item.id] !== undefined}
                          />
                        </Link>
                      </BesideRow>
                    ))}
                  </InboxGroupRows>
                ))}
                {list.cursor === null ? null : (
                  <Button
                    variant="secondary"
                    className="self-start"
                    pending={more.pending}
                    onClick={() => {
                      const { cursor } = list;
                      more.load(
                        () =>
                          listInbox({
                            limit: PAGE_SIZE,
                            cursor,
                            ...(group === undefined ? {} : { group }),
                            ...(company === undefined ? {} : { entityId: company }),
                          }),
                        (page) => {
                          setList((now) => (now.cursor === cursor ? addPage(now, page) : now));
                        },
                      );
                    }}
                  >
                    {t('list.loadMore')}
                  </Button>
                )}
                <FailureMessage failure={more.failure} />
              </div>
            }
            chosen={
              chosen !== undefined
                ? {
                    id: chosen.id,
                    label: whatOf(chosen),
                    body: (
                      <InboxItem
                        key={chosen.id}
                        item={chosen}
                        company={several ? companies[chosen.entityId] : undefined}
                        draft={drafts[chosen.id] ?? {}}
                        onDraft={(name, value) => {
                          setDrafts((now) => ({
                            ...now,
                            [chosen.id]: { ...now[chosen.id], [name]: value },
                          }));
                        }}
                        problem={problem?.itemId === chosen.id ? problem : undefined}
                        failure={refusals[chosen.id]?.failure}
                        gone={isGone(chosen.id)}
                        onDecide={(decision) => {
                          decide(chosen, decision);
                        }}
                      />
                    ),
                  }
                : chosenId !== null && known === undefined
                  ? {
                      id: chosenId,
                      label: t('title'),
                      body:
                        openedFailure === undefined ? (
                          <Gone />
                        ) : (
                          <FailureMessage failure={openedFailure} />
                        ),
                    }
                  : null
            }
            back={
              <button type="button" onClick={back}>
                <BackIcon aria-hidden className={ICON_SIZE.inline} />
                {t('list.back')}
              </button>
            }
            nothing={<p className="text-text-muted">{t('list.nothingChosen')}</p>}
          />
        </div>
      )}
      <div
        // Above the shell's bar on a phone, and above the item's own buttons while one is open.
        className={`bottom-phone-bar fixed inset-x-4 z-30 mb-2 md:inset-x-auto md:right-6 md:bottom-24 md:mb-0 md:w-108 ${
          chosen === undefined ? '' : 'foot-bar:mb-18'
        }`}
      >
        <div className={hold.held === null ? '' : 'shadow-2 rounded-xl'}>
          <HeldNotice
            held={hold.held}
            endsAt={hold.endsAt}
            seconds={HOLD_MS / 1000}
            pauseProps={hold.pauseProps}
            text={heldText}
            hint={t('held.hint')}
            keyHint={t('held.key')}
            undoLabel={t('held.undo')}
            onUndo={undo}
          />
        </div>
        {Leaving === undefined ? null : (
          <Leaving
            typed={typed.map(whatOf)}
            unsent={unsent}
            waiting={hold.leaving}
            onStay={() => {
              setUnsent(undefined);
            }}
          />
        )}
      </div>
      {inOrder.length === 0 ? null : <KeysHelp />}
      {asking === undefined || askedItem === undefined || away.has(askedItem.id) ? null : (
        <InboxQuestion
          item={askedItem}
          decision={asking.decision}
          draft={drafts[askedItem.id]}
          returnFocusTo={() => [
            // Where the key was pressed: the open item, or a row of the list.
            asking.from,
            beside.current?.querySelector<HTMLElement>(`[data-beside-row="${askedItem.id}"]`),
          ]}
          onConfirm={() => {
            setAsking(undefined);
            decide(askedItem, asking.decision);
          }}
          onClose={() => {
            setAsking(undefined);
          }}
        />
      )}
      {adding === undefined ? null : (
        <AddTogether
          calls={adding}
          pressOf={(item) => pressOf(item, 'approve', drafts[item.id])}
          onClose={() => {
            setAdding(undefined);
          }}
          onAnswered={(added, turnedDown) => {
            setAdding(undefined);
            setAnswered((now) => [...now, ...added]);
            setList((now) => withoutItems(now, added));
            setDrafts((now) => added.reduce((all, id) => without(all, id), now));
            setRefusals((now) => ({ ...now, ...turnedDown }));
            // A colleague may have answered one meanwhile, so each refused one is read again before
            // anything is said of it.
            const refusedNow = Object.values(turnedDown);
            void Promise.all(refusedNow.map((r) => readAgain(r.press.input))).then((stand) => {
              const said = [t('together.added', { count: added.length })];
              for (const name of ['waits', 'gone', 'unsure'] as const) {
                const count = stand.filter((s) => (s ?? 'unsure') === name).length;
                if (count > 0) said.push(t(`together.${name}`, { count }));
              }
              if (refusedNow.length === 0) toast.success(said.join(' '));
              else toast.error(said.join(' '));
            });
            if (chosenId !== null && added.includes(chosenId)) open(null, 'replace');
            // As above: with no signal the page is not asked for again.
            if (!Object.values(turnedDown).some((r) => answerLost(r.failure))) router.refresh();
          }}
        />
      )}
    </div>
  );
}

/** One kind's rows under its heading, with the button that adds one person's calls together. */
function InboxGroupRows({
  heading,
  count,
  rest,
  together,
  onTogether,
  children,
}: {
  heading: string;
  count: number;
  /** Those of this kind that wait further down, and where they are listed. */
  rest: { count: number; href: ReturnType<typeof inboxHref> } | undefined;
  together: { calls: CallsOfOne; all: boolean }[];
  onTogether: (calls: CallsOfOne) => void;
  children: ReactNode;
}) {
  const t = useTranslations('agentInbox.together');
  const list = useTranslations('agentInbox.list');
  const label = ({ calls, all }: { calls: CallsOfOne; all: boolean }) => {
    const size = calls.items.length;
    const { name } = calls;
    if (all || name === null) return size === 2 ? t('both') : t('all', { count: size });
    return size === 2 ? t('bothFor', { name }) : t('allFor', { count: size, name });
  };
  return (
    <section className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5">
        <h2 className="text-text-muted text-body font-semibold">
          {heading} <span className="text-text-subtle font-normal tabular-nums">{count}</span>
        </h2>
        {together.map((one) => (
          <Button
            key={`${String(one.calls.items[0]?.entityId)}:${one.calls.personId}`}
            size="sm"
            variant="ghost"
            // A long name goes on to the next line rather than push the page sideways.
            className="h-auto min-h-8 min-w-0 shrink py-1 text-left whitespace-normal max-md:h-auto max-md:min-h-control-phone"
            onClick={() => {
              onTogether(one.calls);
            }}
          >
            {label(one)}
          </Button>
        ))}
      </div>
      <BesideRows label={heading}>{children}</BesideRows>
      {rest === undefined ? null : (
        <Link
          href={rest.href}
          prefetch={false}
          className="text-accent-text max-md:min-h-control-phone inline-flex items-center self-start px-3.5 py-1 underline-offset-4 hover:underline"
        >
          {list('rest', { count: rest.count })}
        </Link>
      )}
    </section>
  );
}

/** An item in the list: whom it is about, when, and in one line what it holds. */
function Row({
  item,
  company,
  refused,
}: {
  item: InboxItemDto;
  company: string | undefined;
  refused: boolean;
}) {
  const t = useTranslations('agentInbox.list');
  const words = useInboxWords();
  const line = words.line(item);
  return (
    <>
      <span className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3">
        <span className="min-w-0 font-medium break-words">{words.whom(item)}</span>
        <span className="text-text-muted text-caption shrink-0 tabular-nums">
          <DateTime value={whenOf(item)} />
        </span>
      </span>
      {line === null || line === '' ? null : (
        <span className="text-text-muted line-clamp-2 break-words">{line}</span>
      )}
      {company === undefined ? null : (
        <span className="text-text-muted text-caption">{company}</span>
      )}
      {refused ? <span className="text-danger font-medium">{t('notSent')}</span> : null}
    </>
  );
}

const KEYS = [
  ['next', 'J', 'K'],
  ['carryOut', 'A'],
  ['leave', 'R', 'D'],
  ['toChange', 'E'],
  ['toOpen', 'O'],
  ['toUndo', 'U'],
] as const;

function KeysHelp() {
  const t = useTranslations('agentInbox.keys');
  return (
    <KeysFold
      title={t('heading')}
      keys={KEYS.map(([name, ...keys]) => ({ says: t(name), keys }))}
    />
  );
}
