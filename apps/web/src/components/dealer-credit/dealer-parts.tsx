import type { DealerCreditHistoryDto, DealerStandingDto } from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { LimitBar } from '@shakti/ui/limit-bar';
import { NoticeBand } from '@shakti/ui/notice-band';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { EARLIER_SHOWN, earlierFigures } from '../../screens/dealer-credit';
import { formatDate, formatRupees } from '../../screens/format';
import { orderHref } from '../../screens/orders';

/** The orders that wait on the dealer's credit; each is released, or not, on its own page. */
export function HeldOrders({ dealer }: { dealer: DealerStandingDto }) {
  const t = useTranslations('dealerCredit.one');
  const [only, ...others] = dealer.held;
  if (only === undefined) return null;
  if (others.length === 0) {
    return (
      <WaitBand
        tone="others"
        title={t(only.reason === null ? 'ready' : 'held', {
          order: only.orderNo,
          amount: formatRupees(only.total),
        })}
        detail={t(`heldWhy.${only.reason ?? 'none'}`)}
        action={
          <Button asChild variant="secondary">
            <Link href={orderHref(dealer.entityId, only.orderId)}>{t('openOrder')}</Link>
          </Button>
        }
      />
    );
  }
  return (
    <WaitBand
      tone="others"
      title={t(dealer.readyOrders === dealer.heldOrders ? 'readyMany' : 'heldMany', {
        count: dealer.heldOrders,
      })}
      detail={
        <ul className="flex flex-col gap-1">
          {dealer.held.map((order) => (
            <li key={order.orderId}>
              <Link
                href={orderHref(dealer.entityId, order.orderId)}
                aria-label={t('openOrderNo', { order: order.orderNo })}
                className="max-md:min-h-control-phone inline-flex items-center underline underline-offset-4"
              >
                {t(order.reason === null ? 'readySince' : 'heldSince', {
                  order: order.orderNo,
                  amount: formatRupees(order.total),
                  date: formatDate(order.heldAt),
                })}
              </Link>
            </li>
          ))}
        </ul>
      }
    />
  );
}

/** What is owed and ordered against the limit. The words say all of it; the bar only shows it. */
export function LimitUse({ dealer }: { dealer: DealerStandingDto }) {
  const t = useTranslations('dealerCredit.one');
  const from = useTranslations('dealerCredit.from');
  const { creditLimit, outstanding, confirmedUnpaid, exposure, left, overBy } = dealer;
  return (
    <Section title={t('used')}>
      {creditLimit === null ? (
        <NoticeBand tone="plain" title={t('noLimitTitle')} detail={t('noLimitDetail')} />
      ) : (
        <div className="flex flex-col gap-2">
          <LimitBar
            label={t('owedAndOrdered')}
            text={t('of', { amount: formatRupees(exposure), limit: formatRupees(creditLimit) })}
            value={[
              {
                id: 'owes',
                name: t('owes'),
                value: Number(outstanding ?? 0),
                text: outstanding === null ? from('none') : formatRupees(outstanding),
              },
              {
                id: 'ordered',
                name: t('ordered'),
                value: Number(confirmedUnpaid),
                text: formatRupees(confirmedUnpaid),
              },
            ]}
            limit={Number(creditLimit)}
            overText={overBy === null ? null : t('overBy', { amount: formatRupees(overBy) })}
          />
          {left === null ? null : <p>{t('leftWords', { amount: formatRupees(left) })}</p>}
        </div>
      )}
    </Section>
  );
}

/** A day stays whole: a line may otherwise end at its dashes. */
const wholeDay = (date: ReactNode) => <span className="whitespace-nowrap">{date}</span>;

/** The dealer's figures at the side: what is left, the terms, and where what they owe comes from. */
export function CreditFacts({ dealer }: { dealer: DealerStandingDto }) {
  const t = useTranslations('dealerCredit');
  const { asOf } = dealer;
  const figure =
    asOf === null
      ? t('from.none')
      : dealer.fromTally
        ? t('one.fromTally', { date: formatDate(asOf) })
        : dealer.enteredByName === null
          ? t('one.fromHandNoName', { date: formatDate(asOf) })
          : t.rich('one.fromHand', {
              name: dealer.enteredByName,
              day: wholeDay,
              date: formatDate(asOf),
            });
  const amount = dealer.overBy ?? dealer.left;
  return (
    <div className="border-border flex flex-col gap-3 rounded-lg border p-4">
      {amount === null ? null : (
        <div>
          <p className="text-text-muted">{t(dealer.overBy === null ? 'one.left' : 'one.over')}</p>
          <p
            className={`text-h1 tabular-nums ${dealer.overBy === null ? '' : 'text-danger'}`.trim()}
          >
            {formatRupees(amount)}
          </p>
        </div>
      )}
      <Facts
        items={[
          {
            id: 'limit',
            label: t('one.limit'),
            numeric: true,
            value: dealer.creditLimit === null ? t('notSet') : formatRupees(dealer.creditLimit),
          },
          {
            id: 'owes',
            label: t('one.owes'),
            numeric: true,
            value: dealer.outstanding === null ? t('from.none') : formatRupees(dealer.outstanding),
          },
          {
            id: 'ordered',
            label: t('one.ordered'),
            numeric: true,
            value: formatRupees(dealer.confirmedUnpaid),
          },
          {
            id: 'days',
            label: t('one.days'),
            value:
              dealer.creditDays === null
                ? t('notSet')
                : t('one.daysCount', { count: dealer.creditDays }),
          },
          { id: 'figure', label: t('one.figure'), value: figure },
        ]}
      />
    </div>
  );
}

/** The oldest invoice still unpaid, how old it is and by how much it is late. */
export function OldestInvoice({ dealer }: { dealer: DealerStandingDto }) {
  const t = useTranslations('dealerCredit.one');
  const { oldestUnpaidInvoiceNo, oldestUnpaidInvoiceDate, oldestUnpaidAgeDays, lateDays } = dealer;
  return (
    <Section title={t('invoice')}>
      {oldestUnpaidInvoiceNo === null ? (
        <p className="text-text-muted">{t('noInvoice')}</p>
      ) : (
        <Facts
          items={[
            { id: 'no', label: t('invoiceNo'), value: oldestUnpaidInvoiceNo },
            ...(oldestUnpaidInvoiceDate === null
              ? []
              : [
                  {
                    id: 'date',
                    label: t('invoiceDate'),
                    value: formatDate(oldestUnpaidInvoiceDate),
                  },
                ]),
            ...(oldestUnpaidAgeDays === null
              ? []
              : [
                  {
                    id: 'age',
                    label: t('age'),
                    value: t('daysCount', { count: oldestUnpaidAgeDays }),
                  },
                ]),
            ...(lateDays === null
              ? []
              : [
                  {
                    id: 'late',
                    label: t('late'),
                    value: (
                      <span className="text-danger">{t('daysCount', { count: lateDays })}</span>
                    ),
                  },
                ]),
          ]}
        />
      )}
    </Section>
  );
}

/** The limits and the dues that were entered, newest first; Tally's own past is not kept. */
export function EarlierFigures({
  history,
  fromTally,
}: {
  history: DealerCreditHistoryDto;
  fromTally: boolean;
}) {
  const t = useTranslations('dealerCredit');
  const story = earlierFigures(history);
  const full = [history.terms, history.outstanding].some((all) => all.length >= EARLIER_SHOWN);
  return (
    <Section title={t('one.earlier')} {...(fromTally ? { note: t('one.earlierTally') } : {})}>
      {story.length === 0 ? (
        <EmptyState message={t('one.earlierNone')} />
      ) : (
        <PlainTable
          caption={t('one.earlierCaption')}
          rows={story}
          rowKey={({ entry }) => entry.id}
          columns={[
            {
              id: 'figure',
              header: t('one.figureColumn'),
              primary: true,
              cell: (row) =>
                row.kind === 'terms' ? (
                  <span className="block md:min-w-64">
                    {t('one.termsLine', {
                      limit:
                        row.entry.creditLimit === null
                          ? t('notSet')
                          : formatRupees(row.entry.creditLimit),
                      days:
                        row.entry.creditDays === null
                          ? t('one.noDays')
                          : t('one.daysLine', { count: row.entry.creditDays }),
                    })}
                  </span>
                ) : (
                  <>
                    <span className="block md:min-w-64">
                      {t('one.duesLine', {
                        amount: formatRupees(row.entry.outstanding),
                        date: formatDate(row.entry.asOf),
                      })}
                    </span>
                    {row.entry.oldestUnpaidInvoiceNo === null ? null : (
                      <span className="text-text-muted text-body-dense block font-normal">
                        {t.rich('one.duesInvoice', {
                          invoice: row.entry.oldestUnpaidInvoiceNo,
                          day: wholeDay,
                          date: formatDate(row.entry.oldestUnpaidInvoiceDate ?? row.entry.asOf),
                        })}
                      </span>
                    )}
                  </>
                ),
            },
            {
              id: 'entered',
              header: t('one.entered'),
              cell: ({ entry }) => (
                <time dateTime={entry.enteredAt} className="whitespace-nowrap">
                  {formatDate(entry.enteredAt)}
                </time>
              ),
            },
            { id: 'by', header: t('one.by'), cell: ({ entry }) => entry.enteredByName ?? '' },
          ]}
        />
      )}
      {full ? <p className="text-text-muted text-body-dense">{t('one.earlierMost')}</p> : null}
    </Section>
  );
}
