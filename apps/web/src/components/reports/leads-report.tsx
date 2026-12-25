import type {
  ConfirmedOrdersDto,
  LeadsAndOrdersBeforeDto,
  LeadsAndOrdersDto,
  LeadsAndOrdersFiguresDto,
  LeadsAndOrdersRowDto,
  ReportPeriodChoice,
} from '@shakti/contracts';
import { BarChart } from '@shakti/ui/bar-chart';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import type { ActionResult } from '../../actions/result';
import { formatCount, formatRupees } from '../../screens/format';
import { leadsAnswer, ordersPer100 } from '../../screens/report-answers';
import { difference } from '../../screens/report-differences';
import {
  beforeOf,
  ReportAnswer,
  ReportFigures,
  ReportNote,
  RestOfRows,
  rowsShown,
  WithEarlier,
} from './report-parts';
import { OpenRows } from './open-rows';

/** How far a lead can go, in its order: each is counted among the ones before it. */
const STAGES = ['leads', 'qualified', 'quoted', 'won'] as const;

/**
 * Where leads and orders come from (docs/runs/phase7/vs-insight.md point 3): who brought the most, the
 * four figures beside the days before, how far the leads went, and the same by source, campaign,
 * caller or business line. "Orders" counts orders, as their value does; a lead that ordered twice is
 * one of the "Leads that ordered". A tab whose groups have no orders of their own shows no column
 * for them. The orders are those of the leads that came in, whenever they were confirmed, so under
 * the figures stand the orders confirmed in the days, which Home shows.
 */
export async function LeadsReport({
  report,
  earlier,
  confirmed,
  period,
  allRows,
  allRowsHref,
  confirmedHref,
}: {
  report: LeadsAndOrdersDto;
  earlier: Promise<ActionResult<LeadsAndOrdersBeforeDto>>;
  /** The orders confirmed in the days, read beside the report; null when they are not told. */
  confirmed: Promise<ActionResult<ConfirmedOrdersDto | null>>;
  period: ReportPeriodChoice;
  allRows: boolean;
  allRowsHref: Route;
  /** The orders confirmed in the same days, for whoever may open them. */
  confirmedHref?: Route | undefined;
}) {
  const t = await getTranslations('reportPages');
  const names = await getTranslations('reports');
  const { groupBy, totals } = report;
  const nameOf = (row: LeadsAndOrdersRowDto) =>
    groupBy === 'segment'
      ? names(`segments.${row.key as 'farmer_pumps'}`)
      : row.key === null
        ? names(`none.${groupBy}`)
        : (row.name ?? row.key);
  const withOrders = groupBy === 'source' || groupBy === 'campaign';
  const per100 = (figures: { orders: number; leads: number }) => {
    const n = ordersPer100(figures);
    return n === null ? '–' : formatCount(n);
  };
  type Figure = keyof typeof FIGURES;
  const FIGURES = {
    leads: (r: LeadsAndOrdersFiguresDto) => formatCount(r.leads),
    qualified: (r: LeadsAndOrdersFiguresDto) => formatCount(r.qualified),
    quoted: (r: LeadsAndOrdersFiguresDto) => formatCount(r.quoted),
    won: (r: LeadsAndOrdersFiguresDto) => formatCount(r.won),
    lost: (r: LeadsAndOrdersFiguresDto) => formatCount(r.lost),
    orders: (r: LeadsAndOrdersFiguresDto) => formatCount(r.orders),
    per100Leads: per100,
    ordersValue: (r: LeadsAndOrdersFiguresDto) => formatRupees(r.ordersValue),
  };
  const ids: readonly Figure[] = withOrders
    ? ['leads', 'qualified', 'quoted', 'won', 'orders', 'lost', 'per100Leads', 'ordersValue']
    : ['leads', 'qualified', 'quoted', 'won', 'lost'];
  const figuresOf = (row: LeadsAndOrdersRowDto): LeadsAndOrdersFiguresDto => ({
    ...row,
    orders: row.orders ?? 0,
    ordersValue: row.ordersValue ?? '0.00',
  });
  const columns: PlainTableColumn<LeadsAndOrdersRowDto>[] = [
    {
      id: 'group',
      header: t(`tabs.${groupBy}`),
      primary: true,
      cell: (row) => <span className="font-semibold">{nameOf(row)}</span>,
    },
    ...ids.map((id) => ({
      id,
      header: t(`table.columns.${id}`),
      align: 'end' as const,
      numeric: true,
      // A phone's card keeps what a group is judged by; how far its leads went is the chart's.
      hideOnPhone: withOrders && (id === 'qualified' || id === 'quoted' || id === 'lost'),
      cell: (row: LeadsAndOrdersRowDto) => FIGURES[id](figuresOf(row)),
    })),
  ];
  const drawn = rowsShown(report.rows, allRows);
  const caption = t('table.caption', { report: t('library.reports.leads_and_orders.name') });
  return (
    <>
      <ReportAnswer answer={leadsAnswer(report, nameOf)} />
      <WithEarlier earlier={earlier}>
        {(days) => {
          const then = days.state === 'read' ? days.data.totals : null;
          const nothing = then?.leads === 0;
          return (
            <>
              <ReportFigures
                period={period}
                of="leads"
                earlier={days}
                nothingBefore={nothing}
                figures={[
                  {
                    id: 'leads',
                    label: t('figures.leads'),
                    value: formatCount(totals.leads),
                    kind: 'count',
                    moved: difference(totals.leads, then?.leads ?? null, 'count'),
                  },
                  {
                    id: 'orders',
                    label: t('figures.orders'),
                    value: formatCount(totals.orders),
                    kind: 'count',
                    moved: difference(totals.orders, then?.orders ?? null, 'count'),
                  },
                  {
                    id: 'ordersValue',
                    label: t('figures.ordersValue'),
                    value: formatRupees(totals.ordersValue),
                    kind: 'money',
                    moved: difference(totals.ordersValue, then?.ordersValue ?? null, 'money'),
                  },
                  {
                    id: 'per100Leads',
                    label: t('figures.per100Leads'),
                    value: totals.leads === 0 ? t('figures.noLeads') : per100(totals),
                    kind: 'count',
                    moved: difference(
                      ordersPer100(totals),
                      then === null ? null : ordersPer100(then),
                      'count',
                    ),
                  },
                ]}
              />
              <Suspense fallback={<ReportNote>{t('notes.ordersOfLeads')}</ReportNote>}>
                <OrdersConfirmed
                  confirmed={confirmed}
                  segment={report.segment}
                  href={confirmedHref}
                />
              </Suspense>
              {totals.leads === 0 ? null : (
                <BarChart
                  caption={t('chart.leadsTitle')}
                  summary={t(nothing ? 'chart.leadsAlone' : 'chart.besideSummary')}
                  nameLabel={t('chart.name')}
                  valueLabel={t('chart.number')}
                  emptyText={t('chart.empty')}
                  bars={STAGES.map((stage) => ({
                    id: stage,
                    name: t(`chart.${stage}`),
                    value: totals[stage],
                    text: formatCount(totals[stage]),
                    ...beforeOf(days, nothing ? null : then?.[stage], (n) =>
                      t('chart.before', { n: formatCount(n) }),
                    ),
                  }))}
                />
              )}
            </>
          );
        }}
      </WithEarlier>
      {report.rows.length === 0 ? null : (
        <Section title={t('table.title')}>
          <div className="@container">
            {/* On a phone the table is rows by itself; with the orders' columns it needs 44rem, and
                between the two each line is a row that opens. */}
            <div className={withOrders ? '@max-[44rem]:@md:hidden' : undefined}>
              <PlainTable
                caption={caption}
                columns={columns}
                rows={drawn}
                rowKey={(row) => row.key ?? ''}
                foot={{
                  label: t('table.all'),
                  values: Object.fromEntries(ids.map((id) => [id, FIGURES[id](totals)])),
                }}
              />
            </div>
            {withOrders ? (
              <div className="hidden @max-[44rem]:@md:block">
                <OpenRows
                  label={caption}
                  rows={[
                    ...drawn.map((row) => ({
                      id: row.key ?? 'none',
                      name: nameOf(row),
                      of: figuresOf(row),
                    })),
                    { id: 'all', name: t('table.all'), of: totals },
                  ].map(({ id, name, of }) => ({
                    id,
                    name,
                    under: t('table.leadsOf', { n: of.leads, shown: formatCount(of.leads) }),
                    line: t('table.ordersOf', {
                      n: of.orders,
                      shown: formatCount(of.orders),
                      value: formatRupees(of.ordersValue),
                    }),
                    facts: ids.map((figure) => ({
                      id: figure,
                      label: t(`table.columns.${figure}`),
                      value: FIGURES[figure](of),
                    })),
                  }))}
                />
              </div>
            ) : null}
          </div>
          <RestOfRows count={report.rows.length} all={allRows} href={allRowsHref} />
          {report.truncated ? (
            <ReportNote>
              {names('truncated', { count: formatCount(report.rows.length) })}
            </ReportNote>
          ) : null}
          {withOrders ? (
            <>
              <ReportNote>{t('notes.leadsThatOrdered')}</ReportNote>
              <ReportNote>{t('notes.noSpend')}</ReportNote>
            </>
          ) : null}
        </Section>
      )}
    </>
  );
}

/**
 * Which orders the figures count, and beside them the orders confirmed in the days, by Home's own
 * count, for whoever Home shows it to (review F3): a reader who lays the two pages side by side
 * finds both numbers here, each with its name. A count that could not be read is left out.
 */
async function OrdersConfirmed({
  confirmed: reading,
  segment,
  href,
}: {
  confirmed: Promise<ActionResult<ConfirmedOrdersDto | null>>;
  segment: LeadsAndOrdersDto['segment'];
  href: Route | undefined;
}) {
  const t = await getTranslations('reportPages.notes');
  const names = await getTranslations('reports.segments');
  const answer = await reading;
  const confirmed = answer.ok ? answer.data : null;
  if (confirmed === null) return <ReportNote>{t('ordersOfLeads')}</ReportNote>;
  const values = {
    orders: confirmed.orders,
    ordersText: formatCount(confirmed.orders),
    value: formatRupees(confirmed.ordersValue),
    line: segment === null ? '' : names(segment),
    b: (words: ReactNode) => <strong>{words}</strong>,
  };
  const said =
    segment === null
      ? confirmed.orders === 0
        ? 'noneConfirmed'
        : 'confirmed'
      : confirmed.orders === 0
        ? 'noneConfirmedLine'
        : 'confirmedLine';
  return (
    <ReportNote>
      {t('ordersOfLeads')} {t.rich(said, values)}
      {href === undefined || confirmed.orders === 0 ? null : (
        <>
          {' '}
          <Link
            href={href}
            className="text-accent-text font-medium underline-offset-4 hover:underline"
          >
            {t('seeConfirmed')}
          </Link>
        </>
      )}
    </ReportNote>
  );
}
