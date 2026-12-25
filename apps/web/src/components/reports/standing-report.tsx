import type { LoanStatusDto, SubsidyStatusDto } from '@shakti/contracts';
import { BarChart } from '@shakti/ui/bar-chart';
import { Figure, Figures } from '@shakti/ui/figure';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { getTranslations } from 'next-intl/server';
import { formatCount } from '../../screens/format-count';
import {
  loanEnded,
  loansStanding,
  standingAnswer,
  subsidiesStanding,
  subsidyEnded,
  type Standing,
} from '../../screens/report-answers';
import { ReportAnswer } from './report-parts';

interface Place {
  id: string;
  name: string;
  number: number;
  /** Null too where it is an end, since nobody waits there. */
  oldestDays: number | null;
}

/** Customer loans: where each loan applied for in these days stands with the lender now. */
export async function LoansReport({ report }: { report: LoanStatusDto }) {
  const states = await getTranslations('loans.state');
  return (
    <StandingReport
      of="loans"
      now={loansStanding(report.rows)}
      places={report.rows.map((row) => ({
        id: row.state,
        name: states(row.state),
        number: row.loans,
        oldestDays: loanEnded(row.state) ? null : row.oldestDays,
      }))}
    />
  );
}

/** Subsidy applications: the stage each application opened in these days is at now. */
export async function SubsidiesReport({ report }: { report: SubsidyStatusDto }) {
  const stages = await getTranslations('subsidy.stages');
  return (
    <StandingReport
      of="applications"
      now={subsidiesStanding(report.rows)}
      places={report.rows.map((row) => ({
        id: row.stage,
        name: stages(row.stage),
        number: row.applications,
        oldestDays: subsidyEnded(row.stage) ? null : row.oldestDays,
      }))}
    />
  );
}

const WORDS = {
  loans: { report: 'loan_status', ended: 'loansEnded', place: 'state' },
  applications: { report: 'subsidy_status', ended: 'applicationsEnded', place: 'stage' },
} as const;

/**
 * A report of how things stand now (docs/runs/phase7/vs-insight.md, points 4 and 5): no picture of an
 * earlier day is kept, so its figures say their share of the whole in place of a comparison.
 */
async function StandingReport({
  of,
  now,
  places,
}: {
  of: 'loans' | 'applications';
  now: Standing;
  places: readonly Place[];
}) {
  const t = await getTranslations('reportPages');
  const words = WORDS[of];
  // "3 of 3" under a 3 says the same thing twice.
  const share = (part: number) =>
    part === now.all
      ? t('figures.every', { n: part })
      : t('figures.shareOf', { part: formatCount(part), all: formatCount(now.all) });
  const inDays = (n: number) => t('figures.days', { n, nText: formatCount(n) });
  return (
    <>
      <ReportAnswer answer={standingAnswer(of, now)} />
      {now.all === 0 ? null : (
        <>
          <Figures>
            <Figure
              label={t(`figures.${of}`)}
              value={formatCount(now.all)}
              action={t('figures.inThese')}
            />
            <Figure
              label={t('figures.waiting')}
              value={formatCount(now.waiting)}
              action={share(now.waiting)}
            />
            <Figure
              label={t(`figures.${words.ended}`)}
              value={formatCount(now.ended)}
              action={share(now.ended)}
            />
          </Figures>
          <BarChart
            caption={t('chart.standsTitle')}
            summary={t('chart.standsSummary')}
            nameLabel={t(`table.columns.${words.place}`)}
            valueLabel={t(`table.columns.${of}`)}
            emptyText={t('chart.empty')}
            bars={places.map((place) => ({
              id: place.id,
              name: place.name,
              value: place.number,
              text: formatCount(place.number),
            }))}
          />
          <Section title={t('table.title')}>
            <PlainTable
              caption={t('table.caption', { report: t(`library.reports.${words.report}.name`) })}
              rows={places}
              rowKey={(place) => place.id}
              columns={[
                {
                  id: 'place',
                  header: t(`table.columns.${words.place}`),
                  primary: true,
                  cell: (place) => <span className="font-semibold">{place.name}</span>,
                },
                {
                  id: 'number',
                  header: t(`table.columns.${of}`),
                  align: 'end',
                  numeric: true,
                  cell: (place) => formatCount(place.number),
                },
                {
                  id: 'oldest',
                  header: t('table.columns.oldest'),
                  align: 'end',
                  numeric: true,
                  cell: (place) => (place.oldestDays === null ? '–' : inDays(place.oldestDays)),
                },
              ]}
              foot={{ label: t('table.all'), values: { number: formatCount(now.all) } }}
            />
          </Section>
        </>
      )}
    </>
  );
}
