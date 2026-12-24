import type {
  IncentiveMonthSummaryDto,
  IncentivePayeeKind,
  IncentivePayeeWaitDto,
} from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { Figure, Figures } from '@shakti/ui/figure';
import { PlainTable } from '@shakti/ui/plain-table';
import { WaitBand } from '@shakti/ui/wait-band';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { monthName } from '../../screens/calendar-days';
import { formatDate, formatRupees } from '../../screens/format';
import { isNothing, rupeesApart, rupeesTogether } from '../../screens/incentives';

// A month's incentives of a company (docs/runs/phase7/vs-people.md point 19): what waits, what it
// came to, and who earned it.

/** The month waits to be confirmed, and what that pays out. */
export async function MonthWaits({
  summary: { month, onConfirm },
  confirms,
}: {
  summary: IncentiveMonthSummaryDto;
  /** The reader may confirm it. */
  confirms: boolean;
}) {
  const t = await getTranslations('incentiveMonth');
  const words = { people: onConfirm.people, amount: formatRupees(onConfirm.amount) };
  return confirms ? (
    <WaitBand
      tone="you"
      title={t('waitsYou', { month: monthName(month) })}
      detail={t('waitsNote', words)}
    />
  ) : (
    <WaitBand
      tone="others"
      title={t('waitsHr', { month: monthName(month) })}
      detail={t('waitsHrNote', words)}
      who={t('waitsWho')}
    />
  );
}

/** What the month came to: earned beside the month before, released and still waiting. */
export async function MonthFigures({ summary }: { summary: IncentiveMonthSummaryDto }) {
  const t = await getTranslations('incentiveMonth');
  const { totals, before, confirmed, onConfirm } = summary;
  const { went, by } = rupeesApart(totals.earned, before?.totals.earned ?? totals.earned);
  const forMonth = !confirmed && !isNothing(onConfirm.amount);
  const forOrders = !isNothing(rupeesApart(totals.waiting, onConfirm.amount).by);
  return (
    <Figures>
      <Figure
        label={t('earned')}
        value={formatRupees(totals.earned)}
        comparison={{
          text:
            before === null
              ? t('inMonth', { month: monthName(summary.month) })
              : went === undefined
                ? t('sameAs', { month: monthName(before.month) })
                : t(went === 'up' ? 'moreThan' : 'lessThan', {
                    amount: formatRupees(by),
                    month: monthName(before.month),
                  }),
          sense: 'same',
          ...(went === undefined ? {} : { went }),
        }}
      />
      <Figure
        label={t('released')}
        value={formatRupees(totals.released)}
        comparison={{ text: t(confirmed ? 'releasedConfirmed' : 'releasedNot'), sense: 'same' }}
      />
      <Figure
        label={t('waiting')}
        value={formatRupees(totals.waiting)}
        comparison={{
          text: isNothing(totals.waiting)
            ? t('waitingNone')
            : !forMonth
              ? t('waitingCustomers')
              : forOrders
                ? t('waitingBoth', { amount: formatRupees(onConfirm.amount) })
                : t('waitingMonth'),
          sense: 'same',
        }}
      />
      {isNothing(totals.withdrawn) ? null : (
        <Figure
          label={t('withdrawn')}
          value={formatRupees(totals.withdrawn)}
          comparison={{ text: t('withdrawnNote'), sense: 'worse' }}
        />
      )}
    </Figures>
  );
}

/** Who earned in the month, by name, and what each one's waiting money waits for. */
export async function MonthPayees({
  month,
  kind,
  rows,
  whole,
  confirms,
  hrefOf,
}: {
  month: string;
  kind: IncentivePayeeKind;
  rows: readonly IncentivePayeeWaitDto[];
  /** Everybody of the month stands in the list, so that it can be added up. */
  whole: boolean;
  confirms: boolean;
  hrefOf: (id: string) => Route;
}) {
  const t = await getTranslations('incentiveMonth');
  const nothing = <span className="text-text-muted">{t('nothing')}</span>;
  const waits = ({ waitsFor: { month: forMonth, orders, settled } }: IncentivePayeeWaitDto) =>
    !forMonth && orders + settled === 0 ? (
      nothing
    ) : (
      <span className="flex flex-wrap gap-1.5">
        {forMonth ? (
          <StatusBadge tone="warning">{t(confirms ? 'forYou' : 'forHr')}</StatusBadge>
        ) : null}
        {orders > 0 ? (
          <StatusBadge tone="info">{t('forOrders', { count: orders })}</StatusBadge>
        ) : null}
        {settled > 0 ? (
          <StatusBadge tone="danger">{t('forSettled', { count: settled })}</StatusBadge>
        ) : null}
      </span>
    );
  const together = (of: 'earned' | 'released' | 'waiting') =>
    formatRupees(rupeesTogether(rows.map((r) => r.totals[of])));
  return (
    <PlainTable
      caption={t(`caption.${kind}`, { month: monthName(month) })}
      columns={[
        {
          id: 'name',
          header: t(kind),
          primary: true,
          cell: (r) => (
            <>
              <Link href={hrefOf(r.id)} className="font-medium">
                {r.name}
              </Link>
              {r.leftOn === null ? null : (
                <span className="text-text-muted text-body-dense block font-normal">
                  {t('leftOn', { date: formatDate(r.leftOn) })}
                </span>
              )}
            </>
          ),
        },
        {
          id: 'earned',
          header: t('earned'),
          phonePlace: 'end',
          align: 'end',
          numeric: true,
          cell: (r) => <span className="font-medium">{formatRupees(r.totals.earned)}</span>,
        },
        {
          id: 'released',
          header: t('released'),
          align: 'end',
          numeric: true,
          cell: (r) => (isNothing(r.totals.released) ? nothing : formatRupees(r.totals.released)),
        },
        {
          id: 'waiting',
          header: t('waiting'),
          align: 'end',
          numeric: true,
          cell: (r) => (isNothing(r.totals.waiting) ? nothing : formatRupees(r.totals.waiting)),
        },
        { id: 'waitsFor', header: t('waitsFor'), cell: waits },
      ]}
      rows={rows}
      rowKey={(r) => r.id}
      {...(whole && rows.length > 1
        ? {
            foot: {
              label: t('together'),
              values: {
                earned: together('earned'),
                released: together('released'),
                waiting: together('waiting'),
              },
            },
          }
        : {})}
    />
  );
}
