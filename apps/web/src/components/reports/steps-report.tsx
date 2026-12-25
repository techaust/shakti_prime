import type {
  ProjectCycleDto,
  ProjectCycleGateRowDto,
  ProjectCycleRowDto,
  ReportBeforeDto,
  ReportPeriodChoice,
} from '@shakti/contracts';
import { BarChart } from '@shakti/ui/bar-chart';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ActionResult } from '../../actions/result';
import { DEFAULT_PROJECT_STEPS } from '../../screens/contract-values';
import { isOneOf } from '../../screens/customers';
import { formatCount } from '../../screens/format-count';
import { stepsAnswer } from '../../screens/report-answers';
import { difference } from '../../screens/report-differences';
import { wordsOf } from '../../screens/words';
import { ReportAnswer, ReportFigures, ReportNote, WithEarlier } from './report-parts';

type StepsBefore = Extract<ReportBeforeDto, { report: 'project_cycle' }>;

/** The projects of a kind that wait at a step now, whenever they started: Going on, of Projects. */
const waitingHref = (entityId: number, segment: string, step: string) =>
  `/projects?${new URLSearchParams({
    company: String(entityId),
    segment,
    step,
  }).toString()}` as Route;

/**
 * Days for each project step (docs/runs/phase7/vs-insight.md point 6): one kind of project at a time,
 * its steps once each in the order of the work, with the days half of them take, the days of the
 * slowest one in ten, and how many wait there now, which opens those projects. PM Surya Ghar's
 * projects follow stages and approvals in place of steps, so they show how long each approval takes.
 */
export async function StepsReport({
  report,
  earlier,
  period,
}: {
  report: ProjectCycleDto;
  earlier: Promise<ActionResult<StepsBefore>>;
  period: ReportPeriodChoice;
}) {
  const t = await getTranslations('reportPages');
  const projects = await getTranslations('projects');
  const subsidy = await getTranslations('subsidy');
  const { rows, gates, kind, entityId } = report;
  const plain = (n: number | null) => (n === null ? t('table.none') : n.toLocaleString('en-IN'));
  // Less than a day has no number to read, so the table says it as the chart does.
  const inTable = (n: number | null) => (n === 0 ? t('chart.days', { n, nText: '0' }) : plain(n));
  const stepName = ({ key, title }: { key: string; title: string | null }) =>
    title ?? (isOneOf(DEFAULT_PROJECT_STEPS, key) ? projects(`defaultSteps.${key}`) : wordsOf(key));
  const gateName = ({ gate }: ProjectCycleGateRowDto) => subsidy(`gates.${gate}`);
  const columns = (
    then: Map<string, number | null> | null,
  ): PlainTableColumn<ProjectCycleRowDto>[] => [
    {
      id: 'step',
      header: t('table.columns.step'),
      primary: true,
      cell: (row) => (
        <span className="font-semibold">{`${String(row.position)}. ${stepName(row)}`}</span>
      ),
    },
    {
      id: 'usual',
      header: t('table.columns.usual'),
      align: 'end',
      numeric: true,
      phonePlace: 'end',
      cell: (row) => inTable(row.medianDays),
    },
    {
      id: 'usualBefore',
      header: t('table.columns.usualBefore'),
      align: 'end',
      numeric: true,
      cell: (row) => {
        const before = then?.get(row.key) ?? null;
        return before === null ? '–' : inTable(before);
      },
    },
    {
      id: 'slow',
      header: t('table.columns.slowOnes'),
      align: 'end',
      numeric: true,
      // A step only waited at says "None yet" once, under its usual days.
      cell: (row) => (row.p90Days === null ? '–' : inTable(row.p90Days)),
    },
    {
      id: 'waitingNow',
      header: t('table.columns.waitingNow'),
      align: 'end',
      cell: (row) =>
        row.waitingNow === 0 || kind === null ? (
          t('table.nobody')
        ) : (
          <Link
            href={waitingHref(entityId, kind, row.key)}
            className="text-accent-text max-md:min-h-control-phone inline-flex items-center font-medium underline-offset-4 hover:underline max-md:-my-2.5"
          >
            {t('table.projects', {
              n: row.waitingNow,
              nText: formatCount(row.waitingNow),
            })}
          </Link>
        ),
    },
  ];
  const timed = rows.filter((row) => row.medianDays !== null);
  return (
    <>
      <ReportAnswer answer={stepsAnswer(report, stepName, gateName)} />
      <WithEarlier earlier={earlier}>
        {(days) => (
          <ReportFigures
            period={period}
            of="projects"
            earlier={days}
            nothingBefore={days.state === 'read' && days.data.projects === 0}
            figures={[
              {
                id: 'projects',
                label: t('figures.projects'),
                value: formatCount(report.projects),
                kind: 'count',
                moved: difference(
                  report.projects,
                  days.state === 'read' ? days.data.projects : null,
                  'count',
                ),
              },
            ]}
          />
        )}
      </WithEarlier>
      {timed.every((row) => row.p90Days === 0) ? null : (
        <BarChart
          caption={t('chart.daysTitle')}
          summary={t('chart.daysSummary')}
          nameLabel={t('table.columns.step')}
          valueLabel={t('chart.daysHeading')}
          emptyText={t('chart.empty')}
          bars={timed.map((row) => ({
            id: row.key,
            name: stepName(row),
            value: row.medianDays ?? 0,
            text: t('chart.days', { n: row.medianDays ?? 0, nText: plain(row.medianDays) }),
            // The kit's thin mark, for the slow ones beside the usual days.
            before: {
              value: row.p90Days ?? 0,
              text: t('chart.slow', { n: row.p90Days ?? 0, nText: plain(row.p90Days) }),
            },
          }))}
        />
      )}
      {rows.length === 0 ? null : (
        <Section title={t('table.title')}>
          <WithEarlier earlier={earlier}>
            {(days) => (
              <PlainTable
                caption={t('table.caption', { report: t('library.reports.project_cycle.name') })}
                columns={columns(
                  days.state === 'read'
                    ? new Map(days.data.steps.map((step) => [step.key, step.medianDays]))
                    : null,
                )}
                rows={rows}
                rowKey={(row) => row.key}
              />
            )}
          </WithEarlier>
        </Section>
      )}
      {gates.length === 0 ? null : <Approvals gates={gates} gateName={gateName} />}
    </>
  );
}

const APPROVALS = ['approved', 'returned', 'waitingAnswer', 'notSent', 'answerDays'] as const;

/** How long each approval of PM Surya Ghar's flow takes to be answered, and how many still wait. */
async function Approvals({
  gates,
  gateName,
}: {
  gates: readonly ProjectCycleGateRowDto[];
  gateName: (gate: ProjectCycleGateRowDto) => string;
}) {
  const t = await getTranslations('reportPages');
  const FIGURES = {
    approved: (g: ProjectCycleGateRowDto) => formatCount(g.approved),
    returned: (g: ProjectCycleGateRowDto) => formatCount(g.returned),
    waitingAnswer: (g: ProjectCycleGateRowDto) => formatCount(g.waiting),
    notSent: (g: ProjectCycleGateRowDto) => formatCount(g.notSent),
    answerDays: (g: ProjectCycleGateRowDto) =>
      g.medianDays === null
        ? t('table.none')
        : g.medianDays === 0
          ? t('chart.days', { n: 0, nText: '0' })
          : g.medianDays.toLocaleString('en-IN'),
  };
  return (
    <Section title={t('chart.approvalsTitle')}>
      <PlainTable
        caption={t('chart.approvalsTitle')}
        rows={gates}
        rowKey={(gate) => gate.gate}
        columns={[
          {
            id: 'approval',
            header: t('table.columns.approval'),
            primary: true,
            cell: (gate) => <span className="font-semibold">{gateName(gate)}</span>,
          },
          ...APPROVALS.map((id) => ({
            id,
            header: t(`table.columns.${id}`),
            align: 'end' as const,
            numeric: true,
            cell: (gate: ProjectCycleGateRowDto) => FIGURES[id](gate),
          })),
        ]}
      />
      <ReportNote>{t('notes.approvals')}</ReportNote>
    </Section>
  );
}
