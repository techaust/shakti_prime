'use client';

import type { CustomerChatFactsDto, WaitingThreadDto } from '@shakti/contracts';
import { EmptyState, Skeleton } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { customerChatFacts, listAccountThreads } from '../../actions/messaging';
import { FailureMessage } from '../../components/screens/failure';
import { useQuery } from '../../components/screens/use-command';
import { formatDateTime, formatPhone } from '../format';
import { WhatsAppThread } from './whatsapp-thread';

/**
 * A customer's WhatsApp chats in one company (docs/03-roadmap-appendix/phase2.md §6.1), on Account
 * 360 and beside the lead in the Converting workspace: the chat of their newest message, and a
 * choice of the others when they wrote from more than one number. Whoever may open the customer and
 * not their chats is told so, with the times and nothing of the words.
 */
export function WhatsAppChats({ entityId, accountId }: { entityId: number; accountId: string }) {
  const t = useTranslations('messaging.thread');
  const [threads, setThreads] = useState<WaitingThreadDto[] | undefined>();
  const [chosen, setChosen] = useState<string | undefined>();
  /** What is told of chats this person may not read: undefined until asked, null when there is none. */
  const [facts, setFacts] = useState<CustomerChatFactsDto | null | undefined>();
  const read = useQuery<WaitingThreadDto[]>();
  const told = useQuery<CustomerChatFactsDto | null>();
  // `load` is stable; `read` is a new object each render, so it is not a dependency (it would read
  // the chats again after every render, in a loop that keeps the page from being left).
  const { load } = read;
  const { load: ask } = told;

  useEffect(() => {
    load(
      () => listAccountThreads({ entityId, accountId }),
      (list) => {
        setThreads(list);
        if (list.length === 0) ask(() => customerChatFacts({ entityId, accountId }), setFacts);
      },
    );
  }, [load, ask, entityId, accountId]);

  const current = chosen ?? threads?.[0]?.id;
  return (
    <section
      aria-labelledby="whatsapp-chats"
      className="border-border bg-surface flex min-w-0 flex-col gap-3 rounded-lg border p-4"
    >
      <h2 id="whatsapp-chats" className="text-h3">
        {t('sectionTitle')}
      </h2>
      <FailureMessage failure={read.failure ?? told.failure} />
      {threads === undefined || (threads.length === 0 && facts === undefined) ? (
        read.failure === undefined && told.failure === undefined ? (
          <Skeleton className="h-24" />
        ) : null
      ) : threads.length === 0 || current === undefined ? (
        facts ? (
          <ChatFacts facts={facts} />
        ) : (
          <EmptyState message={t('none')} />
        )
      ) : (
        <>
          {threads.length > 1 ? (
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('messagesLabel')}>
              {threads.map((thread) => (
                <button
                  key={thread.id}
                  type="button"
                  aria-pressed={thread.id === current}
                  className="border-border h-control rounded-md border px-3 text-sm aria-pressed:border-accent"
                  onClick={() => {
                    setChosen(thread.id);
                  }}
                >
                  {thread.number === null ? t('numberRemoved') : formatPhone(thread.number)}
                </button>
              ))}
            </div>
          ) : null}
          <WhatsAppThread key={current} entityId={entityId} threadId={current} />
        </>
      )}
    </section>
  );
}

/** That there is a chat this person may not read, and when each side last wrote in it. */
function ChatFacts({ facts }: { facts: CustomerChatFactsDto }) {
  const t = useTranslations('messaging.thread');
  const { customerWroteAt, weWrote } = facts;
  return (
    <div className="flex flex-col gap-1 text-sm">
      <p>{t('notRead')}</p>
      <p className="text-text-muted">
        {customerWroteAt === null
          ? t('neverWrote')
          : t.rich('customerWrote', {
              when: formatDateTime(customerWroteAt),
              time: (chunks) => <time dateTime={customerWroteAt}>{chunks}</time>,
            })}
      </p>
      {weWrote === null ? null : (
        <p className="text-text-muted">
          {t.rich('weWrote', {
            when: formatDateTime(weWrote.at),
            status: t(`status.${weWrote.status}`),
            time: (chunks) => <time dateTime={weWrote.at}>{chunks}</time>,
          })}
        </p>
      )}
    </div>
  );
}
