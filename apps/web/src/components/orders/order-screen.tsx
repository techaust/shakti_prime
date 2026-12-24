'use client';

import type { OrderViewWait, SalesOrderDto, SalesOrderReasonInput } from '@shakti/contracts';
import { Button, StatusBadge, toast } from '@shakti/ui';
import { DispatchIcon } from '@shakti/ui/icons';
import type { MoreItem } from '@shakti/ui/more-menu';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { cancelOrder, confirmOrder, releaseOrderCredit } from '../../actions/orders';
import type { ActionResult } from '../../actions/result';
import { orderBand, orderViewHref, type OrderPageView } from '../../screens/order-record';
import { ORDER_STATE_TONE } from '../../screens/orders';
import { quoteHref } from '../../screens/quotes';
import { numberAndDay } from '../sales-lists/day';
import { moreButton, useRefusal } from '../sales-lists/use-refusal';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { Page } from '../shell/page';
import { PageMore } from '../shell/page-more';
import { OrderStanding, useHoldFacts } from './order-standing';

/**
 * The page of one order (docs/03-roadmap-appendix/phase1.md §8.3): whose it is, the one thing it waits
 * for and who moves it on, then its views, of which only the open one is read. The main button is
 * the order's next step: confirm it (the credit check may hold it, and the page then says why), or
 * make its dispatch once nothing stops it. Cancelling stands under More, and asks.
 */
export function OrderScreen({
  initial,
  company,
  wait,
  recordsPayments = false,
  sendsGoods = false,
  openView = 'items',
  startsLoan = false,
  project,
  tabs,
  aside,
  children,
}: {
  initial: SalesOrderDto;
  company: string;
  /** What it waits for once it is confirmed (`readOrderWait()`). */
  wait: OrderViewWait | null;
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
}) {
  const t = useTranslations('orders');
  const router = useRouter();
  const [order, setOrder] = useState(initial);
  const [asking, setAsking] = useState<'release' | 'cancel' | undefined>();
  const confirm = useCommand(confirmOrder);
  const close = () => {
    setAsking(undefined);
  };
  const moreLabel = t('page.more', { number: order.soNo });
  const place = orderBand(order, wait);

  const primary = order.canConfirm ? (
    <Button
      pending={confirm.pending}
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

  const more: MoreItem[] = [
    ...(startsLoan
      ? [
          {
            id: 'loan',
            label: t('page.recordLoan'),
            href: orderViewHref(order.entityId, order.id, 'payments'),
          },
        ]
      : []),
    ...(order.canCancel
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
      <FailureMessage failure={confirm.failure} />
      <OrderStanding
        order={order}
        wait={wait}
        recordsPayments={recordsPayments}
        sendsGoods={sendsGoods}
        openView={openView}
        onRelease={() => {
          setAsking('release');
        }}
      />
      {tabs}
      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="flex min-w-0 flex-col gap-7">{children}</div>
        {aside === undefined ? null : (
          <aside aria-label={t('page.atAGlance')} className="flex min-w-0 flex-col gap-6">
            {aside}
          </aside>
        )}
      </div>
      {(['release', 'cancel'] as const).map((kind) => (
        <ReasonQuestion
          key={kind}
          kind={kind}
          order={order}
          open={asking === kind}
          moreLabel={moreLabel}
          action={kind === 'release' ? releaseOrderCredit : cancelOrder}
          onClose={close}
          onDone={(next) => {
            close();
            setOrder(next);
            toast.success(t(kind === 'release' ? 'page.releasedToast' : 'page.cancelled'));
            router.refresh();
          }}
        />
      ))}
    </Page>
  );
}

type ReasonAction = (
  input: SalesOrderReasonInput,
  idempotencyKey?: unknown,
) => Promise<ActionResult<SalesOrderDto>>;

/** Releasing a hold or cancelling an order says what happens and keeps the reason it is given. */
function ReasonQuestion({
  kind,
  order,
  open,
  moreLabel,
  action,
  onClose,
  onDone,
}: {
  kind: 'release' | 'cancel';
  order: SalesOrderDto;
  open: boolean;
  moreLabel: string;
  action: ReasonAction;
  onClose: () => void;
  onDone: (order: SalesOrderDto) => void;
}) {
  const t = useTranslations(`orders.${kind}`);
  const common = useTranslations('orders.page');
  const facts = useHoldFacts(order);
  const { run, pending, failure } = useCommand(action);
  const refusal = useRefusal(failure);
  return (
    <Question
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      title={t('title', { number: order.soNo, name: order.customerName })}
      detail={kind === 'release' ? `${facts} ${t('intro')}` : t('intro')}
      confirmLabel={t('submit')}
      keepLabel={t('keep')}
      serious={kind === 'cancel'}
      pending={pending}
      error={refusal}
      reason={{
        label: t('reason'),
        required: true,
        maxLength: 300,
        missingText: t('reasonMissing'),
      }}
      onConfirm={(reason) => {
        run({ entityId: order.entityId, orderId: order.id, reason }, onDone);
      }}
      {...(kind === 'cancel' ? { returnFocusTo: moreButton(moreLabel) } : {})}
      failed={common('questionFailed')}
    />
  );
}
