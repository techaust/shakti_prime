'use client';

import type { LeadPageDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatCount, formatDate, formatRupees } from '../../screens/format';
import { orderHref } from '../../screens/orders';
import { useNearMoment } from '../calling/near-time';

/** The size that fits, in words: "2.7 kWp", "5 HP"; nothing while the lead has none. */
export function useSizeWords(): (size: LeadPageDto['size']) => string | undefined {
  const t = useTranslations('leadPage.size');
  return (size) =>
    size === null
      ? undefined
      : size.kind === 'pump' && size.hp !== null
        ? t('hp', { hp: formatCount(size.hp) })
        : size.kwp === null
          ? undefined
          : t('kwp', { kwp: formatCount(size.kwp) });
}

/** What keeps a quote from being made, each in a sentence. */
function Gaps({ gaps }: { gaps: readonly NonNullable<LeadPageDto['sizeGap']>[] }) {
  const t = useTranslations('leadPage');
  return gaps.length === 0 ? null : (
    <ul className="flex flex-col gap-0.5">
      {gaps.map((gap) => (
        <li key={gap}>{t(`gap.${gap}`)}</li>
      ))}
    </ul>
  );
}

/**
 * The band at the top of a lead: the one thing it waits for, as the server found it, or how it
 * ended. What a reader can do about it is coloured as theirs, and what waits for somebody else as
 * others'.
 */
export function LeadBand({ lead }: { lead: LeadPageDto }) {
  const t = useTranslations('leadPage.waits');
  const board = useTranslations('leadBoard');
  const near = useNearMoment();
  const sizeWords = useSizeWords();
  const { waitsFor, can, heldOrder } = lead;
  const mine = can.log || can.write || can.quote;
  const band = (
    tone: 'you' | 'others',
    title: ReactNode,
    detail?: ReactNode,
    action?: ReactNode,
  ) => (
    <WaitBand
      tone={mine ? tone : 'others'}
      title={title}
      {...(detail === undefined ? {} : { detail })}
      {...(action === undefined ? {} : { action })}
    />
  );

  if (lead.state === 'won') return band('others', t('won'));
  if (lead.state === 'lost') {
    return band(
      'others',
      t('lost'),
      <>
        {lead.lostReason === null ? null : `${board(`lostReason.${lead.lostReason}`)}. `}
        {lead.reopenUntil === null || !can.write
          ? null
          : t('reopenUntil', { date: formatDate(new Date(lead.reopenUntil)) })}
      </>,
    );
  }
  // A quote that cannot be made though the lead is sized is said here, as nothing else says it.
  const missing = lead.readiness?.state === 'missing' ? lead.readiness.gaps : [];
  if (waitsFor === null) {
    return missing.length === 0 ? null : band('others', t('quoteBlocked'), <Gaps gaps={missing} />);
  }
  const at = waitsFor.at === null ? undefined : near(waitsFor.at);
  const quote = lead.quotes[0];
  switch (waitsFor.kind) {
    case 'owner':
      return band(
        can.assign ? 'you' : 'others',
        t('owner'),
        at === undefined ? undefined : t.rich('came', at),
      );
    case 'first_call':
      return band(
        'you',
        t(waitsFor.late ? 'firstCallLate' : 'firstCall'),
        at === undefined ? undefined : t.rich('came', at),
      );
    case 'callback_due':
      return lead.attempts > 0
        ? band(
            'you',
            t('retryDue'),
            <>
              {t('tried', { count: lead.attempts, max: lead.maxAttempts })}{' '}
              {at === undefined ? null : t.rich('wasSet', at)}
            </>,
          )
        : band('you', t('callbackDue'), at === undefined ? undefined : t.rich('wasSet', at));
    case 'call_set':
      return band('others', t('callSet'), at === undefined ? undefined : t.rich('setFor', at));
    case 'follow_up':
      return band(
        'others',
        t('followUp'),
        <>
          {lead.nurtureReason === null ? null : `${board(`nurtureReason.${lead.nurtureReason}`)}. `}
          {at === undefined ? t('followUpNone') : t.rich('followUpAt', at)}
        </>,
      );
    case 'quote_ready':
      return band(
        'you',
        t('quoteReady'),
        t('quoteReadyDetail', { size: sizeWords(lead.size) ?? '' }),
      );
    case 'sizing_missing':
      return band(
        'you',
        t('sizeMissing'),
        lead.sizeGap === null ? t('sizeMissingDetail') : <Gaps gaps={[lead.sizeGap]} />,
      );
    case 'quote_answer':
      return band(
        'others',
        t('quoteAnswer'),
        at === undefined
          ? undefined
          : t.rich('quoteUntil', { ...at, number: quote?.quoteNo ?? '' }),
      );
    case 'quote_expiring':
      return band(
        'you',
        t('quoteEnds'),
        at === undefined
          ? undefined
          : t.rich('quoteUntil', { ...at, number: quote?.quoteNo ?? '' }),
      );
    case 'order_held':
      return band(
        'others',
        t('orderHeld'),
        heldOrder === null ? undefined : (
          <>
            {t('orderHeldDetail', {
              number: heldOrder.soNo,
              amount: formatRupees(heldOrder.grandTotal),
            })}{' '}
            {at === undefined ? null : t.rich('heldSince', at)}
          </>
        ),
        heldOrder === null ? undefined : (
          <Button asChild variant="secondary">
            <Link href={orderHref(lead.entityId, heldOrder.id)}>{t('openOrder')}</Link>
          </Button>
        ),
      );
  }
}
