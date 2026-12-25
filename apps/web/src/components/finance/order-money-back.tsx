import type { OrderMoneyDto } from '@shakti/contracts';
import { getTranslations } from 'next-intl/server';
import { formatDateTime, formatRupees } from '../../screens/format';
import { istDay } from '../../screens/ist';
import { dayValues } from './day';
import { SettleMoney, TakeSettlementBack } from './money-questions';

/**
 * What a customer is to be given back of this order, since when, and what Accounts recorded as
 * settled, each with who and when. Nothing stands here on an order that never owed any back.
 */
export async function OrderMoneyBack({
  money,
  entityId,
  soNo,
  customer,
}: {
  money: OrderMoneyDto;
  entityId: number;
  soNo: string;
  customer: string;
}) {
  if (Number(money.owed) === 0 && money.settlements.length === 0) return null;
  const t = await getTranslations('moneyBack');
  const owed = Number(money.owed);
  return (
    <section
      aria-labelledby="order-money-back"
      className="border-border bg-surface flex min-w-0 flex-col gap-3 rounded-lg border p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="order-money-back" className="text-h3">
          {t('caption')}
        </h2>
        {money.canSettle && owed > 0 ? (
          <SettleMoney
            entityId={entityId}
            orderId={money.orderId}
            soNo={soNo}
            customer={customer}
            owed={money.owed}
          />
        ) : null}
      </div>
      <p>
        {owed === 0
          ? t('order.nothing')
          : owed < 0
            ? t('order.tooMuch', { sum: formatRupees(money.owed.slice(1)) })
            : money.since === null
              ? t('order.owed', { owed: formatRupees(money.owed) })
              : t.rich('order.owedSince', {
                  owed: formatRupees(money.owed),
                  ...dayValues(istDay(new Date(money.since))),
                })}
      </p>
      {money.settlements.length === 0 ? null : (
        <ul aria-label={t('order.settlements')} className="divide-border flex flex-col divide-y">
          {money.settlements.map((s) => (
            <li key={s.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
              <span className="flex min-w-0 flex-col">
                <span className={s.takenBack === null ? 'font-medium' : 'text-text-muted'}>
                  <span className="tabular-nums">{formatRupees(s.amount)}</span>
                  {', '}
                  <span className="break-words">{s.note}</span>
                </span>
                <span className="text-text-muted text-body-dense">
                  {t('order.by', {
                    name: s.byName ?? t('order.someone'),
                    when: formatDateTime(s.at),
                  })}
                </span>
                {s.takenBack === null ? null : (
                  <span className="text-text-muted text-body-dense break-words">
                    {t('order.takenBack', {
                      name: s.takenBack.byName ?? t('order.someone'),
                      when: formatDateTime(s.takenBack.at),
                      why: s.takenBack.note,
                    })}
                  </span>
                )}
              </span>
              {money.canSettle && s.takenBack === null ? (
                <TakeSettlementBack entityId={entityId} settlementId={s.id} amount={s.amount} />
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
