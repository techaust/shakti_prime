import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { formatCount } from '../../screens/format-count';
import { orderViewHref, type OrderPageView } from '../../screens/order-record';

/** The views of one order, each at its own address, with a count where the page knows it. */
export function OrderTabs({
  entityId,
  orderId,
  views,
  open,
  counts,
}: {
  entityId: number;
  orderId: string;
  views: readonly OrderPageView[];
  open: OrderPageView;
  counts: Partial<Record<OrderPageView, number>>;
}) {
  const t = useTranslations('orders.page');
  return (
    <PageTabs label={t('viewsLabel')}>
      {views.map((view) => {
        const count = counts[view];
        return (
          <PageTab
            key={view}
            current={view === open}
            count={count === undefined ? undefined : formatCount(count)}
            asChild
          >
            <Link href={orderViewHref(entityId, orderId, view)} scroll={false}>
              {t(`views.${view}`)}
            </Link>
          </PageTab>
        );
      })}
    </PageTabs>
  );
}
