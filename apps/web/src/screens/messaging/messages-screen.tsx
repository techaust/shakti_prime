'use client';

import type { ThreadViewDto, WaitingThreadPageDto } from '@shakti/contracts';
import { Button, EmptyState, StatusBadge } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { listWaitingThreads, recheckWaitingThreads } from '../../actions/messaging';
import { FailureMessage } from '../../components/screens/failure';
import { settle } from '../../components/screens/settle';
import { useQuery } from '../../components/screens/use-command';
import { formatDateTime, formatPhone } from '../format';
import {
  readAgain,
  refreshed,
  WAITING_POLL_MS,
  withNextPage,
  without,
  type WaitingList,
} from './waiting';
import { WhatsAppThread } from './whatsapp-thread';

/** Whether a key press is typing into a box, which the list's keys leave alone. */
function typing(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

/**
 * `/messages` (docs/03-roadmap-appendix/phase2.md §6.1): the WhatsApp chats waiting for a reply that
 * the person may answer, newest customer message first, kept up to date while the page is in view,
 * and the chosen one beside them. A chat answered here leaves the list at once and stays open. J and
 * K move between chats, R goes to the reply box.
 */
export function MessagesScreen({
  initial,
  initialThread,
  companies,
}: {
  initial: WaitingThreadPageDto;
  initialThread?: { entityId: number; threadId: string; view: ThreadViewDto | undefined };
  companies: Record<number, string>;
}) {
  const t = useTranslations('messaging');
  const threadT = useTranslations('messaging.thread');
  const [list, setList] = useState<WaitingList>({
    items: initial.items,
    cursor: initial.nextCursor,
  });
  const { items, cursor } = list;
  const [chosen, setChosen] = useState<{ entityId: number; threadId: string } | undefined>(
    initialThread ??
      (initial.items[0] === undefined
        ? undefined
        : { entityId: initial.items[0].entityId, threadId: initial.items[0].id }),
  );
  const more = useQuery<WaitingThreadPageDto>();
  const reply = useRef<HTMLTextAreaElement>(null);
  const rows = useRef<(HTMLButtonElement | null)[]>([]);

  // The chats answered here. One answered while a read of the list was on its way is still in what
  // that read answers, so it is taken out again.
  const answered = useRef<string[]>([]);

  // The list is read again while the page is in view and when it comes back into view, so an
  // answered chat goes and a new one comes without a reload. A missed read waits for the next one.
  const refresh = useEffectEvent(async () => {
    if (document.visibilityState !== 'visible' || more.pending) return;
    const before = answered.current.length;
    const page = await readAgain(list, async (input) => {
      const result = await settle(() => recheckWaitingThreads(input));
      return result.ok ? result.data : undefined;
    });
    if (page === undefined) return;
    const since = answered.current.slice(before);
    setList((shown) => since.reduce(without, refreshed(shown, page)));
  });
  useEffect(() => {
    const again = () => void refresh();
    const timer = window.setInterval(again, WAITING_POLL_MS);
    document.addEventListener('visibilitychange', again);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', again);
    };
  }, []);
  // The chat the person leaves for another may just have been answered.
  const read = useRef(chosen?.threadId);
  useEffect(() => {
    if (read.current === chosen?.threadId) return;
    read.current = chosen?.threadId;
    void refresh();
  }, [chosen?.threadId]);

  // Where the open chat stands in the list, or stood when it was answered: J and K go on from there.
  const at = items.findIndex((i) => i.id === chosen?.threadId);
  const place = useRef(0);
  useEffect(() => {
    if (at !== -1) place.current = at;
  }, [at]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      const key = e.key.toLowerCase();
      if (key === 'j' || key === 'k') {
        const below = at === -1 ? place.current : at + 1;
        const above = (at === -1 ? place.current : at) - 1;
        const next = items[key === 'j' ? Math.min(below, items.length - 1) : Math.max(above, 0)];
        if (next === undefined) return;
        e.preventDefault();
        setChosen({ entityId: next.entityId, threadId: next.id });
        rows.current[items.indexOf(next)]?.focus();
      } else if (key === 'r' && reply.current !== null) {
        e.preventDefault();
        reply.current.focus();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [items, at]);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-text-muted text-sm">{t('keysHelp')}</p>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
        <section
          aria-labelledby="messages-waiting"
          className="border-border bg-surface flex min-w-0 flex-col gap-2 rounded-lg border p-4"
        >
          <h2 id="messages-waiting" className="text-h3">
            {t('listLabel')}
          </h2>
          {items.length === 0 ? (
            <EmptyState message={t('empty')} />
          ) : (
            <ul className="flex flex-col gap-1">
              {items.map((item, index) => (
                <li key={item.id}>
                  <button
                    ref={(element) => {
                      rows.current[index] = element;
                    }}
                    type="button"
                    aria-current={item.id === chosen?.threadId ? 'true' : undefined}
                    className="hover:bg-surface-2 aria-[current=true]:bg-accent-soft flex w-full flex-col items-start gap-1 rounded-md p-2 text-left"
                    onClick={() => {
                      setChosen({ entityId: item.entityId, threadId: item.id });
                    }}
                  >
                    <span className="font-medium">
                      {item.customerName ??
                        (item.number === null
                          ? threadT('numberRemoved')
                          : formatPhone(item.number))}
                    </span>
                    <span className="text-text-muted text-xs">
                      {companies[item.entityId] ?? ''}
                      {item.lastInboundAt === null ? null : (
                        <>
                          {' · '}
                          {t.rich('lastMessage', {
                            when: formatDateTime(item.lastInboundAt),
                            time: (chunks) => (
                              <time dateTime={item.lastInboundAt ?? ''}>{chunks}</time>
                            ),
                          })}
                        </>
                      )}
                    </span>
                    {item.customerName === null ? (
                      <span className="text-text-muted text-xs">{t('unknownCustomer')}</span>
                    ) : null}
                    {item.handledBy === 'people' ? (
                      <StatusBadge tone="accent">{threadT('people')}</StatusBadge>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <FailureMessage failure={more.failure} />
          {cursor === null ? null : (
            <Button
              variant="secondary"
              className="self-start"
              disabled={more.pending}
              onClick={() => {
                more.load(
                  () => listWaitingThreads({ cursor }),
                  (page) => {
                    setList((shown) => withNextPage(shown, page));
                  },
                );
              }}
            >
              {t('loadMore')}
            </Button>
          )}
        </section>
        <section
          aria-label={threadT('sectionTitle')}
          className="border-border bg-surface flex min-w-0 flex-col gap-3 rounded-lg border p-4"
        >
          {chosen === undefined ? (
            <EmptyState message={t('noChat')} />
          ) : (
            <WhatsAppThread
              key={chosen.threadId}
              ref={reply}
              entityId={chosen.entityId}
              threadId={chosen.threadId}
              initial={initialThread?.threadId === chosen.threadId ? initialThread.view : undefined}
              onAnswered={() => {
                answered.current.push(chosen.threadId);
                setList((shown) => without(shown, chosen.threadId));
              }}
            />
          )}
        </section>
      </div>
    </div>
  );
}
