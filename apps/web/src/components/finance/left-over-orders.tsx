import type { ReceiptRestDto } from '@shakti/contracts';
import { PlainTable } from '@shakti/ui/plain-table';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import { formatRupees } from '../../screens/format';
import { UseLeftOver } from './money-questions';
import { OrderName } from './order-name';

/** The customer's other open orders that could take what a receipt left over, the oldest first. */
export async function LeftOverOrders({
  receipt,
  entityId,
  record,
  opensOrders,
  back,
}: {
  receipt: ReceiptRestDto;
  entityId: number;
  record: string;
  opensOrders: boolean;
  back: Route;
}) {
  const t = await getTranslations('moneyBack.use');
  const work = await getTranslations('tallyWork');
  return (
    <PlainTable
      caption={t('orders')}
      rows={receipt.orders}
      rowKey={(o) => o.orderId}
      columns={[
        {
          id: 'order',
          header: work('matched.order'),
          primary: true,
          cell: (o) => (
            <OrderName
              entityId={entityId}
              order={{ id: o.orderId, soNo: o.soNo }}
              opens={opensOrders}
            />
          ),
        },
        {
          id: 'payment',
          header: work('find.payment'),
          cell: (o) => o.payment?.label ?? work('find.noPayment'),
        },
        {
          id: 'owed',
          header: work('find.owes'),
          align: 'end',
          numeric: true,
          cell: (o) => <span className="font-semibold">{formatRupees(o.owed)}</span>,
        },
      ]}
      actions={{
        label: t('open'),
        cell: (o) => (
          <UseLeftOver
            input={{
              entityId,
              voucherId: receipt.voucherId,
              linkId: receipt.linkId,
              orderId: o.orderId,
              seen: { left: receipt.left, owed: o.owed },
            }}
            record={record}
            from={receipt.soNo}
            order={o.soNo}
            to={back}
          />
        ),
      }}
    />
  );
}
