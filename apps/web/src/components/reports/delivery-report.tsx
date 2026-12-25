import type {
  FulfilmentDto,
  FulfilmentFiguresDto,
  FulfilmentRowDto,
  ReportPeriodChoice,
} from '@shakti/contracts';
import { BarChart } from '@shakti/ui/bar-chart';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { getTranslations } from 'next-intl/server';
import type { ActionResult } from '../../actions/result';
import { formatCount } from '../../screens/format-count';
import { deliveryAnswer } from '../../screens/report-answers';
import { difference } from '../../screens/report-differences';
import { OpenRows } from './open-rows';
import { ReportAnswer, ReportFigures, WithEarlier } from './report-parts';

const COLUMNS = ['confirmed', 'delivered', 'usual', 'slow', 'open', 'oldestOpen'] as const;

/**
 * Time to deliver orders (docs/runs/phase7/vs-insight.md point 5): how long the orders of these days
 * took from confirming to their last delivery, usually and for the slow ones, beside the days
 * before, by business line, and what is still open now.
 */
export async function DeliveryReport({
  report,
  earlier,
  period,
}: {
  report: FulfilmentDto;
  earlier: Promise<ActionResult<{ from: string; to: string; totals: FulfilmentFiguresDto }>>;
  period: ReportPeriodChoice;
}) {
  const t = await getTranslations('reportPages');
  const names = await getTranslations('reports');
  const { totals } = report;
  const plain = (n: number | null) => (n === null ? '–' : n.toLocaleString('en-IN'));
  // Less than a day has no number to read, so the table says it as the figures and the chart do.
  const inTable = (n: number | null) => (n === 0 ? inDays(n) : plain(n));
  const inDays = (n: number | null) =>
    n === null ? t('figures.noneYet') : t('figures.days', { n, nText: plain(n) });
  const FIGURES = {
    confirmed: (r: FulfilmentFiguresDto) => formatCount(r.orders),
    delivered: (r: FulfilmentFiguresDto) => formatCount(r.delivered),
    usual: (r: FulfilmentFiguresDto) => inTable(r.medianDays),
    slow: (r: FulfilmentFiguresDto) => inTable(r.p90Days),
    open: (r: FulfilmentFiguresDto) => formatCount(r.open),
    oldestOpen: (r: FulfilmentFiguresDto) => inTable(r.oldestOpenDays),
  };
  const lineOf = (row: FulfilmentRowDto) => names(`segments.${row.segment}`);
  const columns: PlainTableColumn<FulfilmentRowDto>[] = [
    {
      id: 'segment',
      header: t('tabs.segment'),
      primary: true,
      cell: (row) => <span className="font-semibold">{lineOf(row)}</span>,
    },
    ...COLUMNS.map((id) => ({
      id,
      header: t(`table.columns.${id}`),
      align: 'end' as const,
      numeric: true,
      ...(id === 'usual' ? { phonePlace: 'end' as const } : {}),
      cell: (row: FulfilmentRowDto) => FIGURES[id](row),
    })),
  ];
  const caption = t('table.caption', { report: t('library.reports.fulfilment.name') });
  return (
    <>
      <ReportAnswer answer={deliveryAnswer(totals)} />
      <WithEarlier earlier={earlier}>
        {(days) => {
          const then = days.state === 'read' ? days.data.totals : null;
          return (
            <ReportFigures
              period={period}
              of="orders"
              earlier={days}
              nothingBefore={then?.orders === 0}
              figures={[
                {
                  id: 'orders',
                  label: t('figures.confirmed'),
                  value: formatCount(totals.orders),
                  kind: 'count',
                  moved: difference(totals.orders, then?.orders ?? null, 'count'),
                },
                {
                  id: 'delivered',
                  label: t('figures.delivered'),
                  value: formatCount(totals.delivered),
                  kind: 'count',
                  moved: difference(totals.delivered, then?.delivered ?? null, 'count'),
                },
                {
                  id: 'usual',
                  label: t('figures.usual'),
                  value: inDays(totals.medianDays),
                  kind: 'days',
                  moved: difference(totals.medianDays, then?.medianDays ?? null, 'days'),
                },
                {
                  id: 'slow',
                  label: t('figures.slow'),
                  value: inDays(totals.p90Days),
                  kind: 'days',
                  moved: difference(totals.p90Days, then?.p90Days ?? null, 'days'),
                },
              ]}
            />
          );
        }}
      </WithEarlier>
      {/* Nothing delivered yet, or everything within the day: no length to draw. */}
      {(totals.p90Days ?? 0) === 0 ? null : (
        <BarChart
          caption={t('chart.deliveryTitle')}
          summary={t('chart.daysSummary')}
          nameLabel={t('tabs.segment')}
          valueLabel={t('chart.daysHeading')}
          emptyText={t('chart.empty')}
          bars={report.rows.flatMap((row) =>
            row.medianDays === null || row.p90Days === null
              ? []
              : [
                  {
                    id: row.segment,
                    name: lineOf(row),
                    value: row.medianDays,
                    text: t('chart.days', { n: row.medianDays, nText: plain(row.medianDays) }),
                    // The kit's thin mark, for the slow ones beside the usual days.
                    before: {
                      value: row.p90Days,
                      text: t('chart.slow', { n: row.p90Days, nText: plain(row.p90Days) }),
                    },
                  },
                ],
          )}
        />
      )}
      {report.rows.length === 0 ? null : (
        <Section title={t('table.title')}>
          <div className="@container">
            {/* On a phone the table is rows by itself; its six figures need 44rem, and between the two
                each line is a row that opens, so that none of them is out of sight. */}
            <div className="@max-[44rem]:@md:hidden">
              <PlainTable
                caption={caption}
                columns={columns}
                rows={report.rows}
                rowKey={(row) => row.segment}
                foot={{
                  label: t('table.all'),
                  values: Object.fromEntries(COLUMNS.map((id) => [id, FIGURES[id](totals)])),
                }}
              />
            </div>
            <div className="hidden @max-[44rem]:@md:block">
              <OpenRows
                label={caption}
                rows={[
                  ...report.rows.map((row) => ({ id: row.segment, name: lineOf(row), of: row })),
                  { id: 'all', name: t('table.all'), of: totals },
                ].map(({ id, name, of }) => ({
                  id,
                  name,
                  under: t('table.ordersConfirmed', {
                    n: of.orders,
                    shown: formatCount(of.orders),
                  }),
                  line:
                    of.medianDays === null
                      ? t('table.noneDelivered')
                      : t('table.usuallyTook', { n: of.medianDays, nText: plain(of.medianDays) }),
                  facts: COLUMNS.map((figure) => ({
                    id: figure,
                    label: t(`table.columns.${figure}`),
                    value: FIGURES[figure](of),
                  })),
                }))}
              />
            </div>
          </div>
        </Section>
      )}
    </>
  );
}
