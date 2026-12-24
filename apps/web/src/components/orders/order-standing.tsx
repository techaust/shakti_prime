'use client';

import type { SalesOrderDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { formatCount, formatRupees } from '../../screens/format';
import {
  LOAN_PLACE,
  orderViewHref,
  type OrderBand,
  type OrderPageView,
} from '../../screens/order-record';
import { dayValues } from '../sales-lists/day';

/**
 * Why the credit check held the order, with the figures of the day it did, which it names: today's
 * stand in the credit box. Nothing for someone the server tells no reason (`readsHoldFigures()`).
 */
function HoldFacts({ order }: { order: Pick<SalesOrderDto, 'creditHold' | 'customerName'> }) {
  const t = useTranslations('orders.hold');
  const hold = order.creditHold;
  if (hold === null) return null;
  const about = { name: order.customerName, ...dayValues(hold.heldAt) };
  switch (hold.reason) {
    case null:
      return null;
    case 'credit_limit_exceeded':
      return t.rich('overLimit', {
        ...about,
        exposure: formatRupees(hold.exposure ?? '0.00'),
        limit: formatRupees(hold.limit ?? '0.00'),
      });
    case 'credit_overdue':
      return t.rich('overdue', {
        ...about,
        invoice: hold.invoiceNo ?? '',
        days: formatCount(hold.invoiceAgeDays ?? 0),
        creditDays: formatCount(hold.creditDays ?? 0),
      });
    case 'credit_limit_missing':
      return t.rich('noLimit', about);
  }
}

/**
 * The one thing an order waits for and who moves it on (docs/08-design-system.md §6), or what became
 * of it. Releasing a credit hold stands here and not in the header, since it is a decision and not a
 * step of the order.
 */
export function OrderStanding({
  order,
  band,
  recordsPayments,
  sendsGoods,
  openView,
  busy,
  onRelease,
  onReadAgain,
}: {
  order: SalesOrderDto;
  /** What the page says first (`orderBand()`). */
  band: OrderBand;
  /** The person records payments, so an awaited one is theirs to move on. */
  recordsPayments: boolean;
  /** The person sends the goods. */
  sendsGoods: boolean;
  /** The view that is open, which needs no button to it. */
  openView: OrderPageView;
  /** The page is read again, so it offers no step yet. */
  busy: boolean;
  /** Asks to release the hold; without it today's credit is not known, so nobody can decide yet. */
  onRelease: (() => void) | undefined;
  onReadAgain: () => void;
}) {
  const t = useTranslations('orders.band');
  const again = (
    <Button variant="secondary" pending={busy} onClick={onReadAgain}>
      {t('readAgain')}
    </Button>
  );
  const open = (view: 'dispatch' | 'payments', label: string, place = '') => (
    <Button asChild variant="secondary">
      <Link href={`${orderViewHref(order.entityId, order.id, view)}${place}` as '/orders'}>
        {label}
      </Link>
    </Button>
  );
  switch (band) {
    case 'held':
    case 'holdLifted':
      return (
        <WaitBand
          tone={band === 'holdLifted' || order.canRelease ? 'you' : 'others'}
          title={t(band === 'held' ? 'held.title' : 'holdLifted.title')}
          detail={
            band === 'holdLifted' ? (
              t('holdLifted.detail')
            ) : (
              <>
                <HoldFacts order={order} />
                {order.canRelease && onRelease === undefined ? ` ${t('held.creditNotRead')}` : null}
              </>
            )
          }
          {...(order.canRelease
            ? {
                action:
                  onRelease === undefined ? (
                    again
                  ) : (
                    // The way on for a held order; plain once it can be confirmed by itself.
                    <Button
                      variant={band === 'held' ? 'primary' : 'secondary'}
                      pending={busy}
                      onClick={onRelease}
                    >
                      {t('release')}
                    </Button>
                  ),
              }
            : band === 'held'
              ? { who: t('held.who') }
              : {})}
        />
      );
    case 'confirm':
      return (
        <WaitBand
          tone="you"
          title={t('confirm.title')}
          detail={
            order.creditRelease === null
              ? t(order.opportunityId === null ? 'confirm.dealer' : 'confirm.lead')
              : t('confirm.released', {
                  name: order.creditRelease.byName ?? t('anExecutive'),
                  reason: order.creditRelease.reason,
                })
          }
        />
      );
    case 'notConfirmed':
      return (
        <WaitBand
          tone="others"
          title={t('notConfirmed.title')}
          detail={t('notConfirmed.detail')}
          who={t('notConfirmed.who')}
        />
      );
    case 'looking':
      return (
        <div role="status">
          <WaitBand tone="others" title={t('looking.title')} detail={t('looking.detail')} />
        </div>
      );
    case 'notRead':
      return (
        <WaitBand
          tone="failed"
          title={t('notRead.title')}
          detail={t('notRead.detail')}
          action={again}
        />
      );
    case 'payment':
      return (
        <WaitBand
          tone={recordsPayments ? 'you' : 'others'}
          title={t('payment.title')}
          detail={t('payment.detail')}
          {...(recordsPayments
            ? openView === 'payments'
              ? {}
              : { action: open('payments', t('payment.step')) }
            : { who: t('payment.who') })}
        />
      );
    case 'loan':
      return (
        <WaitBand
          tone="others"
          title={t('loan.title')}
          detail={t('loan.detail')}
          action={open('payments', t('loan.step'), `#${LOAN_PLACE}`)}
        />
      );
    case 'stock':
      return (
        <WaitBand
          tone="others"
          title={t('stock.title')}
          detail={t('stock.detail')}
          who={t('stock.who')}
        />
      );
    case 'ready':
      return (
        <WaitBand
          tone={sendsGoods ? 'you' : 'others'}
          title={t('ready.title')}
          detail={t('ready.detail')}
          {...(sendsGoods
            ? openView === 'dispatch'
              ? {}
              : { action: open('dispatch', t('ready.step')) }
            : { who: t('ready.who') })}
        />
      );
    case 'clear':
      return (
        <NoticeBand
          tone="plain"
          title={t('clear.title')}
          detail={t(
            order.state === 'partially_dispatched'
              ? sendsGoods
                ? 'clear.partlyYours'
                : 'clear.partly'
              : sendsGoods
                ? 'clear.yours'
                : 'clear.detail',
          )}
        />
      );
    case 'done':
      return (
        <NoticeBand
          tone="done"
          title={t('done.title')}
          detail={t(`done.${order.state as 'dispatched'}`)}
        />
      );
    case 'cancelled':
      return (
        <NoticeBand
          tone="plain"
          title={t('cancelled.title')}
          detail={order.cancelReason ?? t('cancelled.detail')}
        />
      );
  }
}
