import type { OrderGoodsCreditedDto } from '@shakti/contracts';
import { getTranslations } from 'next-intl/server';
import { formatDateTime, formatRupees } from '../../screens/format';
import { istDay } from '../../screens/ist';
import { dayValues } from './day';
import { NeverInvoiced } from './never-invoiced';

/**
 * The credit notes this order still waits for, and what Accounts said was never invoiced, with who
 * and when. Nothing stands here on an order whose goods all stayed with the customer.
 */
export async function OrderGoodsCredited({
  goods,
  entityId,
  soNo,
}: {
  goods: OrderGoodsCreditedDto;
  entityId: number;
  soNo: string;
}) {
  if (goods.due.length === 0 && goods.neverInvoiced.length === 0) return null;
  const t = await getTranslations('creditNotes');
  const back = await getTranslations('moneyBack.order');
  return (
    <section
      aria-labelledby="order-goods-credited"
      className="border-border bg-surface flex min-w-0 flex-col gap-3 rounded-lg border p-4"
    >
      <h2 id="order-goods-credited" className="text-h3">
        {t('order.heading')}
      </h2>
      {goods.due.length === 0 ? null : (
        <ul aria-label={t('order.waiting')} className="divide-border flex flex-col divide-y">
          {goods.due.map((d) => (
            <li
              key={d.creditedId ?? 'cancelled'}
              className="flex flex-wrap items-center justify-between gap-2 py-2"
            >
              <span className="flex min-w-0 flex-col">
                <span className="font-medium">
                  {t.rich(d.creditedId === null ? 'order.dueCancelled' : 'order.due', {
                    amount: formatRupees(d.amount),
                    ...dayValues(istDay(new Date(d.since))),
                  })}
                </span>
                <span className="text-text-muted text-body-dense">
                  {t(d.invoiced ? 'order.dueNote' : 'why.noInvoice')}
                </span>
              </span>
              {goods.canAnswer && d.creditedId !== null ? (
                <NeverInvoiced
                  entityId={entityId}
                  creditedId={d.creditedId}
                  soNo={soNo}
                  amount={d.amount}
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {goods.neverInvoiced.length === 0 ? null : (
        <ul aria-label={t('order.neverInvoiced')} className="divide-border flex flex-col divide-y">
          {goods.neverInvoiced.map((n) => (
            <li key={n.id} className="flex min-w-0 flex-col py-2">
              <span className="font-medium break-words">
                {t('order.never', { amount: formatRupees(n.amount), why: n.note })}
              </span>
              <span className="text-text-muted text-body-dense">
                {back('by', { name: n.byName ?? back('someone'), when: formatDateTime(n.at) })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
