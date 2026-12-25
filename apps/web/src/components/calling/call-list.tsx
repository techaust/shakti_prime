'use client';

import type { CallQueueItemDto, CallQueueView } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { queueGroups, type ViewedCompanies } from '../../screens/calling';
import { ShortTime } from './near-time';
import { QueueGroup, QueueRow } from './queue-rows';

/** Why the customer cannot be called, said before the lead is opened, in the leads list's words. */
const blockOf = (item: CallQueueItemDto) =>
  item.phoneLast4 === null
    ? 'no_number'
    : item.consentWithdrawn
      ? 'consent_withdrawn'
      : item.onDnd
        ? 'on_dnd'
        : undefined;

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
  const block = blockOf(item);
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
        block === undefined ? undefined : t(`cannotCall.${block}`),
        item.village,
        item.attempts > 0 ? t('tries', { count: item.attempts }) : t(`wants.${item.segment}`),
      ]
        .filter((part) => part !== undefined && part !== null)
        .join(', ')}
    />
  );
}

/** The leads of the queue, put together by why they are in it, and the button for more of them. */
export function CallList({
  items,
  view,
  saidElsewhere,
  openId,
  companies,
  onOpen,
  more,
}: {
  items: readonly CallQueueItemDto[];
  view: CallQueueView;
  /** The page says by itself that nobody is left to call. */
  saidElsewhere: boolean;
  openId: string | undefined;
  /** Named on each row while several are viewed. */
  companies: ViewedCompanies;
  onOpen: (item: CallQueueItemDto) => void;
  more: { load: () => void; pending: boolean } | undefined;
}) {
  const t = useTranslations('calling');
  return (
    <>
      {items.length > 0 ? (
        queueGroups(items).map((group) => (
          <QueueGroup key={group.key} title={t(`group.${group.key}`)}>
            {group.items.map((item) => (
              <CallRow
                key={item.opportunityId}
                item={item}
                company={companies?.[item.entityId]}
                chosen={item.opportunityId === openId}
                onOpen={() => {
                  onOpen(item);
                }}
              />
            ))}
          </QueueGroup>
        ))
      ) : saidElsewhere ? null : (
        <p className="text-text-muted py-2">
          {t(view === 'now' ? 'queue.empty' : 'queue.noneLater')}
        </p>
      )}
      {more === undefined ? null : (
        <Button
          variant="secondary"
          className="self-start"
          pending={more.pending}
          onClick={more.load}
        >
          {t('queue.more')}
        </Button>
      )}
    </>
  );
}
