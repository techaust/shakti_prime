'use client';

import type {
  AskConversationDetailDto,
  AskConversationDto,
  AskConversationPageDto,
  AskLookup,
  AskMessageDto,
  AskSourceLabelDto,
} from '@shakti/contracts';
import { Button, cn, Field, Textarea } from '@shakti/ui';
import { AddIcon, AskIcon, DoneIcon, ICON_SIZE, OpenIcon } from '@shakti/ui/icons';
import { Question as Ask } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  deleteAskConversation,
  listAskConversations,
  readAskConversation,
} from '../../actions/ask';
import type { SourceReader } from '../../screens/ask';
import { askedConversation, askHref } from '../../screens/ask-address';
import type { StartQuestion } from '../../screens/ask-start';
import { RelatedPages, type RelatedPage } from '../assistants/related-pages';
import { DateTime, momentValues } from '../date-time';
import { ErrorFact, FailureMessage } from '../screens/failure';
import { signInAfter, useCommand, useQuery, type CommandFailure } from '../screens/use-command';
import { Page } from '../shell/page';
import { PageMore } from '../shell/page-more';
import { askQuestion, QUESTION_MAX, type AskAnswer } from './ask-question';

/** An answer with its figures and sources: with a conversation, or as soon as the page stands. */
const loadTurn = () => import('./ask-turn');
const AskTurn = dynamic(() => loadTurn().then((m) => m.AskTurn));
const Question = dynamic(() => loadTurn().then((m) => m.Question));
const Arrived = dynamic(() => loadTurn().then((m) => m.Arrived));

interface Open {
  conversation: AskConversationDto;
  messages: AskMessageDto[];
  sources: Map<string, AskSourceLabelDto>;
}

/** A conversation as it was read, or a new one. */
const opened = (detail: AskConversationDetailDto | undefined): Open | undefined =>
  detail === undefined
    ? undefined
    : {
        conversation: detail.conversation,
        messages: detail.messages,
        sources: byId(detail.sources),
      };

/**
 * Keeps the open conversation in the page's address, so Back from a source, a refresh or a saved
 * link returns to it. The address is replaced, not added to: Back leaves Ask, as it did.
 */
function keepInAddress(conversationId: string | undefined): void {
  if (window.location.pathname !== askHref()) return;
  window.history.replaceState(null, '', askHref(conversationId));
}

/** The conversation the page's address names now. */
const namedInAddress = (): string | undefined =>
  askedConversation(Object.fromEntries(new URLSearchParams(window.location.search)));

/** The view of a screen that has gone, whose late answers show nothing and change no address. */
const GONE = -1;

const byId = (sources: readonly AskSourceLabelDto[]) => new Map(sources.map((s) => [s.id, s]));

/**
 * `/ask` (docs/03-roadmap-appendix/phase2.md §6.5): the person's conversations, the one open, and
 * the question box. A question goes to `POST /api/v1/ask`, whose lines name each lookup as it
 * runs and end with the answer once the grounding filter has passed it. The address names the open
 * conversation.
 */
export function AskScreen({
  initial,
  asked,
  initialOpen,
  initialFailure,
  companyNames,
  brought = '',
  start = [],
  reader = { playbook: false },
  related = [],
}: {
  initial: AskConversationPageDto;
  /** The conversation the address named when the server read the page. */
  asked?: string | undefined;
  /** That conversation, as the server read it for this person. */
  initialOpen?: AskConversationDetailDto | undefined;
  /** Why the conversation the address names could not be opened. */
  initialFailure?: CommandFailure | undefined;
  companyNames: Readonly<Record<number, string>>;
  /** A question the address brings, from Files, in the box for the person to ask. */
  brought?: string;
  /** Questions to begin with, each one Ask can look up for this person. */
  start?: readonly StartQuestion[];
  reader?: SourceReader;
  related?: readonly RelatedPage[];
}) {
  const t = useTranslations('ask');
  const [conversations, setConversations] = useState(initial.conversations);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [open, setOpen] = useState(() => opened(initialOpen));
  const [question, setQuestion] = useState(brought);
  // The question on its way with the lookups run for it so far, and the view it was asked in.
  const [asking, setAsking] = useState<{ question: string; lookups: AskLookup[]; view: number }>();
  const [shownView, setShownView] = useState(0);
  const [arrived, setArrived] = useState<AskMessageDto | undefined>();
  const earlier = useSearchParams().get('view') === 'earlier';
  const [failure, setFailure] = useState<CommandFailure | undefined>();
  const [notOpened, setNotOpened] = useState(initialFailure);
  const [confirming, setConfirming] = useState<string | undefined>();
  const [notice, setNotice] = useState('');
  const read = useQuery<AskConversationDetailDto | undefined>();
  const more = useQuery<AskConversationPageDto>();
  const remove = useCommand(deleteAskConversation);
  const box = useRef<HTMLTextAreaElement>(null);
  const thread = useRef<HTMLElement>(null);
  // Counts what the person has opened or asked here, so an answer that comes late knows whether the
  // conversation it belongs to is still the one shown.
  const view = useRef(0);
  // The conversation on the screen now, and those deleted here, for the answers that come late.
  const shownId = useRef(open?.conversation.id);
  useEffect(() => {
    shownId.current = open?.conversation.id;
  }, [open]);
  const deleted = useRef(new Set<string>());

  /** Puts a conversation, or a new one, on the screen and in the address. */
  function show(next: Open | undefined) {
    if (view.current === GONE) return;
    view.current += 1;
    setShownView(view.current);
    setArrived(undefined);
    setOpen(next);
    keepInAddress(next?.conversation.id);
  }

  useEffect(() => {
    // One that fails is tried again when an answer is shown.
    void loadTurn().catch(() => undefined);
  }, []);
  useEffect(() => {
    view.current = 0;
    return () => {
      view.current = GONE;
    };
  }, []);

  // Back to Ask from another page of the app shows the page as the server first read it, while the
  // address names the conversation left open: that one is read, unless the person is quicker.
  const { load } = read;
  useEffect(() => {
    const named = namedInAddress();
    if (named === asked) return;
    load(
      () =>
        named === undefined
          ? Promise.resolve({ ok: true, data: undefined })
          : readAskConversation({ conversationId: named }),
      (detail) => {
        if (view.current !== 0) return;
        view.current = 1;
        setShownView(1);
        setNotOpened(undefined);
        setOpen(opened(detail));
        if (detail === undefined) return;
        setConversations((all) =>
          all.some((c) => c.id === named) ? all : [detail.conversation, ...all],
        );
      },
    );
  }, [asked, load]);

  function fail(error: string) {
    const to = signInAfter(error, window.location.pathname);
    if (to !== undefined) window.location.assign(to);
    setFailure((previous) => ({ error, attempt: (previous?.attempt ?? 0) + 1 }));
  }

  function choose(conversation: AskConversationDto) {
    setNotice('');
    setConfirming(undefined);
    setFailure(undefined);
    setNotOpened(undefined);
    read.load(
      () => readAskConversation({ conversationId: conversation.id }),
      (detail) => {
        if (deleted.current.has(conversation.id)) return;
        show(opened(detail));
        // On its answer, which a phone's keyboard would cover if the box took the focus.
        thread.current?.focus();
      },
    );
  }

  function startNew() {
    show(undefined);
    setConfirming(undefined);
    setFailure(undefined);
    setNotOpened(undefined);
    setNotice('');
    box.current?.focus();
  }

  /** An answer, shown while `askedIn` is still the view; its conversation tops the list anyway. */
  function answered(event: AskAnswer, askedIn: number) {
    const { conversation, message } = event.turn;
    if (deleted.current.has(conversation.id)) return;
    setConversations((all) => [conversation, ...all.filter((c) => c.id !== conversation.id)]);
    if (view.current !== askedIn) return;
    setOpen((current) => ({
      conversation,
      messages:
        current?.conversation.id === conversation.id ? [...current.messages, message] : [message],
      sources: new Map([...(current?.sources ?? []), ...byId(event.sources)]),
    }));
    setArrived(message);
    keepInAddress(conversation.id);
  }

  async function ask(typed: string) {
    const text = typed.trim();
    if (text === '' || asking !== undefined) return;
    // Asking counts as acting here: a conversation still being read for Back no longer opens.
    view.current += 1;
    const askedIn = view.current;
    setShownView(askedIn);
    setAsking({ question: text, lookups: [], view: askedIn });
    setQuestion('');
    setArrived(undefined);
    setFailure(undefined);
    setNotOpened(undefined);
    setNotice('');
    try {
      await askQuestion(
        { conversationId: open?.conversation.id ?? null, question: text },
        {
          onLookup: (lookup) => {
            setAsking((now) => now && { ...now, lookups: [...now.lookups, lookup] });
          },
          onAnswer: (event) => {
            answered(event, askedIn);
          },
          onFailure: (error) => {
            fail(error);
            // Its words go back to the box, unless the next question is being typed there.
            setQuestion((now) => (now === '' ? text : now));
          },
        },
      );
    } finally {
      setAsking(undefined);
    }
  }

  /**
   * Deletes the open conversation. Its place goes to a new one only when it is still the one shown
   * once the answer comes: one opened or begun meanwhile stays, with its address and what is typed.
   */
  function deleteOpen() {
    if (open === undefined) return;
    const { id, title } = open.conversation;
    remove.run({ conversationId: id }, () => {
      deleted.current.add(id);
      setConversations((all) => all.filter((c) => c.id !== id));
      if (shownId.current !== id) {
        setNotice(t('delete.doneNamed', { title }));
        return;
      }
      show(undefined);
      setConfirming(undefined);
      setNotice(t('delete.done'));
    });
  }

  function loadMore() {
    if (cursor === null) return;
    more.load(
      () => listAskConversations({ cursor }),
      (page) => {
        setConversations((all) => [...all, ...page.conversations]);
        setCursor(page.nextCursor);
      },
    );
  }

  function showEarlier(on: boolean) {
    const params = new URLSearchParams(window.location.search);
    if (on) params.set('view', 'earlier');
    else params.delete('view');
    const search = params.toString();
    window.history.pushState(null, '', search === '' ? askHref() : `${askHref()}?${search}`);
  }

  // A question asked in what is shown; one asked before another was opened goes on unseen.
  const working = asking?.view === shownView ? asking : undefined;
  const several = Object.keys(companyNames).length > 1;
  const covers = (c: AskConversationDto) =>
    c.entityIds.map((e) => companyNames[e] ?? String(e)).join(', ');
  // The question on its way becomes the heading at once, and leaves the box for the next one.
  const heading =
    open?.conversation.title ?? (working === undefined ? t('newTitle') : working.question);
  const started = open !== undefined || working !== undefined;
  const steps = working?.lookups ?? [];

  const under =
    open === undefined ? (
      started ? (
        t('askedNow')
      ) : (
        t('intro')
      )
    ) : (
      <>
        {t.rich('asked', momentValues(open.conversation.updatedAt))}
        {several ? ` ${t('covers', { companies: covers(open.conversation) })}` : ''}
      </>
    );

  return (
    <Page
      width="detail"
      title={
        earlier ? (
          <>
            <span className="lg:hidden">{t('earlier.heading')}</span>
            <span className="max-lg:hidden">{heading}</span>
          </>
        ) : (
          heading
        )
      }
      description={
        earlier ? (
          <>
            <span className="lg:hidden">{t('earlier.kept')}</span>
            <span className="max-lg:hidden">{under}</span>
          </>
        ) : (
          under
        )
      }
      {...(started
        ? {
            primary: (
              <Button onClick={startNew}>
                <AddIcon aria-hidden />
                {t('newQuestion')}
              </Button>
            ),
          }
        : {})}
      secondary={
        <Button
          variant="secondary"
          className="lg:hidden"
          onClick={() => {
            showEarlier(!earlier);
          }}
        >
          {earlier ? t('earlier.back') : t('earlier.open')}
        </Button>
      }
      {...(open === undefined || earlier
        ? {}
        : {
            more: (
              <PageMore
                label={t('more')}
                items={[
                  {
                    id: 'delete',
                    label: t('delete.deleteButton'),
                    serious: true,
                    onSelect: () => {
                      setConfirming(open.conversation.id);
                    },
                  },
                ]}
              />
            ),
          })}
    >
      <RelatedPages pages={related} />
      <div className="grid min-w-0 gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <section
          ref={thread}
          tabIndex={-1}
          aria-label={heading}
          className={cn('flex min-w-0 flex-col gap-7 outline-none', earlier && 'max-lg:hidden')}
        >
          <p role="status" className="text-text-muted empty:hidden">
            {notice}
          </p>
          <FailureMessage failure={notOpened ?? read.failure} />
          {open === undefined ? null : (
            <ol className="flex flex-col gap-7">
              {open.messages.map((m, at) => (
                <li key={m.id}>
                  <AskTurn
                    message={m}
                    sources={open.sources}
                    reader={reader}
                    asHeading={at === 0 && m.question.trim() === open.conversation.title}
                  />
                </li>
              ))}
            </ol>
          )}
          {working === undefined ? null : (
            <div className="flex flex-col gap-4">
              {open === undefined ? null : <Question text={working.question} />}
              <ul className="text-text-muted flex flex-col gap-2">
                {steps.map((step, at) => (
                  <li key={at} className="flex items-center gap-2.5">
                    {at === steps.length - 1 ? <Pulse /> : <Done />}
                    {t(`lookup.${step}`)}
                  </li>
                ))}
                {steps.length === 0 ? (
                  <li className="flex items-center gap-2.5">
                    <Pulse />
                    {t('working')}
                  </li>
                ) : null}
              </ul>
            </div>
          )}
          {/* Read out as it goes: each step, then the answer. The focus stays where it is. */}
          <p role="status" className="sr-only">
            {working === undefined
              ? arrived && <Arrived message={arrived} />
              : steps.length === 0
                ? t('working')
                : t(`lookup.${steps.at(-1) ?? 'list_leads'}`)}
          </p>
          {started ? null : (
            <div className="flex flex-col gap-2">
              <h2 className="text-text-muted font-medium">{t('startHeading')}</h2>
              <ul className="border-border max-w-form flex flex-col border-t">
                {start.map((key) => (
                  <li key={key} className="border-border border-b">
                    <button
                      type="button"
                      onClick={() => void ask(t(`start.${key}`))}
                      className="hover:bg-surface-2 max-md:min-h-control-phone flex w-full items-center gap-2.5 rounded-sm px-2 py-2.5 text-left focus-visible:-outline-offset-2"
                    >
                      <AskIcon
                        aria-hidden
                        className={`${ICON_SIZE.inline} text-text-muted shrink-0`}
                      />
                      <span className="min-w-0 flex-1 break-words">{t(`start.${key}`)}</span>
                      <OpenIcon
                        aria-hidden
                        className={`${ICON_SIZE.inline} text-text-muted shrink-0`}
                      />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void ask(question);
            }}
            className="max-w-form flex flex-col gap-3"
          >
            <FailureMessage failure={failure} />
            <Field
              id="ask-question"
              label={t(started ? 'composer.more' : 'composer.label')}
              {...(asking === undefined ? {} : { helper: t('composer.next') })}
              actions={
                <Button type="submit" disabled={asking !== undefined || question.trim() === ''}>
                  {t('composer.askButton')}
                </Button>
              }
            >
              <Textarea
                ref={box}
                rows={2}
                className="block"
                maxLength={QUESTION_MAX}
                value={question}
                onChange={(event) => {
                  setQuestion(event.target.value);
                }}
                onKeyDown={(event) => {
                  // Enter asks, as in a chat; Shift and Enter begin a new line.
                  if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing)
                    return;
                  event.preventDefault();
                  void ask(question);
                }}
              />
            </Field>
          </form>
        </section>
        <EarlierQuestions
          className={earlier ? '' : 'max-lg:hidden'}
          conversations={conversations}
          openId={open?.conversation.id}
          onChoose={choose}
          more={
            cursor === null ? null : (
              <Button variant="ghost" size="sm" onClick={loadMore} disabled={more.pending}>
                {t('earlier.loadMore')}
              </Button>
            )
          }
          failure={more.failure}
        />
      </div>
      <Asked
        open={confirming !== undefined && confirming === open?.conversation.id}
        pending={remove.pending}
        failure={remove.failure}
        onClose={() => {
          setConfirming(undefined);
        }}
        onDelete={deleteOpen}
      />
    </Page>
  );
}

const Pulse = () => (
  <span
    aria-hidden
    className="bg-accent size-2.5 shrink-0 animate-pulse rounded-full motion-reduce:animate-none"
  />
);
const Done = () => <DoneIcon aria-hidden className={`${ICON_SIZE.inline} text-success shrink-0`} />;

/** The question before an earlier one is deleted for good. */
function Asked({
  open,
  pending,
  failure,
  onClose,
  onDelete,
}: {
  open: boolean;
  pending: boolean;
  failure: CommandFailure | undefined;
  onClose: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations('ask.delete');
  return (
    <Ask
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
      title={t('title')}
      detail={t('detail')}
      confirmLabel={t('deleteForGood')}
      keepLabel={t('keepIt')}
      serious
      pending={pending}
      error={failure === undefined ? undefined : <ErrorFact reason={failure.error} />}
      onConfirm={onDelete}
      failed={t('failed')}
    />
  );
}

/** The person's own questions, the last used first: beside the answer, or on a phone a page of its own. */
function EarlierQuestions({
  className,
  conversations,
  openId,
  onChoose,
  more,
  failure,
}: {
  className: string;
  conversations: readonly AskConversationDto[];
  openId: string | undefined;
  onChoose: (conversation: AskConversationDto) => void;
  more: ReactNode;
  failure: CommandFailure | undefined;
}) {
  const t = useTranslations('ask.earlier');
  return (
    <nav aria-label={t('heading')} className={cn('flex min-w-0 flex-col gap-3', className)}>
      <h2 className="text-h3 max-lg:sr-only">{t('heading')}</h2>
      {conversations.length === 0 ? (
        <p className="text-text-muted">{t('empty')}</p>
      ) : (
        <ul className="flex flex-col gap-0.5">
          {conversations.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => {
                  onChoose(c);
                }}
                aria-current={openId === c.id ? 'true' : undefined}
                className={cn(
                  'max-md:min-h-control-phone flex w-full flex-col justify-center gap-0.5 rounded-md px-3 py-2 text-left',
                  openId === c.id ? 'bg-accent-soft' : 'hover:bg-surface-3',
                )}
              >
                <span className="line-clamp-2 font-medium break-words">{c.title}</span>
                <span className="text-text-muted text-caption">
                  <DateTime value={c.updatedAt} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <FailureMessage failure={failure} />
      {more}
      <p className="text-text-muted text-body-dense max-lg:hidden">{t('kept')}</p>
    </nav>
  );
}
