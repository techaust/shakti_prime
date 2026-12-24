'use client';

import type {
  CreditReleaseSeen,
  DealerOrderCreditDto,
  OrderViewWait,
  SalesOrderDto,
} from '@shakti/contracts';
import { Button, StatusBadge, toast } from '@shakti/ui';
import { DispatchIcon } from '@shakti/ui/icons';
import type { MoreItem } from '@shakti/ui/more-menu';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useState, type ReactNode } from 'react';
import { cancelOrder, confirmOrder, releaseOrderCredit } from '../../actions/orders';
import { formatRupees } from '../../screens/format';
import { orderBand, orderViewHref, type OrderPageView } from '../../screens/order-record';
import { ORDER_STATE_TONE } from '../../screens/orders';
import { quoteHref } from '../../screens/quotes';
import { numberAndDay } from '../sales-lists/day';
import { moreButton, useRefusal } from '../sales-lists/use-refusal';
import { FailureMessage } from '../screens/failure';
import { RecordNotice, RecordWatch, useRecord, useRecordCommand } from '../screens/record-watch';
import { useAsRead } from '../screens/use-as-read';
import { useFollowing } from '../screens/use-following';
import { Page } from '../shell/page';
import { PageMore } from '../shell/page-more';
import { OrderStanding } from './order-standing';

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
      now={t(`page.nowIs.${initial.creditHold === null ? initial.state : 'held'}`)}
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
  const [asking, setAsking] = useState<'release' | 'cancel' | undefined>();
  const { standing, readAgain } = useRecord();
  const confirm = useRecordCommand(confirmOrder);
  const busy = ahead || standing === 'reading';
  // Nobody knows whether the last step was saved: only looking again is offered, over the page.
  const unsure = standing === 'unsure';
  const close = () => {
    setAsking(undefined);
  };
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
                  setAsking('cancel');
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
        order.creditHold === null ? (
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
      {unsure ? null : <FailureMessage failure={confirm.failure} />}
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
                setAsking('release');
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
      {order.canRelease && credit !== null ? (
        <ReleaseQuestion
          order={order}
          credit={credit}
          open={asking === 'release'}
          onClose={close}
          onDone={(next) => {
            close();
            setOrder(next);
            toast.success(t('page.releasedToast'));
            router.refresh();
          }}
        />
      ) : null}
      {order.canCancel ? (
        <CancelQuestion
          order={order}
          open={asking === 'cancel'}
          moreLabel={moreLabel}
          onClose={close}
          onDone={(next) => {
            close();
            setOrder(next);
            toast.success(t('page.cancelled'));
            router.refresh();
          }}
        />
      ) : null}
    </Page>
  );
}

interface QuestionOf {
  order: SalesOrderDto;
  open: boolean;
  moreLabel: string;
  onClose: () => void;
  onDone: (order: SalesOrderDto) => void;
}

/** What a question opened with: another opening reads the page's facts anew. */
function useOpenedWith<F>(facts: F, open: boolean): F {
  const [opened, setOpened] = useState({ open, facts });
  if (opened.open !== open) setOpened({ open, facts });
  return opened.open === open ? opened.facts : facts;
}

/**
 * Releasing a hold is decided on what the dealer owes today, the credit box's own figures, and not
 * on those of the day it was held. It keeps the reason, and is refused when they owe more by then.
 */
function ReleaseQuestion({
  order,
  credit,
  open,
  onClose,
  onDone,
}: Omit<QuestionOf, 'moreLabel'> & { credit: DealerOrderCreditDto }) {
  const t = useTranslations('orders.release');
  const common = useTranslations('orders.page');
  const facts = useOpenedWith<CreditReleaseSeen>(
    {
      owesWithOrder: credit.owesWithOrder,
      limit: credit.limit,
      creditDays: credit.creditDays,
      oldestInvoiceNo: credit.oldestInvoiceNo,
    },
    open,
  );
  const { run, pending, failure } = useRecordCommand(releaseOrderCredit, { onUnsure: onClose });
  const { seen, changed, otherFailure } = useAsRead(facts, failure, {
    owesWithOrder: { label: t('facts.owesWithOrder'), show: formatRupees },
    limit: { label: t('facts.limit'), show: (limit) => formatRupees(limit ?? '0.00') },
    creditDays: { label: t('facts.creditDays'), show: (days) => days },
    oldestInvoiceNo: { label: t('facts.oldestInvoiceNo'), show: (number) => number },
  });
  const refusal = useRefusal(otherFailure);
  const owes = {
    name: order.customerName,
    amount: formatRupees(seen.owesWithOrder),
    limit: formatRupees(seen.limit ?? '0.00'),
  };
  return (
    <Question
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      title={t('title', { number: order.soNo })}
      detail={[
        t(seen.limit === null ? 'owesNoLimit' : 'owes', owes),
        ...(seen.oldestInvoiceNo === null || seen.creditDays === null
          ? []
          : [t('oldest', { invoice: seen.oldestInvoiceNo, days: seen.creditDays })]),
        t('intro'),
      ].join(' ')}
      confirmLabel={t('submit')}
      keepLabel={t('keep')}
      pending={pending}
      error={refusal}
      changed={changed}
      reason={{
        label: t('reason'),
        required: true,
        maxLength: 300,
        missingText: t('reasonMissing'),
      }}
      onConfirm={(reason) => {
        run({ entityId: order.entityId, orderId: order.id, reason, seen }, onDone);
      }}
      failed={common('questionFailed')}
    />
  );
}

/** Cancelling says what stops with the order as far as it has come, and keeps the reason. */
function CancelQuestion({ order, open, moreLabel, onClose, onDone }: QuestionOf) {
  const t = useTranslations('orders.cancel');
  const orders = useTranslations('orders');
  const facts = useOpenedWith({ state: order.state }, open);
  const { run, pending, failure } = useRecordCommand(cancelOrder, { onUnsure: onClose });
  const { seen, changed, otherFailure } = useAsRead(facts, failure, {
    state: { label: t('state'), show: (state) => orders(`state.${state}`) },
  });
  const refusal = useRefusal(otherFailure);
  return (
    <Question
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      title={t('title', { number: order.soNo })}
      detail={t(seen.state === 'draft' ? 'introDraft' : 'intro')}
      confirmLabel={t('submit')}
      keepLabel={t('keep')}
      serious
      pending={pending}
      error={refusal}
      changed={changed}
      reason={{
        label: t('reason'),
        required: true,
        maxLength: 300,
        missingText: t('reasonMissing'),
      }}
      onConfirm={(reason) => {
        run({ entityId: order.entityId, orderId: order.id, reason, seen }, onDone);
      }}
      returnFocusTo={moreButton(moreLabel)}
      failed={orders('page.questionFailed')}
    />
  );
}
