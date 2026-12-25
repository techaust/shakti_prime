'use client';

import type { CreditReleaseSeen, DealerOrderCreditDto, SalesOrderDto } from '@shakti/contracts';
import { Input } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { cancelOrder, releaseOrderCredit } from '../../actions/orders';
import { MILESTONE_DUE_DAYS_MAX } from '../../screens/contract-values';
import { creditDaysFromTyped } from '../../screens/dealer-credit';
import { formatRupees } from '../../screens/format';
import { moreButton, useRefusal } from '../sales-lists/use-refusal';
import { useRecordCommand } from '../screens/record-watch';
import { useAsRead } from '../screens/use-as-read';
import { CancelEnds } from './cancel-ends';

export type OrderQuestion = 'release' | 'cancel';

/** What an order's page asks before it acts: releasing a held order's credit, and cancelling. */
export function OrderQuestions({
  order,
  credit,
  asking,
  moreLabel,
  onClose,
  onDone,
}: {
  order: SalesOrderDto;
  /** The dealer's credit today: without it there is nothing to decide a release on. */
  credit: DealerOrderCreditDto | null;
  asking: OrderQuestion | undefined;
  moreLabel: string;
  onClose: () => void;
  /** The order as it is now, and the sentence that says what was done. */
  onDone: (order: SalesOrderDto, said: string) => void;
}) {
  const t = useTranslations('orders.page');
  return (
    <>
      {order.canRelease && credit !== null ? (
        <ReleaseQuestion
          order={order}
          credit={credit}
          open={asking === 'release'}
          onClose={onClose}
          onDone={(next) => {
            onDone(next, t('releasedToast'));
          }}
        />
      ) : null}
      {order.canCancel ? (
        <CancelQuestion
          order={order}
          open={asking === 'cancel'}
          moreLabel={moreLabel}
          onClose={onClose}
          onDone={(next) => {
            onDone(next, t('cancelled'));
          }}
        />
      ) : null}
    </>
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
  const { run, pending, failure, typed } = useRecordCommand(releaseOrderCredit, {
    onUnsure: onClose,
    reasonFor: `release:${order.id}`,
  });
  const { seen, changed, otherFailure } = useAsRead(facts, failure, {
    owesWithOrder: { label: t('facts.owesWithOrder'), show: formatRupees },
    limit: { label: t('facts.limit'), show: (limit) => formatRupees(limit ?? '0.00') },
    creditDays: { label: t('facts.creditDays'), show: (days) => days },
    oldestInvoiceNo: { label: t('facts.oldestInvoiceNo'), show: (number) => number },
  });
  const refusal = useRefusal(otherFailure);
  // A dealer pays by their own days: one who has none is given them with the release.
  const [typedDays, setTypedDays] = useState('');
  const creditDays = creditDaysFromTyped(typedDays);
  const daysWrong = creditDays === undefined || creditDays > MILESTONE_DUE_DAYS_MAX;
  const asksDays = seen.creditDays === null;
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
      {...(asksDays
        ? {
            field: {
              label: t('days'),
              helper: t('daysHelper', { name: order.customerName }),
              control: (
                <Input
                  inputMode="numeric"
                  autoComplete="off"
                  value={typedDays}
                  onChange={(event) => {
                    setTypedDays(event.target.value);
                  }}
                />
              ),
              problem: daysWrong ? t('daysInvalid') : undefined,
            },
          }
        : {})}
      reason={{
        label: t('reason'),
        typed,
        required: true,
        maxLength: 300,
        missingText: t('reasonMissing'),
      }}
      onConfirm={(reason) => {
        run(
          {
            entityId: order.entityId,
            orderId: order.id,
            reason,
            seen,
            ...(asksDays && !daysWrong ? { creditDays } : {}),
          },
          onDone,
        );
      }}
      failed={common('questionFailed')}
    />
  );
}

/** Cancelling says what this order has that ends with it, and keeps the reason. */
function CancelQuestion({ order, open, moreLabel, onClose, onDone }: QuestionOf) {
  const t = useTranslations('orders.cancel');
  const orders = useTranslations('orders');
  const facts = useOpenedWith({ state: order.state }, open);
  const { run, pending, failure, typed } = useRecordCommand(cancelOrder, {
    onUnsure: onClose,
    reasonFor: `cancel:${order.id}`,
  });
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
      detail={
        <span className="flex flex-col gap-2">
          <span>{t(seen.state === 'draft' ? 'introDraft' : 'intro')}</span>
          {seen.state === 'draft' ? null : <CancelEnds order={order} />}
        </span>
      }
      confirmLabel={t('submit')}
      keepLabel={t('keep')}
      serious
      pending={pending}
      error={refusal}
      changed={changed}
      reason={{
        label: t('reason'),
        typed,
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
