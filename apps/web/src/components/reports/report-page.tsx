import type { LibraryReport, ReportPeriodChoice } from '@shakti/contracts';
import { chosenPeriod } from '@shakti/domain';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { companyNames, type ScreenAccess } from '../../screens/access';
import { REPORT_PERIOD_DAYS_MAX, REPORT_PERIODS } from '../../screens/contract-values';
import { companyParam } from '../../screens/customers';
import { formatDate } from '../../screens/format';
import {
  periodAsked,
  periodProblem,
  type Chosen,
  type PeriodAsked,
  type Query,
} from '../../screens/report-choices';
import { opensReport } from '../../screens/report-library';
import { Page } from '../shell/page';
import {
  ReportChoices,
  type ReportChoicesProps,
  type ReportPeriodChoices,
  type ReportSelect,
} from './report-choices';
import { ReportSkeleton } from './report-parts';

// The one page of every report over a period (docs/runs/phase7/vs-insight.md point 2): the way back,
// the title with whose figures and which days, the download, the tabs, the row of choices, then the
// figures, which arrive after the rest. What was chosen stays on the page while the figures are
// read, when the dates cannot be used and when the report could not be read.

/** What a report's page was asked for, and what the person may choose from. */
export interface ReportAsked {
  entityId: number;
  /** The companies to choose between, when there are several. */
  companies: readonly { value: string; label: string }[];
  company: string;
  asked: PeriodAsked;
  /** The days the choice names; undefined while the dates cannot be used. */
  days: { from: string; to: string } | undefined;
  /** When the page was opened: the one clock of its header, its figures and the days before. */
  now: Date;
}

/** The days a choice names; undefined for dates the report cannot take. */
export function daysOf(asked: PeriodAsked, now: Date): { from: string; to: string } | undefined {
  if (periodProblem(asked, REPORT_PERIOD_DAYS_MAX) !== undefined) return undefined;
  const { period, from, to } = asked;
  const days = chosenPeriod(period, period === 'dates' ? { from, to } : {}, now);
  // The two dates alone: the query's own bounds are nobody's address.
  return { from: days.from, to: days.to };
}

/** Reads the company and the period of an address, for a report the person may open. */
export function readAsked(
  { principal, access, activeEntityId }: ScreenAccess,
  report: LibraryReport,
  query: Query,
): ReportAsked {
  if (!opensReport(principal.permissions, report)) notFound();
  const named = companyParam(query.company);
  if (named !== undefined && !principal.entityIds.includes(named)) notFound();
  const entityId = named ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const names = companyNames(access);
  const nameOf = (id: number) => names[id] ?? String(id);
  const asked = periodAsked(query);
  const now = new Date();
  return {
    entityId,
    companies: principal.entityIds.map((id) => ({ value: String(id), label: nameOf(id) })),
    company: nameOf(entityId),
    asked,
    days: daysOf(asked, now),
    now,
  };
}

/** The company to choose, first in the row, for a person of several. */
export async function companySelect({
  companies,
}: Pick<ReportAsked, 'companies'>): Promise<readonly ReportSelect[]> {
  if (companies.length < 2) return [];
  const t = await getTranslations('reportPages.choices');
  return [{ param: 'company', label: t('company'), options: companies, first: true }];
}

/** What Choose dates begins with while the dates of the address cannot be used. */
const thisMonth = (now: Date) => {
  const { from, to } = chosenPeriod('this_month', {}, now);
  return { from, to };
};

/** The four choices of period with their words, and what is wrong with the dates asked for. */
export async function periodChoices({
  asked,
  days,
  now,
}: Pick<ReportAsked, 'asked' | 'days' | 'now'>): Promise<ReportPeriodChoices> {
  const t = await getTranslations('reportPages.choices');
  const problem = periodProblem(asked, REPORT_PERIOD_DAYS_MAX);
  return {
    legend: t('period'),
    options: REPORT_PERIODS.map((value) => ({ value, label: t(`periods.${value}`) })),
    fromLabel: t('from'),
    toLabel: t('to'),
    helper: t('datesHelper'),
    notADate: t('dateMissing'),
    days: days ?? thisMonth(now),
    daysText:
      days === undefined
        ? t('periods.dates')
        : // In a button's own words, so by the hyphen that never breaks.
          t('dates', { from: formatDate(days.from), to: formatDate(days.to) }).replaceAll(
            '-',
            '\u2011',
          ),
    ...(problem === undefined
      ? {}
      : {
          problem: {
            at: problem.at,
            text:
              problem.what === 'missing'
                ? t('dateMissing')
                : problem.what === 'backwards'
                  ? t('backwards', { from: formatDate(asked.from) })
                  : t('tooLong', { earliest: formatDate(problem.earliest) }),
          },
        }),
  };
}

/** What the address holds of the company and the period, for the choices and the tabs. */
export const chosenOf = (
  { entityId, companies, asked }: ReportAsked,
  others: Chosen = {},
): Chosen & { period: ReportPeriodChoice } => ({
  company: companies.length < 2 ? '' : String(entityId),
  ...others,
  period: asked.period,
  from: asked.from,
  to: asked.to,
});

/** Whose figures and which days, under the title; a date is never broken at its hyphens. */
export async function ReportAbout({
  company,
  days,
  jobs = false,
}: {
  company: string;
  /** Undefined while the dates cannot be used. */
  days: { from: string; to: string } | undefined;
  /** The days are those the orders were confirmed in. */
  jobs?: boolean;
}) {
  if (days === undefined) return company;
  const t = await getTranslations('reportPages');
  return t.rich(jobs ? 'aboutJobs' : 'about', {
    company,
    from: formatDate(days.from),
    to: formatDate(days.to),
    day: (words) => <span className="whitespace-nowrap">{words}</span>,
  });
}

/** A report's page: everything around the figures at once, and the figures as they are read. */
export async function ReportPage({
  title,
  about,
  download,
  more,
  tabs,
  choices,
  usable,
  children,
}: {
  title: string;
  /** Whose figures, and which days. */
  about: ReactNode;
  download?: ReactNode;
  more?: ReactNode;
  tabs?: ReactNode;
  choices: Pick<ReportChoicesProps, 'path' | 'chosen' | 'selects' | 'period'>;
  /** False while the dates cannot be used: the figures wait for them. */
  usable: boolean;
  /** The figures; read inside, so that the page does not wait for them. */
  children: ReactNode;
}) {
  const t = await getTranslations('reportPages');
  return (
    <Page
      title={title}
      description={about}
      back={{ href: '/reports', label: t('back') }}
      {...(download === undefined ? {} : { secondary: download })}
      {...(more === undefined ? {} : { more })}
      {...(tabs === undefined ? {} : { tabs })}
    >
      {choices.period === undefined && choices.selects.length === 0 ? null : (
        <ReportChoices
          {...choices}
          words={{
            label: t('choices.label'),
            close: t('choices.close'),
            done: t('choices.done'),
            failed: t('choices.failed'),
            offline: t('choices.offline'),
          }}
        />
      )}
      {usable ? (
        // By what is chosen: other choices show that they are being read, never the old figures.
        <Suspense key={JSON.stringify(choices.chosen)} fallback={<ReportSkeleton />}>
          <div className="flex min-w-0 flex-col gap-8">{children}</div>
        </Suspense>
      ) : (
        <p className="text-text-muted py-12 text-center">{t('waitingDates')}</p>
      )}
    </Page>
  );
}
