'use client';

import type { DealerOrderCreditDto, OrderViewWait, SalesOrderDto } from '@shakti/contracts';
import { Button, StatusBadge, toast } from '@shakti/ui';
import { DispatchIcon } from '@shakti/ui/icons';
import type { MoreItem } from '@shakti/ui/more-menu';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { confirmOrder } from '../../actions/orders';
import { orderBand, orderViewHref, type OrderPageView } from '../../screens/order-record';
import { ORDER_STATE_TONE } from '../../screens/orders';
import { quoteHref } from '../../screens/quotes';
import { numberAndDay } from '../sales-lists/day';
import { FailureMessage } from '../screens/failure';
import { RecordNotice, RecordWatch, useRecord, useRecordCommand } from '../screens/record-watch';
import { useFollowing } from '../screens/use-following';
import { Page } from '../shell/page';
import { PageMore } from '../shell/page-more';
import type { OrderQuestion } from './order-questions';
import { OrderStanding } from './order-standing';

/** The two questions come after the page, which carries none of their code. */
const loadQuestions = () => import('./order-questions');
const OrderQuestions = dynamic(() => loadQuestions().then((m) => m.OrderQuestions));

export interface OrderScreenProps {
  initial: SalesOrderDto;
  company: string;
  /** What it waits for once it is confirmed (`readOrderWait()`); undefined when that was not read. */
  wait: OrderViewWait | null | undefined;
  /** The dealer's credit today, in the box beside a draft: what a release decides on. */
  credit?: DealerOrderCreditDto | null;
  recordsPayments?: boolean;
  sendsGoods?: boolean;
  /** The view that is open: neither the header nor the band offers the way to it. */
  openView?: OrderPageView;
  /** A draft with no loan yet, to a person who may record one: its Payments view opens from More. */
  startsLoan?: boolean;
  /** J1: the order's project, its link or Start project, from the page. */
  project?: ReactNode;
  tabs?: ReactNode;
  /** Beside the open view: the total and what stands with it. */
  aside?: ReactNode;
  /** The open view. */
  children?: ReactNode;
}

/** The order as it was read, which tells one that moved on since from the one that was shown. */
const versionOf = (order: SalesOrderDto) =>
  [
    order.state,
    order.creditHold?.heldAt,
    order.creditRelease?.releasedAt,
    order.canConfirm,
    order.lastChange.at,
  ].join(' ');

/**
 * The page of one order (docs/03-roadmap-appendix/phase1.md §8.3): whose it is, the one thing it waits
 * for and who moves it on, then its views, of which only the open one is read. The main button is
 * the order's next step: confirm it (the credit check may hold it, and the page then says why), or
 * make its dispatch once nothing stops it. Cancelling stands under More, and asks. The page says
 * what is stored: after a refusal or a lost answer it is read again before it offers a step.
 */
export function OrderScreen(props: OrderScreenProps) {
  const t = useTranslations('orders');
  const { initial } = props;
  return (
    <RecordWatch
      version={versionOf(initial)}
      now={t(`page.nowIs.${initial.creditHold?.lifted === false ? 'held' : initial.state}`)}
      lastChange={initial.lastChange}
    >
      <OrderPage {...props} />
    </RecordWatch>
  );
}

function OrderPage({
  initial,
  company,
  wait,
  credit = null,
  recordsPayments = false,
  sendsGoods = false,
  openView = 'items',
  startsLoan = false,
  project,
  tabs,
  aside,
  children,
}: OrderScreenProps) {
  const t = useTranslations('orders');
  const router = useRouter();
  // `ahead`: the order answered here has moved on, and what stands beside it is still being read.
  const [order, setOrder, ahead] = useFollowing(initial);
  const [asking, setAsking] = useState<OrderQuestion | undefined>();
  // Once asked, the questions stay on the page, so that one closes as it opened.
  const [asked, setAsked] = useState(false);
  const { standing, moved, readAgain } = useRecord();
  const confirm = useRecordCommand(confirmOrder);
  const busy = ahead || standing === 'reading';
  // Nobody knows whether the last step was saved: only looking again is offered, over the page.
  const unsure = standing === 'unsure';
  const ask = (question: OrderQuestion) => {
    setAsking(question);
    setAsked(true);
  };
  const close = () => {
    setAsking(undefined);
  };
  useEffect(() => {
    // Fetched once the page stands, so that a question is there when it is asked. Nobody asked yet,
    // so a failure is kept quiet: the press fetches them again.
    if (initial.canRelease || initial.canCancel) loadQuestions().catch(() => undefined);
  }, [initial.canRelease, initial.canCancel]);
  const moreLabel = t('page.more', { number: order.soNo });
  const place = orderBand(order, wait, ahead);

  const primary = unsure ? null : order.canConfirm ? (
    <Button
      pending={confirm.pending || busy}
      onClick={() => {
        confirm.run({ entityId: order.entityId, orderId: order.id }, (result) => {
          setOrder(result.order);
          if (result.outcome === 'confirmed') toast.success(t('page.confirmed'));
          // Its stock was set aside, or its credit held it: the page reads the rest again with it.
          router.refresh();
        });
      }}
    >
      {t('page.confirmOrder')}
    </Button>
  ) : sendsGoods && place === 'clear' && openView !== 'dispatch' ? (
    <Button asChild>
      <Link href={orderViewHref(order.entityId, order.id, 'dispatch')}>
        <DispatchIcon aria-hidden />
        {t('page.makeDispatch')}
      </Link>
    </Button>
  ) : null;

  const more: MoreItem[] = unsure
    ? []
    : [
        ...(startsLoan
          ? [
              {
                id: 'loan',
                label: t('page.recordLoan'),
                href: orderViewHref(order.entityId, order.id, 'payments'),
              },
            ]
          : []),
        ...(order.canCancel && !busy
          ? [
              {
                id: 'cancel',
                label: t('page.cancel'),
                serious: true,
                onSelect: () => {
                  ask('cancel');
                },
              },
            ]
          : []),
      ];

  return (
    <Page
      width="detail"
      back={{ href: '/orders', label: t('list.title') }}
      title={order.customerName}
      badge={
        order.creditHold === null || order.creditHold.lifted ? (
          <StatusBadge tone={ORDER_STATE_TONE[order.state]}>
            {t(`state.${order.state}`)}
          </StatusBadge>
        ) : (
          <StatusBadge tone="danger">{t('heldForCredit')}</StatusBadge>
        )
      }
      description={
        <>
          {t.rich(order.createdByName === null ? 'page.aboutNobody' : 'page.about', {
            ...numberAndDay(order.soNo, order.createdAt),
            company,
            name: order.createdByName ?? '',
          })}
          {order.quoteId === null ? null : (
            <>
              {' '}
              {t('page.fromQuote')}{' '}
              <Link
                href={quoteHref(order.entityId, order.quoteId)}
                className="text-accent-text tabular-nums underline underline-offset-4"
              >
                {order.quoteNo}
              </Link>
            </>
          )}
        </>
      }
      primary={primary}
      secondary={project}
      more={more.length === 0 ? null : <PageMore label={moreLabel} items={more} />}
    >
      <RecordNotice />
      {/* Once the order was read again, what it is now is the reason, and nothing is left to refresh. */}
      {unsure || moved ? null : <FailureMessage failure={confirm.failure} />}
      <OrderStanding
        order={order}
        band={place}
        recordsPayments={recordsPayments}
        sendsGoods={sendsGoods}
        openView={openView}
        busy={busy || unsure}
        onRelease={
          credit === null
            ? undefined
            : () => {
                ask('release');
              }
        }
        onReadAgain={readAgain}
      />
      {tabs}
      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="flex min-w-0 flex-col gap-7">
          {/* What an open view holds of its own starts afresh when the order moves on. */}
          <Fragment key={initial.state}>{children}</Fragment>
        </div>
        {aside === undefined ? null : (
          // The total and the credit come first for the eye on a phone too.
          <aside
            aria-label={t('page.atAGlance')}
            className="flex min-w-0 flex-col gap-6 max-lg:order-first"
          >
            {aside}
          </aside>
        )}
      </div>
      {asked && (order.canRelease || order.canCancel) ? (
        <OrderQuestions
          order={order}
          credit={credit}
          asking={asking}
          moreLabel={moreLabel}
          onClose={close}
          onDone={(next, said) => {
            close();
            setOrder(next);
            toast.success(said);
            router.refresh();
          }}
        />
      ) : null}
    </Page>
  );
}
