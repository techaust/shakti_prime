import type { ExpenseReimbursementRunDto } from '@shakti/contracts';
import { PlainTable } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import { monthOfDay } from '../../screens/expense-approval';
import { formatCount, formatRupees } from '../../screens/format';
import { Day } from './day';
import { DownloadPayments } from './month-payments';

/** The months whose claims were paid, the newest first, each with its file for the bank. */
export async function MonthsPaid({
  runs,
  nameOf,
}: {
  runs: readonly ExpenseReimbursementRunDto[];
  nameOf: (month: string) => string;
}) {
  const t = await getTranslations('expenseClaims.pay.paid');
  return (
    <PlainTable
      caption={t('title')}
      rows={runs}
      rowKey={(row) => row.id}
      columns={[
        {
          id: 'month',
          header: t('month'),
          primary: true,
          cell: (row) => <span className="font-semibold">{nameOf(monthOfDay(row.monthEnd))}</span>,
        },
        {
          id: 'claims',
          header: t('claims'),
          align: 'end',
          numeric: true,
          cell: (row) => formatCount(row.claimCount),
        },
        {
          id: 'total',
          header: t('total'),
          align: 'end',
          numeric: true,
          cell: (row) => formatRupees(row.total),
        },
        { id: 'on', header: t('on'), cell: (row) => <Day value={row.createdAt} /> },
      ]}
      actions={{
        label: t('file'),
        cell: (row) => (
          <DownloadPayments
            onRow
            run={row}
            month={nameOf(monthOfDay(row.monthEnd))}
            fileMonth={monthOfDay(row.monthEnd)}
          />
        ),
      }}
    />
  );
}
