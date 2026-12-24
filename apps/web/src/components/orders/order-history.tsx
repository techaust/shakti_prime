import type { OrderHistoryDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { Happened } from '../sales-lists/happened';

type Event = OrderHistoryDto['events'][number];

/**
 * What happened to an order, the newest first: what its own rows keep, with the person where they
 * keep one. The activity log is another thing.
 */
export function OrderHistory({ history }: { history: OrderHistoryDto }) {
  const t = useTranslations('orders.history');
  const text = ({ what, byName, no, reason }: Event) => {
    const number = no === null ? '' : String(no);
    const happened =
      byName === null
        ? t(`what.${what}`, { number })
        : t('by', { what: t(`what.${what}`, { number }), name: byName });
    return reason === null ? happened : t('because', { what: happened, reason });
  };
  return (
    <Happened
      title={t('title')}
      events={history.events.toReversed().map((event) => ({
        key: `${event.what} ${event.at} ${String(event.no ?? '')}`,
        at: event.at,
        text: text(event),
      }))}
    />
  );
}
