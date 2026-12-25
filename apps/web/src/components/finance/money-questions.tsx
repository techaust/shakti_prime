'use client';

import type { LinkRestInput, OrderMoneyAsRead } from '@shakti/contracts';
import { Button, Input } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { linkRest, settleOrderMoney, unsettleOrderMoney } from '../../actions/reconciliation';
import { MONEY_NOTE_MAX, MONEY_NOTE_MIN } from '../../screens/contract-values';
import { formatRupees } from '../../screens/format';
import { moneyFromTyped } from '../../screens/typed-money';
import { useAsRead } from '../screens/use-as-read';
import { useAsking } from './use-asking';

// The questions about money to give back (docs/runs/phase7/fu-goods-and-money.md, point 4). Each
// sends what it showed, and a sum that moved meanwhile is shown before it is agreed to again.

/** The box for how money was settled, or why that is taken back, and what is said of a short one. */
function useNote(label: string, helper: string | undefined, missingText: string) {
  const [short, setShort] = useState(false);
  return {
    short: short ? missingText : undefined,
    startAnew: () => {
      setShort(false);
    },
    /** Whether the note says enough to go on. */
    enough: (note: string) => {
      setShort(note.length < MONEY_NOTE_MIN);
      return note.length >= MONEY_NOTE_MIN;
    },
    reason: {
      label,
      ...(helper === undefined ? {} : { helper }),
      required: true,
      maxLength: MONEY_NOTE_MAX,
      missingText,
    },
  };
}

/**
 * Record that money owed back of an order is settled (`finance.order.money.settle`): all of it
 * unless a smaller sum is typed, and how, in the person's own words. It moves no money.
 */
export function SettleMoney({
  entityId,
  orderId,
  soNo,
  customer,
  owed,
}: {
  entityId: number;
  orderId: string;
  soNo: string;
  customer: string;
  owed: string;
}) {
  const t = useTranslations('moneyBack.settle');
  const common = useTranslations('common');
  const { ask, run, question, failure } = useAsking(settleOrderMoney);
  const { seen, changed } = useAsRead<OrderMoneyAsRead>({ owed }, failure, {
    owed: { label: t('owed'), show: (value) => formatRupees(value) },
  });
  const [typed, setTyped] = useState(owed);
  const note = useNote(t('how'), t('howHelper'), t('howMissing'));
  const amount = moneyFromTyped(typed);
  const wrong = amount === undefined || Number(amount) <= 0 || Number(amount) > Number(seen.owed);
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        aria-label={t('label', { order: soNo })}
        onClick={() => {
          setTyped(owed);
          note.startAnew();
          ask();
        }}
      >
        {t('open')}
      </Button>
      <Question
        {...question}
        title={t('question', { order: soNo })}
        detail={t('detail', { customer, owed: formatRupees(seen.owed) })}
        confirmLabel={t('confirmButton')}
        keepLabel={common('notNow')}
        changed={changed}
        error={note.short ?? (changed === undefined ? question.error : undefined)}
        field={{
          label: t('amount'),
          helper: t('amountHelper', { owed: formatRupees(seen.owed) }),
          control: (
            <Input
              inputMode="decimal"
              autoComplete="off"
              value={typed}
              onChange={(event) => {
                setTyped(event.target.value);
              }}
            />
          ),
          problem: wrong ? t('amountWrong', { owed: formatRupees(seen.owed) }) : undefined,
        }}
        reason={note.reason}
        onConfirm={(how) => {
          if (amount === undefined || !note.enough(how)) return;
          run({ entityId, orderId, amount, note: how, seen }, () => t('done'));
        }}
      />
    </>
  );
}

/** Take back a settlement recorded by mistake (`finance.order.money.unsettle`), with why. */
export function TakeSettlementBack({
  entityId,
  settlementId,
  amount,
}: {
  entityId: number;
  settlementId: string;
  amount: string;
}) {
  const t = useTranslations('moneyBack.takeBack');
  const common = useTranslations('common');
  const { ask, run, question } = useAsking(unsettleOrderMoney);
  const note = useNote(t('why'), undefined, t('whyMissing'));
  const sum = formatRupees(amount);
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        aria-label={t('label', { amount: sum })}
        onClick={() => {
          note.startAnew();
          ask();
        }}
      >
        {t('open')}
      </Button>
      <Question
        {...question}
        title={t('question')}
        detail={t('detail', { amount: sum })}
        confirmLabel={t('confirmButton')}
        keepLabel={common('notNow')}
        error={note.short ?? question.error}
        reason={note.reason}
        onConfirm={(why) => {
          if (note.enough(why)) run({ entityId, settlementId, note: why }, () => t('done'));
        }}
      />
    </>
  );
}

/**
 * Use what a receipt left over for another order of its customer (`finance.recon.link_rest`), up to
 * what that order owes.
 */
export function UseLeftOver({
  input,
  record,
  from,
  order,
  to,
}: {
  input: LinkRestInput;
  /** The receipt, as the page names it. */
  record: string;
  /** The order it stays matched to. */
  from: string;
  /** The order that takes it. */
  order: string;
  /** Where the page goes once it is used. */
  to: Route;
}) {
  const t = useTranslations('moneyBack.use');
  const common = useTranslations('common');
  const { ask, run, question, failure } = useAsking(linkRest);
  const { seen, changed } = useAsRead(input.seen, failure, {
    left: { label: t('left'), show: (value) => formatRupees(value) },
    owed: { label: t('owes', { order }), show: (value) => formatRupees(value) },
  });
  const [left, owed] = [Number(seen.left), Number(seen.owed)];
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        aria-label={t('label', { record, order })}
        onClick={ask}
      >
        {t('open')}
      </Button>
      <Question
        {...question}
        title={t('question', { order })}
        detail={`${t(left > owed ? 'paysAll' : left === owed ? 'paysJust' : 'paysPart', {
          order,
          left: formatRupees(seen.left),
          owed: formatRupees(seen.owed),
        })} ${t('stays', { record, from })}`}
        confirmLabel={t('confirmButton')}
        keepLabel={common('notNow')}
        changed={changed}
        error={changed === undefined ? question.error : undefined}
        onConfirm={() => {
          run({ ...input, seen }, () => t('done', { order }), to);
        }}
      />
    </>
  );
}
