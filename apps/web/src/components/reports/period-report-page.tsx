import type {
  FunnelGroup,
  LibraryReport,
  ProjectCycleKind,
  QuoteOrderGroup,
  ReportBeforeDto,
  ReportPeriodChoice,
  Segment,
} from '@shakti/contracts';
import { istCalendarDate } from '@shakti/domain';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import {
  readLeadsAndOrders,
  readLeadsAndOrdersBefore,
  readOrdersConfirmed,
  readReportBefore,
  readReportPage,
} from '../../actions/reports';
import type { ActionResult } from '../../actions/result';
import type { ScreenAccess } from '../../screens/access';
import {
  FUNNEL_GROUPS,
  PROJECT_CYCLE_KINDS,
  QUOTE_ORDER_GROUPS,
} from '../../screens/contract-values';
import { one, oneOf, reportAddress, type Chosen, type Query } from '../../screens/report-choices';
import { opensReport, reportPath } from '../../screens/report-library';
import { REPORT_SEGMENTS, type PeriodReportKey } from '../../screens/reports';
import { DeliveryReport } from './delivery-report';
import { DownloadReport, OrdersByCampaignDownload } from './download-report';
import { LeadsReport } from './leads-report';
import { QuotesReport } from './quotes-report';
import type { ReportSelect } from './report-choices';
import {
  chosenOf,
  companySelect,
  periodChoices,
  readAsked,
  ReportAbout,
  ReportPage,
  type ReportAsked,
} from './report-page';
import { ReportOf } from './report-parts';
import { LoansReport, SubsidiesReport } from './standing-report';
import { StepsReport } from './steps-report';
import { ViewLink } from './view-link';

/** A report of the library with a page of its own here; ad ROI is a tab of the first. */
export type PageReport = Exclude<PeriodReportKey, 'ad_roi'>;

const LISTED_AS: Record<PageReport, LibraryReport> = {
  funnel: 'leads_and_orders',
  quote_to_order: 'quote_to_order',
  fulfilment: 'fulfilment',
  project_cycle: 'project_cycle',
  loan_status: 'loan_status',
  subsidy_status: 'subsidy_status',
};

/** What a report's own part of the address chooses, beside the company and the period. */
interface Own {
  group?: FunnelGroup | QuoteOrderGroup;
  segment?: Segment | undefined;
  kind?: ProjectCycleKind;
}

function readOwn(report: PageReport, query: Query): Own {
  switch (report) {
    case 'funnel':
    case 'quote_to_order':
      return {
        group: oneOf(report === 'funnel' ? FUNNEL_GROUPS : QUOTE_ORDER_GROUPS, one(query.group)),
        segment: REPORT_SEGMENTS.find((segment) => segment === one(query.segment)),
      };
    case 'project_cycle':
      return { kind: oneOf(PROJECT_CYCLE_KINDS, one(query.kind)) };
    default:
      return {};
  }
}

/**
 * One report of the library over a period (docs/runs/phase7/vs-insight.md, points 2 to 6). The
 * address chooses the company, the period and the report's own choices; the figures are the
 * report's own query's under the viewer's grants, and the days before are a second read that the
 * figures do not wait for. A download holds the days and the choices on the page.
 */
export async function PeriodReportPage({
  report,
  screen,
  query,
}: {
  report: PageReport;
  screen: ScreenAccess;
  query: Query;
}) {
  const asked = readAsked(screen, LISTED_AS[report], query);
  const own = readOwn(report, query);
  const t = await getTranslations('reportPages');
  const names = await getTranslations('reports');
  const title = t(`library.reports.${LISTED_AS[report]}.name`);
  const path = reportPath(LISTED_AS[report]);
  const allRows = one(query.rows) === 'all';
  const { days, entityId } = asked;
  const chosen: Chosen & { period: ReportPeriodChoice } = chosenOf(asked, {
    // The first tab and the first kind are what the page opens with.
    group: own.group === (report === 'funnel' ? 'source' : 'segment') ? '' : (own.group ?? ''),
    segment: own.segment ?? '',
    kind: own.kind ?? '',
  });
  const selects: ReportSelect[] = [
    ...(await companySelect(asked)),
    ...(own.kind === undefined
      ? []
      : [
          {
            param: 'kind',
            label: t('choices.kind'),
            first: true,
            options: PROJECT_CYCLE_KINDS.map((value) => ({
              value,
              label: t(`choices.kinds.${value}`),
            })),
          },
        ]),
    ...(own.group === undefined
      ? []
      : [
          {
            param: 'segment',
            label: t('choices.segment'),
            options: [
              { value: '', label: t('choices.allSegments') },
              ...REPORT_SEGMENTS.map((value) => ({ value, label: names(`segments.${value}`) })),
            ],
          },
        ]),
  ];
  const groups =
    report === 'funnel' ? FUNNEL_GROUPS : report === 'quote_to_order' ? QUOTE_ORDER_GROUPS : [];
  const segment = own.segment === undefined ? {} : { segment: own.segment };
  const canExport = screen.can('reports.export', 'team') && days !== undefined;
  const filters = {
    ...(own.group === undefined ? {} : { groupBy: own.group }),
    ...segment,
    ...(own.kind === undefined ? {} : { kind: own.kind }),
  };
  return (
    <ReportPage
      title={title}
      about={<ReportAbout company={asked.company} days={days} />}
      {...(canExport
        ? {
            download: (
              <DownloadReport
                title={title}
                input={
                  {
                    report,
                    entityId,
                    filters: { ...filters, from: days.from, to: days.to },
                  } as Parameters<typeof DownloadReport>[0]['input']
                }
              />
            ),
          }
        : {})}
      {...(canExport && report === 'funnel' && own.segment === undefined
        ? {
            // Its file counts every business line, so it is offered while the page does too.
            more: (
              <OrdersByCampaignDownload
                label={t('more.label')}
                item={t('more.adRoi')}
                input={{
                  report: 'ad_roi',
                  entityId,
                  filters: { from: days.from, to: days.to },
                }}
              />
            ),
          }
        : {})}
      {...(groups.length === 0
        ? {}
        : {
            tabs: (
              <PageTabs label={t('tabs.label')}>
                {groups.map((group, i) => (
                  <PageTab key={group} current={group === own.group} asChild>
                    <ViewLink
                      href={reportAddress(path, { ...chosen, group: i === 0 ? '' : group })}
                      offline={t('choices.offline')}
                    >
                      {t(`tabs.${group}`)}
                    </ViewLink>
                  </PageTab>
                ))}
              </PageTabs>
            ),
          })}
      choices={{ path, chosen, selects, period: await periodChoices(asked) }}
      usable={days !== undefined}
    >
      <Figures
        report={report}
        own={own}
        asked={asked}
        allRows={allRows}
        allRowsHref={reportAddress(path, { ...chosen, rows: 'all' })}
        confirmedHref={
          opensReport(screen.principal.permissions, 'fulfilment')
            ? reportAddress(reportPath('fulfilment'), chosenOf(asked))
            : undefined
        }
      />
    </ReportPage>
  );
}

/** The report's figures, read here so that the page around them does not wait. */
async function Figures({
  report,
  own: { group, segment, kind },
  asked: { entityId, asked, now },
  allRows,
  allRowsHref,
  confirmedHref,
}: {
  report: PageReport;
  own: Own;
  asked: ReportAsked;
  allRows: boolean;
  allRowsHref: ReturnType<typeof reportAddress>;
  /** Time to deliver orders for the same days, which lists the orders confirmed in them. */
  confirmedHref: ReturnType<typeof reportAddress> | undefined;
}): Promise<ReactNode> {
  const { period } = asked;
  const input = {
    entityId,
    period,
    // The day the header names, though midnight passes before the last figure is read.
    today: istCalendarDate(now),
    filters: {
      ...(period === 'dates' ? { from: asked.from, to: asked.to } : {}),
      ...(group === undefined ? {} : { groupBy: group }),
      ...(segment === undefined ? {} : { segment }),
      ...(kind === undefined ? {} : { kind }),
    },
  };
  if (report === 'funnel') {
    // Asked for at once and waited for apart: the days on the page come first.
    const earlier = readLeadsAndOrdersBefore(input);
    const confirmed = readOrdersConfirmed(input);
    return (
      <ReportOf answer={await readLeadsAndOrders(input)}>
        {(answer) => (
          <LeadsReport
            report={answer}
            earlier={earlier}
            confirmed={confirmed}
            period={period}
            allRows={allRows}
            allRowsHref={allRowsHref}
            confirmedHref={confirmedHref}
          />
        )}
      </ReportOf>
    );
  }
  const compared =
    report === 'quote_to_order' || report === 'fulfilment' || report === 'project_cycle';
  const earlier = compared ? readReportBefore({ ...input, report }) : undefined;
  return (
    <ReportOf answer={await readReportPage({ ...input, report })}>
      {(answer) => {
        switch (answer.report) {
          case 'quote_to_order':
            return (
              <QuotesReport
                report={answer}
                earlier={earlier as BeforeOf<'quote_to_order'>}
                period={period}
                allRows={allRows}
                allRowsHref={allRowsHref}
              />
            );
          case 'fulfilment':
            return (
              <DeliveryReport
                report={answer}
                earlier={earlier as BeforeOf<'fulfilment'>}
                period={period}
              />
            );
          case 'project_cycle':
            return (
              <StepsReport
                report={answer}
                earlier={earlier as BeforeOf<'project_cycle'>}
                period={period}
              />
            );
          case 'loan_status':
            return <LoansReport report={answer} />;
          case 'subsidy_status':
            return <SubsidiesReport report={answer} />;
        }
      }}
    </ReportOf>
  );
}

/** The days before of one report: the read answers the report it was asked for. */
type BeforeOf<R extends ReportBeforeDto['report']> = Promise<
  ActionResult<Extract<ReportBeforeDto, { report: R }>>
>;
