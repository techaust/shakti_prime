import type { MoneyToGiveBackRowDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatRupees } from '../../screens/format';
import { istDay } from '../../screens/ist';
import { leftOverHref } from '../../screens/tally-work';
import { Day } from './day';
import { SettleMoney } from './money-questions';
import { OrderName } from './order-name';
import { recordWords } from './tally-record';

/**
 * The orders whose customer paid what no order has a use for, the longest waiting first: who, how
 * much and since when. Accounts record how each was settled, or use what a receipt left over for
 * another order of the customer.
 */
export async function MoneyToGiveBack({
  rows,
  entityId,
  company,
  opensOrders,
}: {
  rows: readonly MoneyToGiveBackRowDto[];
  entityId: number;
  /** The company as the address holds it. */
  company: string | undefined;
  opensOrders: boolean;
}) {
  const [t, work, { nameOf }] = await Promise.all([
    getTranslations('moneyBack'),
    getTranslations('tallyWork'),
    recordWords(),
  ]);
  return (
    <PlainTable
      caption={t('caption')}
      rows={rows}
      rowKey={(r) => r.orderId}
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
          cell: (r) =>
            t(
              Number(r.owed) < 0
                ? 'why.settledTooMuch'
                : r.orderState === 'cancelled'
                  ? 'why.cancelled'
                  : 'why.paidMore',
            ),
        },
        {
          id: 'since',
          header: t('columns.since'),
          cell: (r) => (r.since === null ? null : <Day value={istDay(new Date(r.since))} />),
        },
        {
          id: 'owed',
          header: t('columns.owed'),
          align: 'end',
          numeric: true,
          cell: (r) => <span className="font-semibold">{formatRupees(r.owed)}</span>,
        },
      ]}
      actions={{
        label: t('columns.action'),
        cell: (r) =>
          Number(r.owed) < 0 ? null : (
            <span className="flex flex-wrap items-center gap-2">
              <SettleMoney
                entityId={entityId}
                orderId={r.orderId}
                soNo={r.soNo}
                customer={r.customerName ?? work('customerHidden')}
                owed={r.owed}
              />
              {r.rests.map((rest) => (
                <Button key={rest.linkId} asChild size="sm" variant="secondary">
                  <Link
                    href={leftOverHref(company, rest.voucherId)}
                    prefetch={false}
                    aria-label={t('useFor', {
                      record: nameOf({ type: 'receipt', voucherNo: rest.voucherNo }),
                    })}
                  >
                    {t('useOther')}
                  </Link>
                </Button>
              ))}
            </span>
          ),
      }}
    />
  );
}
