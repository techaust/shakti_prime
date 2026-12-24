import type { OrderWithoutPricesDto } from '@shakti/contracts';
import { Button, StatusBadge } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { DispatchIcon } from '@shakti/ui/icons';
import { NoticeBand } from '@shakti/ui/notice-band';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatDate } from '../../screens/format';
import { orderViewHref, stillSending } from '../../screens/order-record';
import { ORDER_STATE_TONE } from '../../screens/orders';
import { Page } from '../shell/page';

/**
 * The order page for whoever sends the goods and may not read the order in full: whose it is, what
 * it waits for, then its views: what to pack, its dispatches and its history. The order arrives
 * without a price, its quote or its lead, so none can be on the page or in its source.
 */
export function OrderWithoutPricesScreen({
  order,
  company,
  onDispatchView = false,
  tabs,
  children,
}: {
  order: OrderWithoutPricesDto;
  company: string;
  /** The Dispatch view is open, whose own buttons make one: the header then offers none. */
  onDispatchView?: boolean;
  tabs?: ReactNode;
  /** The open view. */
  children?: ReactNode;
}) {
  const t = useTranslations('orders');
  const clear = stillSending(order.state) && order.waits.length === 0;
  return (
    <Page
      width="detail"
      back={{ href: '/orders', label: t('list.title') }}
      title={order.customerName}
      badge={
        order.creditHeld ? (
          <StatusBadge tone="danger">{t('heldForCredit')}</StatusBadge>
        ) : (
          <StatusBadge tone={ORDER_STATE_TONE[order.state]}>
            {t(`state.${order.state}`)}
          </StatusBadge>
        )
      }
      description={t('page.aboutNobody', {
        number: order.soNo,
        day: formatDate(order.createdAt),
        company,
      })}
      primary={
        clear && !onDispatchView ? (
          <Button asChild>
            <Link href={orderViewHref(order.entityId, order.id, 'dispatch')}>
              <DispatchIcon aria-hidden />
              {t('page.makeDispatch')}
            </Link>
          </Button>
        ) : null
      }
    >
      {order.waits.length > 0 ? (
        <WaitBand
          tone="others"
          title={t('waits.heading')}
          detail={order.waits.map((wait) => (
            <span key={wait} className="block">
              {t(`waits.${wait}`)}
            </span>
          ))}
        />
      ) : clear ? (
        <NoticeBand
          tone="plain"
          title={t('band.clear.title')}
          detail={t(
            order.state === 'partially_dispatched' ? 'band.clear.partlyYours' : 'band.clear.yours',
          )}
        />
      ) : order.state === 'cancelled' ? (
        <NoticeBand
          tone="plain"
          title={t('band.cancelled.title')}
          detail={t('band.cancelled.detail')}
        />
      ) : null}
      {tabs}
      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="flex min-w-0 flex-col gap-7">{children}</div>
        {order.addressLines.length === 0 ? null : (
          <aside aria-label={t('page.goesTo')} className="min-w-0">
            <Facts
              layout="stacked"
              items={[
                {
                  id: 'address',
                  label: t('page.goesTo'),
                  value: order.addressLines.join(', '),
                },
              ]}
            />
          </aside>
        )}
      </div>
    </Page>
  );
}
