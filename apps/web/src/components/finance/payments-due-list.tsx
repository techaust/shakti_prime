import type { CustomerReachDto, PaymentsDueRowDto, PaymentsDueSumDto } from '@shakti/contracts';
import { PlainTable } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatCount, formatRupees } from '../../screens/format';
import { customerDuesHref, type PaymentsDuePlace } from '../../screens/payments-due';
import { CallButton } from './call-button';
import { dayValues } from './day';

/**
 * The customers of a tab of Payments due: who owes, how late their oldest payment is, when they
 * were last reminded and how much, with Call on the row where the reader may see the number, or why
 * there is none. The
 * last line adds up the whole tab, shown or not.
 */
export async function PaymentsDueList({
  rows,
  sum,
  company,
  place,
  reach,
}: {
  rows: readonly PaymentsDueRowDto[];
  sum: PaymentsDueSumDto;
  company: string | undefined;
  place: PaymentsDuePlace;
  /** The number to ring, or why there is none, by customer. */
  reach: ReadonlyMap<string, Pick<CustomerReachDto, 'phone' | 'noCall'>>;
}) {
  const t = await getTranslations('paymentsDue');
  const kinds = await getTranslations('leads.accountType');
  const nameOf = (row: PaymentsDueRowDto) => row.name ?? t('hidden');
  return (
    <PlainTable
      caption={t(`caption.${place.view}`)}
      rows={rows}
      rowKey={(row) => row.accountId}
      columns={[
        {
          id: 'customer',
          header: t('columns.customer'),
          primary: true,
          cell: (row) => {
            const about = [row.village, row.type === null ? null : kinds(row.type)].filter(
              (part) => part !== null,
            );
            return (
              <span className="flex min-w-0 flex-col">
                <Link
                  href={customerDuesHref(company, row.accountId, place)}
                  className="font-semibold hover:underline"
                >
                  {nameOf(row)}
                </Link>
                {about.length === 0 ? null : (
                  <span className="text-text-muted text-body-dense font-normal">
                    {about.join(', ')}
                  </span>
                )}
              </span>
            );
          },
        },
        {
          id: 'late',
          header: t('columns.late'),
          cell: (row) => (
            <span className="flex flex-col">
              {row.daysLate > 0 ? (
                <span className="text-danger font-semibold tabular-nums">
                  {t('days', { count: row.daysLate })}
                </span>
              ) : (
                <span>{t('notLate')}</span>
              )}
              <span className="text-text-muted text-body-dense">
                {row.order?.soNo ?? t('orders', { count: row.orders })}
              </span>
            </span>
          ),
        },
        {
          id: 'reminders',
          header: t('columns.reminders'),
          cell: (row) => (
            <span className="text-text-muted">
              {row.lastReminderOn === null
                ? t('neverReminded')
                : t.rich('lastReminder', dayValues(row.lastReminderOn))}
            </span>
          ),
        },
        {
          id: 'owes',
          header: t('columns.owes'),
          align: 'end',
          numeric: true,
          cell: (row) => <span className="font-semibold">{formatRupees(row.owed)}</span>,
        },
      ]}
      {...([...reach.values()].every(({ phone, noCall }) => phone === null && noCall === null)
        ? {}
        : {
            actions: {
              label: t('columns.call'),
              cell: (row: PaymentsDueRowDto) => {
                const { phone = null, noCall = null } = reach.get(row.accountId) ?? {};
                if (phone !== null) return <CallButton e164={phone.e164} name={nameOf(row)} />;
                return noCall === null ? null : (
                  <span className="text-text-muted text-body-dense">{t(`noCall.${noCall}`)}</span>
                );
              },
            },
          })}
      foot={{
        label: t('total', { count: sum.customers, shown: formatCount(sum.customers) }),
        values: { owes: formatRupees(sum.owed) },
      }}
    />
  );
}
