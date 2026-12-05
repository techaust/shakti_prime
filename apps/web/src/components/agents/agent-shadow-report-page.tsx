import { Button } from '@shakti/ui';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { orchestratorReport, sizingReport } from '../../actions/agent-runs';
import { navRequires } from '../../nav';
import { companyNames, screenAccess } from '../../screens/access';
import { formatDate } from '../../screens/format';
import { firstFailure } from '../../screens/result';
import { sampleHref, sampleQuery } from '../../screens/shadow-report';
import { FailureMessage } from '../screens/failure';
import { Page } from '../shell/page';
import { ProposalFigures, SpendPerLead } from './shadow-pack-figures';

/** The two agents with a G6 shadow report, by the path segment of their page. */
export type Phase6ReportAgent = 'sizing' | 'orchestrator';

/** Each agent's page title and introduction under `agents.phase6Report`. */
export const PHASE6_REPORT_TITLE = {
  sizing: 'sizingTitle',
  orchestrator: 'orchestratorTitle',
} as const satisfies Record<Phase6ReportAgent, string>;

const INTRO = {
  sizing: 'sizingIntro',
  orchestrator: 'orchestratorIntro',
} as const satisfies Record<Phase6ReportAgent, string>;

/**
 * Admin › Agents › the Sizing & Quote agent's or the Orchestrator's shadow report (G6,
 * docs/runs/phase6/g6-phase6-exit.md point 11): for the company and period the address names,
 * else the viewer's company and the last 30 days in India, its suggestions per kind compared with
 * what the team did, what the checks refused, the Sizing agent's spending per lead, and the way to
 * its suggestions to review. Opened, as Admin › Agents is, with either agent control.
 */
export async function AgentShadowReportPage({
  agent,
  searchParams,
}: {
  agent: Phase6ReportAgent;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { access, activeEntityId } = await screenAccess(navRequires('admin-agents'));
  const t = await getTranslations('agents.phase6Report');
  const companies = companyNames(access);
  const query = sampleQuery(
    await searchParams,
    access.entities.map((e) => e.entityId),
    activeEntityId ?? access.entities[0]?.entityId,
    new Date(),
  );
  const { entityId } = query;
  const read = agent === 'sizing' ? sizingReport : orchestratorReport;
  const report =
    entityId === undefined ? undefined : await read({ entityId, from: query.from, to: query.to });
  return (
    <Page
      title={t(PHASE6_REPORT_TITLE[agent])}
      description={t(INTRO[agent])}
      actions={
        <Button asChild variant="secondary">
          <Link href="/admin/agents">{t('back')}</Link>
        </Button>
      }
    >
      {report === undefined || entityId === undefined ? null : report.ok ? (
        <div className="flex flex-col gap-6" data-testid="phase6-report">
          <section aria-labelledby="report-period" className="flex flex-col gap-2">
            <h2 id="report-period" className="text-h3">
              {t('period', {
                company: companies[entityId] ?? '',
                from: formatDate(report.data.from),
                to: formatDate(report.data.to),
              })}
            </h2>
            <p className="text-text-muted text-sm">{t('periodNote')}</p>
            <p>
              <Link
                href={sampleHref(agent, report.data.entityId, report.data.from, report.data.to)}
              >
                {t('openSample')}
              </Link>
            </p>
          </section>
          <ProposalFigures
            id="report-proposals"
            heading={t('proposalsHeading')}
            proposals={report.data.proposals}
            compared={report.data.compared}
          />
          {agent === 'orchestrator' ? (
            <p className="text-text-muted text-sm">{t('alertsOpen')}</p>
          ) : null}
          {report.data.spend === null ? null : (
            <SpendPerLead id="report-spend" spend={report.data.spend} />
          )}
        </div>
      ) : (
        <FailureMessage failure={firstFailure(report)} />
      )}
    </Page>
  );
}
