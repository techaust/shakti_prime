import type {
  QuoteToOrderDto,
  QuoteToOrderFiguresDto,
  QuoteToOrderRowDto,
  ReportPeriodChoice,
} from '@shakti/contracts';
import { BarChart } from '@shakti/ui/bar-chart';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import type { ActionResult } from '../../actions/result';
import { formatCount } from '../../screens/format-count';
import { quotesAnswer } from '../../screens/report-answers';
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

const STAGES = [
  ['quotes', 'quotes'],
  ['accepted', 'accepted'],
  ['orders', 'quoteOrders'],
] as const;
const COLUMNS = ['quotes', 'accepted', 'orders', 'per100Quotes'] as const;

/**
 * Quotes to orders (docs/runs/phase7/vs-insight.md point 5): how many of the quotes sent became
 * orders, the four figures beside the days before, how far the quotes went, and the same by
 * business line or by caller.
 */
export async function QuotesReport({
  report,
  earlier,
  period,
  allRows,
  allRowsHref,
}: {
  report: QuoteToOrderDto;
  earlier: Promise<ActionResult<{ from: string; to: string; totals: QuoteToOrderFiguresDto }>>;
  period: ReportPeriodChoice;
  allRows: boolean;
  allRowsHref: Route;
}) {
  const t = await getTranslations('reportPages');
  const names = await getTranslations('reports');
  const { totals, groupBy } = report;
  const rate = (n: number | null) => (n === null ? '–' : n.toLocaleString('en-IN'));
  const FIGURES = {
    quotes: (r: QuoteToOrderFiguresDto) => formatCount(r.quotes),
    accepted: (r: QuoteToOrderFiguresDto) => formatCount(r.accepted),
    orders: (r: QuoteToOrderFiguresDto) => formatCount(r.orders),
    per100Quotes: (r: QuoteToOrderFiguresDto) => rate(r.ratePercent),
  };
  const nameOf = (row: QuoteToOrderRowDto) =>
    groupBy === 'segment'
      ? names(`segments.${row.key as 'farmer_pumps'}`)
      : row.key === null
        ? names('none.caller')
        : (row.name ?? row.key);
  const columns: PlainTableColumn<QuoteToOrderRowDto>[] = [
    {
      id: 'group',
      header: t(`tabs.${groupBy}`),
      primary: true,
      cell: (row) => <span className="font-semibold">{nameOf(row)}</span>,
    },
    ...COLUMNS.map((id) => ({
      id,
      header: t(`table.columns.${id}`),
      align: 'end' as const,
      numeric: true,
      cell: (row: QuoteToOrderRowDto) => FIGURES[id](row),
    })),
  ];
  return (
    <>
      <ReportAnswer answer={quotesAnswer(totals)} />
      <WithEarlier earlier={earlier}>
        {(days) => {
          const then = days.state === 'read' ? days.data.totals : null;
          const nothing = then?.quotes === 0;
          const counted = (id: 'quotes' | 'accepted' | 'orders', label: string) => ({
            id,
            label,
            value: formatCount(totals[id]),
            kind: 'count' as const,
            moved: difference(totals[id], then?.[id] ?? null, 'count'),
          });
          return (
            <>
              <ReportFigures
                period={period}
                of="quotes"
                earlier={days}
                nothingBefore={nothing}
                figures={[
                  counted('quotes', t('figures.quotes')),
                  counted('accepted', t('figures.accepted')),
                  counted('orders', t('figures.quoteOrders')),
                  {
                    id: 'per100Quotes',
                    label: t('figures.per100Quotes'),
                    value: totals.quotes === 0 ? t('figures.noQuotes') : rate(totals.ratePercent),
                    kind: 'decimal',
                    moved: difference(totals.ratePercent, then?.ratePercent ?? null, 'decimal'),
                  },
                ]}
              />
              {totals.quotes === 0 ? null : (
                <BarChart
                  caption={t('chart.quotesTitle')}
                  summary={t(nothing ? 'chart.quotesAlone' : 'chart.besideSummary')}
                  nameLabel={t('chart.name')}
                  valueLabel={t('chart.number')}
                  emptyText={t('chart.empty')}
                  bars={STAGES.map(([id, name]) => ({
                    id,
                    name: t(`chart.${name}`),
                    value: totals[id],
                    text: formatCount(totals[id]),
                    ...beforeOf(days, nothing ? null : then?.[id], (n) =>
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
          <PlainTable
            caption={t('table.caption', { report: t('library.reports.quote_to_order.name') })}
            columns={columns}
            rows={rowsShown(report.rows, allRows)}
            rowKey={(row) => row.key ?? ''}
            foot={{
              label: t('table.all'),
              values: Object.fromEntries(COLUMNS.map((id) => [id, FIGURES[id](totals)])),
            }}
          />
          <RestOfRows count={report.rows.length} all={allRows} href={allRowsHref} />
          {report.truncated ? (
            <ReportNote>
              {names('truncated', { count: formatCount(report.rows.length) })}
            </ReportNote>
          ) : null}
        </Section>
      )}
      {report.withoutSentTime === 0 ? null : (
        <ReportNote>
          {names('quotesWithoutSentTime', {
            count: report.withoutSentTime,
            shown: formatCount(report.withoutSentTime),
          })}
        </ReportNote>
      )}
    </>
  );
}
