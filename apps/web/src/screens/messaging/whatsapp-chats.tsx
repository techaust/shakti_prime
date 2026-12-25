'use client';

import type { WaitingThreadDto } from '@shakti/contracts';
import { EmptyState, Skeleton } from '@shakti/ui';
import { FilterToggle } from '@shakti/ui/filter-toggle';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { listAccountThreads } from '../../actions/messaging';
import { PartFailure } from '../../components/calling/signal';
import { useQuery } from '../../components/screens/use-command';
import { formatPhone } from '../format';
import { WhatsAppThread } from './whatsapp-thread';

/**
 * A customer's WhatsApp chats in one company (docs/03-roadmap-appendix/phase2.md §6.1), on Account
 * 360 and beside the lead in the Converting workspace: the chat of their newest message, and a
 * choice of the others when they wrote from more than one number.
 */
export function WhatsAppChats({ entityId, accountId }: { entityId: number; accountId: string }) {
  const t = useTranslations('messaging.thread');
  const [threads, setThreads] = useState<WaitingThreadDto[] | undefined>();
  const [chosen, setChosen] = useState<string | undefined>();
  const read = useQuery<WaitingThreadDto[]>();
  // `load` is stable; `read` is a new object each render, so it is not a dependency (it would read
  // the chats again after every render, in a loop that keeps the page from being left).
  const { load } = read;

  const again = useCallback(() => {
    load(() => listAccountThreads({ entityId, accountId }), setThreads);
  }, [load, entityId, accountId]);
  useEffect(again, [again]);

  const current = chosen ?? threads?.[0]?.id;
  return (
    <section aria-labelledby="whatsapp-chats" className="flex min-w-0 flex-col gap-3">
      <h2 id="whatsapp-chats" className="text-h3">
        {t('sectionTitle')}
      </h2>
      <PartFailure failure={read.failure} onRetry={again} />
      {threads === undefined ? (
        read.failure === undefined ? (
          <Skeleton className="h-24" />
        ) : null
      ) : threads.length === 0 || current === undefined ? (
        <EmptyState message={t('none')} />
      ) : (
        <>
          {threads.length > 1 ? (
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('messagesLabel')}>
              {threads.map((thread) => (
                <FilterToggle
                  key={thread.id}
                  on={thread.id === current}
                  onChange={() => {
                    setChosen(thread.id);
                  }}
                >
                  {thread.number === null ? t('numberRemoved') : formatPhone(thread.number)}
                </FilterToggle>
              ))}
            </div>
          ) : null}
          <WhatsAppThread key={current} entityId={entityId} threadId={current} level={3} />
        </>
      )}
    </section>
  );
}
