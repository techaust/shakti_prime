import type { ReconCandidateDto, ReconOrderDto, ReconQueueItemDto } from '@shakti/contracts';
import { PlainTable } from '@shakti/ui/plain-table';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import { formatRupees } from '../../screens/format';
import { OrderName } from './order-name';
import { recordWords } from './tally-record';
import { MatchRecord } from './tally-record-questions';

/** An order a record may be matched to, from any of the three ways it was found. */
export interface OrderToChoose {
  key: string;
  refType: ReconCandidateDto['refType'];
  refId: string;
  order: { id: string; soNo: string };
  customerName: string | null;
  village: string | null;
  owed: string;
  /** The payment a receipt pays first. */
  payment: ReconOrderDto['payment'];
  /** It owes exactly the record's sum. */
  exact: boolean;
  /** How it came to be suggested; none for one that was searched for. */
  method: ReconCandidateDto['method'] | undefined;
}

export const orderToChoose = (
  order: ReconOrderDto & { difference?: string },
): OrderToChoose => ({
  key: order.orderId,
  refType: 'sales_order',
  refId: order.orderId,
  order: { id: order.orderId, soNo: order.soNo },
  customerName: order.customerName,
  village: order.village,
  owed: order.owed,
  payment: order.payment,
  exact: order.difference === '0.00',
  method: undefined,
});

export const candidateToChoose = (candidate: ReconCandidateDto): OrderToChoose => ({
  key: `${candidate.refType}:${candidate.refId}`,
  refType: candidate.refType,
  refId: candidate.refId,
  order: { id: candidate.orderId, soNo: candidate.soNo },
  customerName: candidate.customerName,
  village: null,
  owed: candidate.owed,
  payment: null,
  exact: false,
  method: candidate.method,
});

/** Orders with what each still owes, to match one record to one of them. */
export async function OrdersToChoose({
  caption,
  voucher,
  orders,
  opensOrders,
  back,
}: {
  caption: string;
  voucher: ReconQueueItemDto;
  orders: readonly OrderToChoose[];
  opensOrders: boolean;
  /** Where a match leads: the records still to match. */
  back: Route;
}) {
  const t = await getTranslations('tallyWork');
  const words = await recordWords();
  const suggested = orders.some((o) => o.method !== undefined);
  return (
    <PlainTable
      caption={caption}
      rows={orders}
      rowKey={(o) => o.key}
      columns={[
        {
          id: 'customer',
          header: t('find.customer'),
          primary: true,
          cell: (o) => (
            <span className="flex min-w-0 flex-col">
              <span className="font-semibold">{o.customerName ?? t('find.hidden')}</span>
              <span className="text-text-muted text-body-dense font-normal">
                <OrderName entityId={voucher.entityId} order={o.order} opens={opensOrders} />
                {o.village === null ? null : `, ${o.village}`}
              </span>
            </span>
          ),
        },
        suggested
          ? {
              id: 'why',
              header: t('find.why'),
              cell: (o) => (o.method === undefined ? null : t(`method.${o.method}`)),
            }
          : {
              id: 'payment',
              header: t('find.payment'),
              cell: (o) =>
                o.payment === null ? (
                  <span className="text-text-muted">{t('find.noPayment')}</span>
                ) : (
                  <span className="flex flex-col">
                    {o.payment.label}
                    <span className="text-text-muted text-body-dense tabular-nums">
                      {formatRupees(o.payment.owed)}
                    </span>
                  </span>
                ),
            },
        {
          id: 'owed',
          header: t('find.owes'),
          align: 'end',
          numeric: true,
          cell: (o) => (
            <span className="flex flex-col items-end">
              <span className="font-semibold">{formatRupees(o.owed)}</span>
              {o.exact ? (
                <span className="text-success text-body-dense">{t('find.exact')}</span>
              ) : null}
            </span>
          ),
        },
      ]}
      actions={{
        label: t('match.open'),
        cell: (o) => (
          <MatchRecord
            input={{
              entityId: voucher.entityId,
              voucherId: voucher.voucherId,
              refType: o.refType,
              refId: o.refId,
            }}
            to={back}
            {...words.match(voucher, { soNo: o.order.soNo, customerName: o.customerName })}
          />
        ),
      }}
    />
  );
}
