'use client';

import type { ChatDto, ChatPageDto, ChatView, ThreadViewDto } from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import { BesideRow, BesideRows } from '@shakti/ui/beside-row';
import { BackIcon, MessagesIcon } from '@shakti/ui/icons';
import { ListBeside } from '@shakti/ui/list-beside';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { listChats, recheckChats } from '../../actions/messaging';
import { useLoadedAhead } from '../../components/calling/loaded-ahead';
import { ShortTime } from '../../components/calling/near-time';
import { PartFailure, SignalPlace } from '../../components/calling/signal';
import { whenHere } from '../../components/calling/when-here';
import { askFirst } from '../../components/leads/ask-first';
import { settle } from '../../components/screens/settle';
import { useQuery } from '../../components/screens/use-command';
import { formatPhone } from '../format';
import { isPageKey } from '../page-key';
import { ChatSkeleton } from './chat-skeleton';
import { chatHref } from './links';
import {
  readAgain,
  refreshed,
  WAITING_POLL_MS,
  withNextPage,
  without,
  type ChatList,
} from './waiting';

const loadChat = whenHere(() => import('./whatsapp-thread').then((m) => m.WhatsAppThread));
/** A phone shows the list alone, so a chat's code comes beside the page's own. */
const WhatsAppThread = dynamic(
  whenHere(() => import('./whatsapp-thread').then((m) => m.WhatsAppThread)),
  { loading: () => <ChatSkeleton /> },
);
/** A chat opened next must open with the signal gone. */
const OPENS_LATER = [loadChat];

/** As wide as the list and a chat need beside the menu, by the size of the letters. */
const ROOM_FOR_BOTH = '(min-width: 64rem)';
const watchRoom = (told: () => void) => {
  const query = window.matchMedia(ROOM_FOR_BOTH);
  query.addEventListener('change', told);
  return () => {
    query.removeEventListener('change', told);
  };
};

const MINUTE_MS = 60_000;
const watchMinute = (told: () => void) => {
  const timer = window.setInterval(told, MINUTE_MS / 2);
  return () => {
    window.clearInterval(timer);
  };
};

/** This browser's clock to the minute; nothing on the server, whose words would be another's. */
function useMinute(): number | undefined {
  return useSyncExternalStore(
    watchMinute,
    () => Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS,
    () => undefined,
  );
}

/** How long the customer has waited: "40 min", "3 h", "2 days". */
function Waited({ since, now }: { since: string; now: number | undefined }) {
  const t = useTranslations('messaging.waited');
  if (now === undefined) return <ShortTime value={since} />;
  const minutes = Math.max(Math.floor((now - Date.parse(since)) / MINUTE_MS), 1);
  const hours = Math.floor(minutes / 60);
  return (
    <time dateTime={since} className="whitespace-nowrap">
      {minutes < 60
        ? t('minutes', { count: minutes })
        : hours < 24
          ? t('hours', { count: hours })
          : t('days', { count: Math.floor(hours / 24) })}
    </time>
  );
}

/** The customer's last words, or what they sent instead of words. */
function LastWords({ chat }: { chat: ChatDto }) {
  const t = useTranslations('messaging');
  const files = useTranslations('messaging.thread.fileKind');
  const words = chat.lastWords;
  if (words === null) return t('notWritten');
  if (words.text !== null && words.text !== '') return t('said', { words: words.text });
  if (words.fileKind !== null) return files(words.fileKind);
  // The customer's records were erased, and the number and the words with them.
  return chat.number === null && !words.hasFile ? t('thread.wordsErased') : t('sentFile');
}

/** After this the customer can only be sent a ready message. */
const WINDOW_MS = 24 * 60 * MINUTE_MS;

function ChatRow({
  chat,
  company,
  view,
  now,
  chosen,
  rowRef,
  onOpen,
}: {
  chat: ChatDto;
  company: string | undefined;
  view: ChatView;
  now: number | undefined;
  chosen: boolean;
  rowRef: (row: HTMLButtonElement | null) => void;
  onOpen: () => void;
}) {
  const t = useTranslations('messaging');
  const threadT = useTranslations('messaging.thread');
  const { lastInboundAt: wrote } = chat;
  const late =
    view === 'waiting' &&
    now !== undefined &&
    wrote !== null &&
    now - Date.parse(wrote) >= WINDOW_MS;
  const muted = chosen ? 'text-text' : 'text-text-muted';
  return (
    <BesideRow id={chat.id} chosen={chosen}>
      <button type="button" ref={rowRef} onClick={onOpen}>
        <span className="flex min-w-0 items-baseline justify-between gap-2">
          <span className="min-w-0 font-medium break-words">
            {chat.customerName ??
              (chat.number === null ? threadT('numberRemoved') : formatPhone(chat.number))}
          </span>
          {wrote === null ? null : (
            <span
              className={`text-body-dense shrink-0 tabular-nums ${late ? 'text-danger font-medium' : muted}`}
            >
              {view === 'waiting' ? (
                <Waited since={wrote} now={now} />
              ) : (
                <ShortTime value={wrote} />
              )}
            </span>
          )}
        </span>
        <span className={`text-body-dense line-clamp-2 min-w-0 break-words ${muted}`}>
          <LastWords chat={chat} />
        </span>
        {company === undefined && chat.customerName !== null ? null : (
          <span className={`text-caption ${muted}`}>
            {[chat.customerName === null ? t('unknownCustomer') : undefined, company]
              .filter((part) => part !== undefined)
              .join(', ')}
          </span>
        )}
      </button>
    </BesideRow>
  );
}

/**
 * Messages (docs/runs/phase7/vs-leads.md, point 5): the WhatsApp chats of one view that the person
 * may answer, read again every 15 seconds while the page is in sight, and the chosen one beside
 * them. Which chat is open stands in the address, so on a phone, where it is a screen of its own,
 * the browser's way back leads to the list. J and K move between chats, R goes to the reply.
 */
export function MessagesScreen({
  view,
  initial,
  initialThread,
  companies,
}: {
  view: ChatView;
  initial: ChatPageDto;
  initialThread?: { entityId: number; threadId: string; view: ThreadViewDto | undefined };
  /** The names of the reader's companies; a row names its own only for a reader of several. */
  companies: Record<number, string>;
}) {
  const t = useTranslations('messaging');
  const [list, setList] = useState<ChatList>({ items: initial.items, cursor: initial.nextCursor });
  const { items, cursor } = list;
  const more = useQuery<ChatPageDto>();
  const reply = useRef<HTMLTextAreaElement>(null);
  useLoadedAhead(OPENS_LATER);
  const rows = useRef(new Map<string, HTMLButtonElement>());
  const now = useMinute();
  const wide = useSyncExternalStore(
    watchRoom,
    () => window.matchMedia(ROOM_FOR_BOTH).matches,
    () => false,
  );

  // The chat of the address. With room for both, the first of the list stands open without one.
  const params = useSearchParams();
  const threadId = params.get('thread');
  const entityId = Number(params.get('company'));
  const asked = threadId !== null && entityId > 0 ? { threadId, entityId } : undefined;
  const [stays] = items;
  // The first chat stays open once it is answered and leaves the list.
  const [opened, setOpened] = useState(
    stays === undefined ? undefined : { threadId: stays.id, entityId: stays.entityId },
  );
  if (opened === undefined && stays !== undefined) {
    setOpened({ threadId: stays.id, entityId: stays.entityId });
  }
  const beside = asked ?? (wide ? opened : undefined);
  const chosenId = beside?.threadId;

  const choose = useCallback(
    (chat: { id: string; entityId: number }, then?: () => void) => {
      if (chat.id === chosenId) {
        then?.();
        return;
      }
      const href = chatHref(view, { entityId: chat.entityId, threadId: chat.id });
      // Beside its list a chat is no step of its own, so the way back leaves the page.
      askFirst(() => {
        if (wide) window.history.replaceState(null, '', href);
        else window.history.pushState(null, '', href);
        then?.();
      });
    },
    [view, wide, chosenId],
  );

  // The chats answered here while the list holds those that wait. One answered while a read of the
  // list was on its way is still in what that read answers, so it is taken out again.
  const answered = useRef<string[]>([]);

  // The list is read again while the page is in view and when it comes back into view, so an
  // answered chat goes and a new one comes without a reload. A missed read waits for the next one.
  const refresh = useEffectEvent(async () => {
    if (document.visibilityState !== 'visible' || more.pending) return;
    const before = answered.current.length;
    const page = await readAgain(list, async (input) => {
      const result = await settle(() => recheckChats({ view, ...input }));
      return result.ok ? result.data : undefined;
    });
    if (page === undefined) return;
    const since = answered.current.slice(before);
    setList((shown) => since.reduce(without, refreshed(view, shown, page)));
  });
  useEffect(() => {
    const again = () => void refresh();
    const timer = window.setInterval(again, WAITING_POLL_MS);
    document.addEventListener('visibilitychange', again);
    window.addEventListener('online', again);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', again);
      window.removeEventListener('online', again);
    };
  }, []);
  // The chat the person leaves for another may just have been answered.
  const read = useRef(chosenId);
  useEffect(() => {
    if (read.current === chosenId) return;
    read.current = chosenId;
    void refresh();
  }, [chosenId]);

  // Where the open chat stands in the list, or stood when it was answered: J and K go on from there.
  const at = items.findIndex((i) => i.id === chosenId);
  const place = useRef(0);
  useEffect(() => {
    if (at !== -1) place.current = at;
  }, [at]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!isPageKey(e)) return;
      const key = e.key.toLowerCase();
      if (key === 'j' || key === 'k') {
        const below = at === -1 ? place.current : at + 1;
        const above = (at === -1 ? place.current : at) - 1;
        const next = items[key === 'j' ? Math.min(below, items.length - 1) : Math.max(above, 0)];
        if (next === undefined) return;
        e.preventDefault();
        choose(next, () => rows.current.get(next.id)?.focus());
      } else if (key === 'r' && reply.current !== null) {
        e.preventDefault();
        reply.current.focus();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [items, at, choose]);

  const several = Object.keys(companies).length > 1;
  const open = asked ?? opened;
  const chat = open && (
    <WhatsAppThread
      key={open.threadId}
      ref={reply}
      entityId={open.entityId}
      threadId={open.threadId}
      initial={initialThread?.threadId === open.threadId ? initialThread.view : undefined}
      {...(several ? { company: companies[open.entityId] } : {})}
      startsAtEnd
      onAnswered={() => {
        // Only those that wait leave with an answer; elsewhere the chat stays in its list.
        if (view !== 'waiting') return;
        answered.current.push(open.threadId);
        setList((shown) => without(shown, open.threadId));
      }}
    />
  );
  const name = items.find((item) => item.id === asked?.threadId)?.customerName;

  const empty = (
    <EmptyState
      icon={<MessagesIcon />}
      title={t(`none.${view}.title`)}
      message={t(`none.${view}.message`)}
    />
  );
  // Nothing to choose from: one sentence, not one for the list and one for the chat.
  if (items.length === 0 && asked === undefined && opened === undefined) {
    return <SignalPlace>{empty}</SignalPlace>;
  }

  return (
    <SignalPlace>
      <ListBeside
        listLabel={t(`list.${view}`)}
        list={
          items.length === 0 ? (
            empty
          ) : (
            <div className="flex min-w-0 flex-col gap-3">
              <BesideRows label={t(`list.${view}`)}>
                {items.map((item) => (
                  <ChatRow
                    key={item.id}
                    chat={item}
                    company={several ? companies[item.entityId] : undefined}
                    view={view}
                    now={now}
                    chosen={item.id === chosenId}
                    rowRef={(row) => {
                      if (row === null) rows.current.delete(item.id);
                      else rows.current.set(item.id, row);
                    }}
                    onOpen={() => {
                      choose(item);
                    }}
                  />
                ))}
              </BesideRows>
              <PartFailure failure={more.failure} />
              {cursor === null ? null : (
                <Button
                  variant="secondary"
                  className="self-start"
                  pending={more.pending}
                  onClick={() => {
                    more.load(
                      () => listChats({ view, cursor }),
                      (page) => {
                        setList((shown) => withNextPage(shown, page));
                      },
                    );
                  }}
                >
                  {t('loadMore')}
                </Button>
              )}
              <p className="text-text-muted text-caption max-lg:hidden">{t('keysHelp')}</p>
            </div>
          )
        }
        chosen={
          asked === undefined
            ? null
            : {
                id: asked.threadId,
                label: name == null ? t('thread.sectionTitle') : t('chatOf', { name }),
                body: (
                  <>
                    {/* The page's own title is not drawn then (`messages/page.tsx`). */}
                    <h1 data-chat-open className="sr-only md:hidden">
                      {t('title')}
                    </h1>
                    {chat}
                  </>
                ),
              }
        }
        back={
          <button
            type="button"
            onClick={() => {
              askFirst(() => {
                window.history.pushState(null, '', chatHref(view));
              });
            }}
          >
            <BackIcon aria-hidden className="size-4" />
            {t('title')}
          </button>
        }
        nothing={
          wide && opened !== undefined ? (
            chat
          ) : (
            <EmptyState title={t('noChatTitle')} message={t('noChat')} />
          )
        }
      />
    </SignalPlace>
  );
}
