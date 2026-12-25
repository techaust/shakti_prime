import type { PaymentReminderDto } from '@shakti/contracts';
import { PlainTable } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import { formatDate, formatRupees } from '../../screens/format';

/**
 * The order's payment reminders (docs/03-roadmap-appendix/phase5.md §7.2, PRD FIN-04): each
 * reminder the platform queued for the customer on WhatsApp for a payment still due, newest
 * first, by the day it was queued, with the step it was (on the due date, then days after it),
 * the amount it asked for and whether it carried the company's UPI link and QR code. The
 * messaging worker may still hold a queued reminder back (a STOP meanwhile), so the panel never
 * says one was delivered. Shown under the Payments tab to whoever reads the order's payments; a
 * reminder only invites payment, so nothing here records one.
 */
export async function OrderRemindersPanel({ reminders }: { reminders: PaymentReminderDto[] }) {
  const t = await getTranslations('collections.reminders');
  return (
    <section aria-labelledby="order-reminders" className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="order-reminders" className="text-h3">
          {t('heading')}
        </h2>
        <p className="text-text-muted">{t('intro')}</p>
      </div>
      {reminders.length === 0 ? (
        <p className="text-text-muted">{t('empty')}</p>
      ) : (
        <PlainTable
          caption={t('caption')}
          columns={[
            {
              id: 'queuedOn',
              header: t('columns.queuedOn'),
              primary: true,
              cell: (r) => <span className="tabular-nums">{formatDate(r.remindedOn)}</span>,
            },
            { id: 'payment', header: t('columns.payment'), cell: (r) => r.label },
            {
              id: 'when',
              header: t('columns.when'),
              cell: (r) => t('when', { days: r.daysAfterDue }),
            },
            {
              id: 'amount',
              header: t('columns.amount'),
              numeric: true,
              align: 'end',
              cell: (r) => formatRupees(r.amountDue),
            },
            {
              id: 'upi',
              header: t('columns.upi'),
              cell: (r) => (r.withUpi ? t('upi.yes') : t('upi.no')),
            },
          ]}
          rows={reminders}
          rowKey={(r) => r.id}
        />
      )}
    </section>
  );
}
