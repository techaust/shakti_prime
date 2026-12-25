'use client';

import type { ActivityDto, ListTimelineInput, TimelinePageDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { listTimeline } from '../../actions/crm';
import { PartFailure } from '../calling/signal';
import { ListFoot } from '../screens/list-foot';
import { partOfPage } from '../screens/part-of-page';
import { usePages } from '../screens/use-pages';
import { TimelineRow } from './timeline-row';

// The customer's WhatsApp chats (docs/03-roadmap-appendix/phase2.md §6.1), read when shown.
const WhatsAppChats = partOfPage(() =>
  import('../../screens/messaging/whatsapp-chats').then((m) => m.WhatsAppChats),
);

/**
 * The history of a customer in one company, newest first, by the kind and the words the address
 * holds (docs/runs/phase7/vs-customers.md, point 13), and under it their chats, drawn for everybody:
 * the part itself says what this reader sees of them.
 */
export function HistoryView({
  initial,
  input,
}: {
  initial: TimelinePageDto;
  /** What the first page was read with. */
  input: Omit<ListTimelineInput, 'accountId' | 'cursor'> & { accountId: string };
}) {
  const t = useTranslations('customerPage.history');
  const pages = usePages(initial, (cursor) => listTimeline({ ...input, cursor }));
  const items = pages.items as readonly ActivityDto[];
  return (
    <div className="flex min-w-0 flex-col gap-8">
      <div className="flex min-w-0 flex-col gap-4">
        {items.length === 0 ? (
          <p className="text-text-muted">
            {t(input.kind === undefined && input.q === undefined ? 'empty' : 'filtered')}
          </p>
        ) : (
          <ol aria-label={t('caption')} className="flex flex-col gap-3">
            {items.map((item) => (
              <TimelineRow key={item.id} item={item} />
            ))}
          </ol>
        )}
        <PartFailure
          failure={pages.failure}
          {...(pages.more === undefined ? {} : { onRetry: pages.more })}
        />
        {pages.more === undefined ? null : (
          <ListFoot
            shown=""
            moreLabel={t('showMore')}
            onMore={pages.more}
            pending={pages.pending}
          />
        )}
      </div>
      <WhatsAppChats entityId={input.entityId} accountId={input.accountId} />
    </div>
  );
}
