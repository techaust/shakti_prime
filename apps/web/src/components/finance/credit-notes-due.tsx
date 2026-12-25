import type { CreditNoteDueRowDto } from '@shakti/contracts';
import { PlainTable } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import { formatRupees } from '../../screens/format';
import { istDay } from '../../screens/ist';
import { Day } from './day';
import { NeverInvoiced } from './never-invoiced';
import { OrderName } from './order-name';

/**
 * The credit notes to write in Tally, the longest waiting first: for goods that came back and were
 * credited, and for the sale of an order cancelled since. A line goes once the note is matched with its
 * order, or once Accounts say that the goods were never invoiced.
 */
export async function CreditNotesDue({
  rows,
  entityId,
  opensOrders,
}: {
  rows: readonly CreditNoteDueRowDto[];
  entityId: number;
  opensOrders: boolean;
}) {
  const [t, work] = await Promise.all([
    getTranslations('creditNotes'),
    getTranslations('tallyWork'),
  ]);
  return (
    <PlainTable
      caption={t('caption')}
      rows={rows}
      rowKey={(r) => r.creditedId ?? r.orderId}
      columns={[
        {
          id: 'customer',
          header: t('columns.customer'),
          primary: true,
          cell: (r) => (
            <span className="flex min-w-0 flex-col">
              <span className="font-semibold">{r.customerName ?? work('find.hidden')}</span>
              <span className="text-text-muted text-body-dense font-normal">
                <OrderName
                  entityId={entityId}
                  order={{ id: r.orderId, soNo: r.soNo }}
                  opens={opensOrders}
                />
              </span>
            </span>
          ),
        },
        {
          id: 'why',
          header: t('columns.why'),
          cell: (r) => (
            <span className="flex min-w-0 flex-col">
              <span>{t(r.creditedId === null ? 'why.cancelled' : 'why.cameBack')}</span>
              {r.invoiced ? null : (
                <span className="text-text-muted text-body-dense">{t('why.noInvoice')}</span>
              )}
            </span>
          ),
        },
        {
          id: 'since',
          header: t('columns.since'),
          cell: (r) => <Day value={istDay(new Date(r.since))} />,
        },
        {
          id: 'amount',
          header: t('columns.amount'),
          align: 'end',
          numeric: true,
          cell: (r) => <span className="font-semibold">{formatRupees(r.amount)}</span>,
        },
      ]}
      actions={{
        label: t('columns.action'),
        // A cancelled order still has its sale in Tally, so its credit note has to come.
        cell: (r) =>
          r.creditedId === null ? null : (
            <NeverInvoiced
              entityId={entityId}
              creditedId={r.creditedId}
              soNo={r.soNo}
              amount={r.amount}
            />
          ),
      }}
    />
  );
}
