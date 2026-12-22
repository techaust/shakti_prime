import { Button, DateInput, Field, Select } from '@shakti/ui';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { orchestratorReport, sizingReport } from '../../actions/agent-runs';
import { navRequires } from '../../nav';
import { companyNames, screenAccess } from '../../screens/access';
import { formatDate } from '../../screens/format';
import { firstFailure } from '../../screens/result';
import { askedPeriodProblem, dayParam, sampleHref, sampleQuery } from '../../screens/shadow-report';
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
 * docs/runs/phase6/g6-phase6-exit.md point 11): for the company and period chosen on its form
 * (sent in the address, so the page needs no script of its own), else the viewer's company and the
 * last 30 days in India, its suggestions per kind compared with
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
  const filters = await getTranslations('agents.shadow.filters');
  const companies = companyNames(access);
  const params = await searchParams;
  const query = sampleQuery(
    params,
    access.entities.map((e) => e.entityId),
    activeEntityId ?? access.entities[0]?.entityId,
    new Date(),
  );
  const { entityId } = query;
  const problem = askedPeriodProblem(params);
  const fromProblem =
    problem === 'periodTooLong' ||
    (problem === 'periodMissing' && dayParam(params.from) === undefined);
  const toProblem =
    problem === 'periodTooLong' ||
    problem === 'periodReversed' ||
    (problem === 'periodMissing' && dayParam(params.from) !== undefined);
  const message = problem === undefined ? undefined : filters(problem);
  const read = agent === 'sizing' ? sizingReport : orchestratorReport;
  const report =
    entityId === undefined || problem !== undefined
      ? undefined
      : await read({ entityId, from: query.from, to: query.to });
  const formId = `phase6-${agent}`;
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
      {entityId === undefined ? null : (
        <form
          method="get"
          className="border-border bg-surface grid gap-3 rounded-lg border p-4 sm:grid-cols-3 lg:items-start"
          noValidate
        >
          <Field id={`${formId}-company`} label={filters('company')}>
            <Select name="company" defaultValue={String(entityId)}>
              {Object.entries(companies).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            id={`${formId}-from`}
            label={filters('from')}
            helper={filters('dateHelper')}
            error={fromProblem ? message : undefined}
          >
            <DateInput
              name="from"
              defaultValue={dayParam(params.from) ?? query.from}
              invalid={fromProblem ? true : undefined}
            />
          </Field>
          <Field
            id={`${formId}-to`}
            label={filters('to')}
            helper={filters('dateHelper')}
            error={toProblem ? message : undefined}
            actions={<Button type="submit">{filters('apply')}</Button>}
          >
            <DateInput
              name="to"
              defaultValue={dayParam(params.to) ?? query.to}
              invalid={toProblem ? true : undefined}
            />
          </Field>
        </form>
      )}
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
