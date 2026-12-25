'use client';

import type { ThreadViewDto, WhatsAppMessageDto } from '@shakti/contracts';
import { Button, Skeleton, StatusBadge, toast } from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import type { MoreItem } from '@shakti/ui/more-menu';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { forwardRef, useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { rejectSuggestion } from '../../actions/agents';
import { loadThread, recheckThread, returnThread, takeOverThread } from '../../actions/messaging';
import { useLoadedAhead } from '../../components/calling/loaded-ahead';
import { nearDay, useToday } from '../../components/calling/near-time';
import { PartFailure } from '../../components/calling/signal';
import { whenHere } from '../../components/calling/when-here';
import { useCommand, useQuery, type CommandFailure } from '../../components/screens/use-command';
import { PageMore } from '../../components/shell/page-more';
import { EndedDraft, SuggestedDraft, useDraft } from '../concierge/draft-line';
import { draftLineKey } from '../concierge/keys';
import { MESSAGING_REFUSALS, WHATSAPP_MESSAGE_STATUSES } from '../contract-values';
import { customerHref, isOneOf } from '../customers';
import { sizeParts } from '../files';
import { formatDate, formatPhone, formatTime } from '../format';
import { istDay } from '../ist';
import { ChatSkeleton } from './chat-skeleton';
import { ReplyBox, ReplyFrame } from './reply-box';
import { isAnswered, lastOf, readAgain, withEarlier, type ShownChat } from './shown-chat';
import { WAITING_POLL_MS } from './waiting';

const loadReady = whenHere(() => import('./ready-message').then((m) => m.ReadyMessage));
const loadFile = whenHere(() => import('./customer-file').then((m) => m.CustomerFile));
const loadOffers = whenHere(() =>
  import('../concierge/visit-offers').then((m) => m.VisitOffersLine),
);
/** What a chat may show next, which must be here should the signal go. */
const OPENS_LATER = [loadReady, loadFile];

const ReadyMessage = dynamic(loadReady, { loading: () => <Skeleton className="h-40 w-full" /> });
const CustomerFile = dynamic(loadFile, { loading: () => <Skeleton className="h-9 w-40" /> });
/** Reads its own offers, and shows nothing until there are any. */
const VisitOffersLine = dynamic(loadOffers, { loading: () => null });

/** Whether some of a message stands in sight: in the messages' own box, or on the page. */
function inSight(message: Element, inside: Element | null): boolean {
  const { top, bottom } = message.getBoundingClientRect();
  const frame = inside?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };
  return top < frame.bottom && bottom > frame.top;
}

/** The messages in order, a line for each day. */
function byDay(messages: readonly WhatsAppMessageDto[]) {
  const days: { day: string; messages: WhatsAppMessageDto[] }[] = [];
  for (const message of messages) {
    const day = istDay(new Date(message.createdAt));
    const last = days.at(-1);
    if (last?.day === day) last.messages.push(message);
    else days.push({ day, messages: [message] });
  }
  return days;
}

/** "Today", "Yesterday", or the date. */
function DayMark({ at }: { at: string }) {
  const t = useTranslations('messaging.day');
  const near = nearDay(new Date(at), useToday());
  return (
    <p className="text-text-muted text-caption text-center">
      <time dateTime={istDay(new Date(at))}>
        {near === 'today' || near === 'yesterday' ? t(near) : formatDate(new Date(at))}
      </time>
    </p>
  );
}

/**
 * One WhatsApp chat (docs/03-roadmap-appendix/phase2.md §6.1; docs/runs/phase7/vs-leads.md, point
 * 5), in Messages, on a lead and on the customer's page: whose it is, its messages by day with each
 * outbound one's status, files opened through their checks, and one reply box while the customer
 * may be written to freely, else a ready message. Who answers, the assistant or people, is under
 * More. The customer's text is shown as stored, masked. Every change goes through its command, then
 * the chat is read again.
 */
export const WhatsAppThread = forwardRef<
  HTMLTextAreaElement,
  {
    entityId: number;
    threadId: string;
    initial?: ThreadViewDto | undefined;
    /** The chat's company, for a reader of several. */
    company?: string | undefined;
    /**
     * The chat is a screen of its own on a phone: it opens at the newest message, with the reply box
     * in sight. On a customer's or a lead's page the page's own buttons stand there.
     */
    startsAtEnd?: boolean;
    /** The heading's level: 3 under a heading of the page's part. */
    level?: 2 | 3;
    /** A read of the chat says that no reply is waited for any more. */
    onAnswered?: () => void;
  }
>(function WhatsAppThread(
  { entityId, threadId, initial, company, startsAtEnd = false, level = 2, onAnswered },
  replyRef,
) {
  const t = useTranslations('messaging.thread');
  const reply = useTranslations('messaging.reply');
  useLoadedAhead(OPENS_LATER);
  const [chat, setChat] = useState<ShownChat | undefined>(
    initial === undefined ? undefined : { view: initial, earlier: [], cursor: initial.nextCursor },
  );
  const { view, earlier = [], cursor = null } = chat ?? {};
  // How often the chat was read, by a person's act or by itself: the assistant's draft is read with it.
  const [reads, setReads] = useState({ count: 0, quiet: false });
  // How often something came of that, for the parts that need no look every few seconds.
  const [changes, setChanges] = useState(0);
  const [ready, setReady] = useState(false);
  const { load, pending, failure } = useQuery<ThreadViewDto>();
  const more = useQuery<ThreadViewDto>();
  const box = useRef<HTMLOListElement>(null);
  const Heading = level === 2 ? 'h2' : 'h3';

  /** Which read was asked for last, and which is shown: an older answer that comes late is dropped. */
  const asked = useRef(0);
  const answered = useRef(0);
  const newestRead = useRef(initial === undefined ? undefined : lastOf(initial));
  const read = useCallback(
    (by: typeof loadThread) => {
      const turn = (asked.current += 1);
      load(
        () => by({ entityId, threadId }),
        (data) => {
          if (turn < answered.current) return;
          answered.current = turn;
          setChat((shown) => readAgain(shown, data));
          const quiet = by === recheckThread;
          setReads(({ count }) => ({ count: count + 1, quiet }));
          if (!quiet || lastOf(data) !== newestRead.current) setChanges((n) => n + 1);
          newestRead.current = lastOf(data);
        },
      );
    },
    [load, entityId, threadId],
  );
  const reload = useCallback(() => {
    read(loadThread);
  }, [read]);
  useEffect(() => {
    if (initial === undefined) reload();
    // Read once for the chat it is given; a new chat mounts afresh (its key).
  }, [initial, reload]);

  // Read again by itself while the page is in sight: the customer may write, and the assistant
  // files its draft after that.
  useEffect(() => {
    const again = () => {
      if (document.visibilityState === 'visible') read(recheckThread);
    };
    const timer = window.setInterval(again, WAITING_POLL_MS);
    document.addEventListener('visibilitychange', again);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', again);
    };
  }, [read]);

  const tellAnswered = useEffectEvent(() => onAnswered?.());
  useEffect(() => {
    if (view?.thread.needsReply === false) tellAnswered();
  }, [view]);

  const mayAnswer = view?.canSend === true && !view.thread.optedOut;
  const draft = useDraft({ entityId, threadId, reads, off: !mayAnswer });

  // The newest message stands in sight as the chat opens and as one is sent: at the end of the
  // messages' own box, or of the page where a phone shows them whole.
  const newest = view?.messages[0]?.id;
  const shown = useRef<string>(undefined);
  /** The newest message as the person sent something of their own; undefined until they do. */
  const [repliedOn, setRepliedOn] = useState<string | null>();
  /** The person's own last message, which they have read before the chat is read again with it. */
  const [ownLast, setOwnLast] = useState<string>();
  /**
   * What a send was refused for, as it was not read yet: it is said above the reply, and the
   * message comes into sight with the next read.
   */
  const [unread, setUnread] = useState<{ attempt: number; what: 'newMessage' | 'readyChanged' }>();
  const showNew = useRef(false);
  const messagesNow = view?.messages;
  useEffect(() => {
    const list = box.current;
    if (newest === undefined || list === null || shown.current === newest) return;
    const before = messagesNow?.findIndex((message) => message.id === shown.current) ?? -1;
    const first = shown.current === undefined;
    const own = repliedOn === (shown.current ?? null) || showNew.current;
    showNew.current = false;
    shown.current = newest;
    const inBox = list.scrollHeight > list.clientHeight;
    // One that comes by itself moves nobody who reads further up, or elsewhere on the page.
    const last = list.children[list.children.length - 1 - before];
    if (!first && !own && !(before !== -1 && last && inSight(last, inBox ? list : null))) return;
    if (inBox) list.scrollTop = list.scrollHeight;
    else if (startsAtEnd || !first) list.lastElementChild?.scrollIntoView({ block: 'nearest' });
  }, [newest, messagesNow, repliedOn, startsAtEnd]);

  // What the customer wrote last is answered, or the person's own reply is a moment from standing
  // here: a draft for it, whenever it was filed, would answer them twice. It is not offered, and
  // where the person answered here it is set aside, so that nobody else sends it either.
  const answeredHere = repliedOn !== undefined;
  const { draft: filed, drop } = draft;
  const isOver =
    view !== undefined &&
    (isAnswered(view, filed) || (answeredHere && repliedOn === (newest ?? null)));
  const late = isOver && answeredHere && filed?.decidable === true ? filed.itemId : undefined;
  const { run: setAside } = useCommand(rejectSuggestion, `draft-late:${threadId}`);
  useEffect(() => {
    if (late === undefined) return;
    setAside({ entityId, itemId: late }, drop, { subject: late, onFailed: drop });
  }, [late, setAside, entityId, drop]);

  if (view === undefined) {
    return failure === undefined ? (
      <ChatSkeleton />
    ) : (
      <PartFailure failure={failure} onRetry={reload} />
    );
  }
  const { thread } = view;
  // The customer's records went and the number with them: nothing here is theirs to have stopped.
  const erased = thread.number === null;
  // The page's newest messages first, then the earlier pages; shown oldest first.
  const messages = [...view.messages, ...earlier].reverse();
  // Ids stand in the order of the messages, so the later of the two is the greater one.
  const lastRead =
    [newest, ownLast]
      .filter((id) => id !== undefined)
      .sort()
      .at(-1) ?? null;
  const sent = (message?: WhatsAppMessageDto) => {
    setRepliedOn(newest ?? null);
    setOwnLast(message?.id);
    setUnread(undefined);
    setReady(false);
    reload();
  };
  const notAsRead = ({ asRead }: CommandFailure) => {
    if (asRead === undefined) return;
    const what = asRead.changed.includes('newestMessageId') ? 'newMessage' : 'readyChanged';
    setUnread((before) => ({ attempt: (before?.attempt ?? 0) + 1, what }));
    showNew.current = what === 'newMessage';
    reload();
  };
  const number = thread.number === null ? undefined : formatPhone(thread.number);
  const name = thread.customerName ?? number ?? t('numberRemoved');
  const found = isOver ? null : filed;
  const sendable =
    found?.decidable === true && !found.visitEnded && thread.windowOpen ? found : undefined;

  return (
    <div
      className={`flex min-w-0 flex-col gap-4 ${
        // What a phone shows between its two bars, less the way back to the list.
        startsAtEnd
          ? 'max-md:min-h-[calc(100dvh-var(--spacing-topbar)-var(--spacing-phone-bar)-6rem)]'
          : ''
      }`}
      aria-busy={pending}
    >
      <div className="border-border flex min-w-0 items-start justify-between gap-3 border-b pb-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <Heading className={`min-w-0 break-words ${level === 2 ? 'text-h2' : 'text-h3'}`}>
            {thread.accountId === null ? (
              name
            ) : (
              <Link
                href={customerHref(thread.accountId, entityId)}
                className="underline underline-offset-4"
              >
                {name}
              </Link>
            )}
          </Heading>
          <p className="text-text-muted break-words">
            {[thread.customerName === null ? undefined : number, company]
              .filter((part) => part !== undefined)
              .join(', ')}
          </p>
          {thread.optedOut && !erased ? (
            <span>
              <StatusBadge tone="danger">{t('optedOut')}</StatusBadge>
            </span>
          ) : null}
        </div>
        <ChatMore
          entityId={entityId}
          view={view}
          name={name}
          onChanged={reload}
          onReady={
            mayAnswer && thread.windowOpen && !ready && view.templates.length > 0
              ? () => {
                  setReady(true);
                }
              : undefined
          }
        />
      </div>
      <PartFailure failure={failure ?? more.failure} onRetry={reload} />
      {thread.accountId === null && thread.number !== null ? (
        <Holders view={view} entityId={entityId} />
      ) : null}
      {cursor === null ? null : (
        <Button
          variant="secondary"
          className="self-center"
          pending={more.pending}
          onClick={() => {
            more.load(
              () => loadThread({ entityId, threadId, cursor }),
              (data) => {
                setChat((shown) => withEarlier(shown, data));
              },
            );
          }}
        >
          {t('showEarlier')}
        </Button>
      )}
      <ol
        ref={box}
        aria-label={t('messagesLabel')}
        // It scrolls inside itself beside its list, so the keyboard must reach it.
        tabIndex={0}
        className={`flex min-w-0 flex-col gap-2 md:max-h-[55dvh] md:overflow-y-auto md:pr-1 ${startsAtEnd ? 'max-md:scroll-mb-64' : ''}`}
      >
        {byDay(messages).flatMap(({ day, messages: ofDay }) =>
          ofDay.map((message, index) => (
            <MessageItem
              key={message.id}
              message={message}
              entityId={entityId}
              offersHeld={view.offersHeld}
              erased={erased}
              day={index === 0 ? day : undefined}
            />
          )),
        )}
      </ol>
      {/* J9: the visit times the assistant offered here, and the customer's pick. */}
      <VisitOffersLine
        key={`visits:${draftLineKey(view.messages[0]?.id, changes)}`}
        entityId={entityId}
        threadId={thread.id}
      />
      {erased ? null : thread.optedOut ? (
        <p className="text-text-muted">{t('optedOutNote')}</p>
      ) : !view.canSend ? (
        <p className="text-text-muted">{t('readOnly')}</p>
      ) : (
        <>
          {found === null || sendable !== undefined ? (
            <PartFailure failure={draft.failure} onRetry={draft.read} />
          ) : found.decidable ? (
            <EndedDraft entityId={entityId} draft={found} onDiscarded={draft.drop} />
          ) : (
            <SuggestedDraft draft={found} />
          )}
          <ReplyFrame inSight={startsAtEnd}>
            {unread === undefined ? null : (
              <div className="mb-3">
                <ChangedFacts
                  attempt={unread.attempt}
                  title={reply(unread.what)}
                  detail={reply(
                    unread.what === 'newMessage' ? 'newMessageNote' : 'readyChangedNote',
                  )}
                  wasLabel=""
                  nowLabel=""
                  facts={[]}
                />
              </div>
            )}
            {thread.windowOpen && !ready ? (
              <ReplyBox
                ref={replyRef}
                entityId={entityId}
                view={view}
                draft={sendable}
                newest={lastRead}
                onDraftGone={draft.drop}
                onSent={sent}
                onChanged={notAsRead}
              />
            ) : (
              <ReadyMessage
                entityId={entityId}
                view={view}
                newest={lastRead}
                onSent={sent}
                onChanged={notAsRead}
                {...(thread.windowOpen
                  ? {
                      onClose: () => {
                        setReady(false);
                      },
                    }
                  : {})}
              />
            )}
          </ReplyFrame>
        </>
      )}
    </div>
  );
});

/** Why a person takes a chat over from this screen: someone asked for a person. */
const PERSON_HANDOFF = 'request';

/**
 * What else can be done with a chat: open its customer, send a ready message, and take it over from
 * the assistant or give it back. While no assistant answers chats (`assistantOn` false), a chat
 * with people stays with them and nothing of it is offered.
 */
function ChatMore({
  entityId,
  view,
  name,
  onChanged,
  onReady,
}: {
  entityId: number;
  view: ThreadViewDto;
  name: string;
  onChanged: () => void;
  onReady: (() => void) | undefined;
}) {
  const t = useTranslations('messaging.thread');
  const { thread } = view;
  const take = useCommand(takeOverThread, `take:${thread.id}`);
  const give = useCommand(returnThread, `give:${thread.id}`);
  const input = { entityId, threadId: thread.id };
  const items: MoreItem[] = [
    ...(thread.accountId === null
      ? []
      : [
          {
            id: 'customer',
            label: t('openCustomer'),
            href: customerHref(thread.accountId, entityId),
          },
        ]),
    ...(onReady === undefined ? [] : [{ id: 'ready', label: t('sendReady'), onSelect: onReady }]),
    ...(!view.canSend
      ? []
      : thread.handledBy === 'assistant'
        ? [
            {
              id: 'take',
              label: t('withoutAssistant'),
              onSelect: () => {
                take.run({ ...input, reason: PERSON_HANDOFF }, () => {
                  toast.success(t('takenOver'));
                  onChanged();
                });
              },
            },
          ]
        : view.assistantOn
          ? [
              {
                id: 'give',
                label: t('withAssistant'),
                onSelect: () => {
                  give.run(input, () => {
                    toast.success(t('givenBack'));
                    onChanged();
                  });
                },
              },
            ]
          : []),
  ];
  return (
    <div className="flex max-w-xs shrink-0 flex-col items-end gap-2">
      {items.length === 0 ? null : <PageMore label={t('more', { name })} items={items} />}
      <PartFailure failure={take.failure ?? give.failure} />
    </div>
  );
}

/** The company's customers who hold an unmatched chat's number, to open the right one. */
function Holders({ view, entityId }: { view: ThreadViewDto; entityId: number }) {
  const t = useTranslations('messaging.thread');
  if (view.holders.length === 0) {
    return <p className="text-text-muted">{t('noHolders')}</p>;
  }
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <p className="text-text-muted">{t('holders')}</p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1">
        {view.holders.map((h) => (
          <li key={h.accountId}>
            <Link
              href={customerHref(h.accountId, entityId)}
              className="text-accent-text hover:underline"
            >
              {h.name}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One message: what it says or carries, who sent it and when, and how far an outbound one got. */
function MessageItem({
  message,
  entityId,
  offersHeld,
  erased,
  day,
}: {
  message: WhatsAppMessageDto;
  entityId: number;
  /** The company's offers wait: WhatsApp rates its number Low. */
  offersHeld: boolean;
  /** The chat lost its number when the customer's records went, and its words with them. */
  erased: boolean;
  /** It is the first of its day, which stands above it. */
  day: string | undefined;
}) {
  const t = useTranslations('messaging.thread');
  const inbound = message.direction === 'inbound';
  const status =
    message.status !== null && isOneOf(WHATSAPP_MESSAGE_STATUSES, message.status)
      ? t(`status.${message.status}`)
      : undefined;
  const refused =
    message.refusal !== null && isOneOf(MESSAGING_REFUSALS, message.refusal)
      ? t(`refusal.${message.refusal}`)
      : undefined;
  const wrong = message.status === 'failed' || message.status === 'refused';
  return (
    <li className="flex min-w-0 flex-col gap-2">
      {day === undefined ? null : <DayMark at={message.createdAt} />}
      <div
        className={
          inbound
            ? 'bg-surface-3 flex max-w-5/6 min-w-0 flex-col gap-1 self-start rounded-xl px-3.5 py-2.5'
            : 'bg-accent-soft flex max-w-5/6 min-w-0 flex-col gap-1 self-end rounded-xl px-3.5 py-2.5'
        }
      >
        {message.templateName === null ? null : (
          <p className="font-medium break-words">
            {t('template', { name: message.templateLabel ?? t('templateUnnamed') })}
          </p>
        )}
        {message.templateParams === null || message.templateParams.length === 0 ? null : (
          <p className="break-words">
            {t('templateValues', { values: message.templateParams.join(', ') })}
          </p>
        )}
        {message.body !== null ? (
          <p className="break-words whitespace-pre-wrap">{message.body}</p>
        ) : erased && (message.kind === 'text' || message.kind === 'button') ? (
          <p className="text-text-muted">{t('wordsErased')}</p>
        ) : null}
        {message.kind === 'media' ? (
          message.mediaSummary?.verdict === 'not_kept' ? (
            <p>{t('videoNotKept')}</p>
          ) : message.mediaSummary !== null ? (
            <RemovedFile summary={message.mediaSummary} />
          ) : message.fileId === null ? (
            <p className="text-text-muted">{t('mediaNotKept')}</p>
          ) : erased ? (
            <p className="text-text-muted">{t('fileErased')}</p>
          ) : (
            <CustomerFile entityId={entityId} message={message} />
          )
        ) : null}
        <p className={`text-caption ${wrong ? 'text-danger' : 'text-text-muted'}`}>
          {inbound ? (
            <span className="sr-only">{t('fromCustomer')}, </span>
          ) : (
            `${message.sentByName ?? t('fromSystem')}, `
          )}
          <time dateTime={message.createdAt}>{formatTime(new Date(message.createdAt))}</time>
          {status === undefined ? null : `, ${status}`}
          {refused === undefined ? null : `. ${refused}`}
        </p>
        {message.isOffer && message.status === 'queued' && (offersHeld || message.isHeld) ? (
          <p>
            {t(
              message.sentByName === null
                ? 'updateHeld'
                : offersHeld
                  ? 'offerHeld'
                  : 'offerWaiting',
            )}
          </p>
        ) : null}
      </div>
    </li>
  );
}

/**
 * W2: a file the media retention job removed (docs/03-roadmap-appendix/phase2.md §11): what it
 * was, from the summary its message keeps, and that it was removed, never a link to open.
 */
function RemovedFile({ summary }: { summary: NonNullable<WhatsAppMessageDto['mediaSummary']> }) {
  const t = useTranslations('messaging.thread.removed');
  const { contentType, size, verdict, keptYears } = summary;
  // A summary is read field by field: what it could not read is left out of the line.
  const described =
    contentType !== undefined &&
    size !== undefined &&
    verdict !== undefined &&
    verdict !== 'not_kept'
      ? t('summary', {
          type: contentType.startsWith('image/')
            ? t('photo')
            : contentType.startsWith('audio/')
              ? t('sound')
              : contentType.startsWith('video/')
                ? t('video')
                : contentType === 'application/pdf'
                  ? t('pdf')
                  : t('other'),
          size: (() => {
            const parts = sizeParts(size);
            return t(parts.unit, { value: parts.value });
          })(),
          verdict: t(`verdict.${verdict}`),
        })
      : null;
  return (
    <div className="flex flex-col gap-0.5">
      {described === null ? null : <p>{described}</p>}
      <p className="text-text-muted">
        {keptYears === undefined ? t('noticePlain') : t('notice', { years: keptYears })}
      </p>
    </div>
  );
}
