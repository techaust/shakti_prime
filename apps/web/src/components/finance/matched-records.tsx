import type { LinkedVoucherDto } from '@shakti/contracts';
import { PlainTable } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import { formatRupees } from '../../screens/format';
import { istDay } from '../../screens/ist';
import { dayValues } from './day';
import { OrderName } from './order-name';
import { RecordCell, recordWords } from './tally-record';
import { UndoMatch } from './tally-record-questions';

/** The records matched to an order, the newest match first, each to be undone under its More. */
export async function MatchedRecords({
  rows,
  opensOrders,
}: {
  rows: readonly LinkedVoucherDto[];
  opensOrders: boolean;
}) {
  const t = await getTranslations('tallyWork');
  const words = await recordWords();
  return (
    <PlainTable
      caption={t('matched.caption')}
      rows={rows}
      rowKey={(v) => v.linkId}
      columns={[
        {
          id: 'record',
          header: t('columns.record'),
          primary: true,
          cell: (v) => <RecordCell record={v} />,
        },
        {
          id: 'amount',
          header: t('columns.amount'),
          align: 'end',
          numeric: true,
          cell: (v) => (
            <span className="flex flex-col">
              {formatRupees(v.amount)}
              {v.type === 'receipt' && v.applied !== v.amount ? (
                <span className="text-text-muted text-body-dense">
                  {t('matched.used', { applied: formatRupees(v.applied) })}
                </span>
              ) : null}
            </span>
          ),
        },
        {
          id: 'order',
          header: t('matched.order'),
          cell: (v) => (
            <OrderName
              entityId={v.entityId}
              order={{ id: v.orderId, soNo: v.soNo }}
              opens={opensOrders}
            />
          ),
        },
        {
          id: 'how',
          header: t('matched.how'),
          cell: (v) => (
            <span className="flex flex-col">
              {t(`method.${v.method}`)}
              <span className="text-text-muted text-body-dense">
                {t.rich('matched.on', dayValues(istDay(new Date(v.linkedAt))))}
              </span>
            </span>
          ),
        },
      ]}
      actions={{
        label: t('matched.more'),
        cell: (v) => (
          <UndoMatch
            input={{ entityId: v.entityId, voucherId: v.voucherId, linkId: v.linkId }}
            {...words.undo(v)}
          />
        ),
      }}
    />
  );
}
