import { AGENT_ROLE_KEYS, AGENT_RUN_OUTCOMES } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { agentRuns } from '../../../../../actions/agent-runs';
import { AgentRuns } from '../../../../../components/agents/agent-runs';
import { FailureMessage } from '../../../../../components/screens/failure';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { AGENT_TRACES_REQUIRE, runsQuery } from '../../../../../screens/agent-runs';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { firstFailure } from '../../../../../screens/result';

export const dynamic = 'force-dynamic';

const REQUIRES = [...navRequires('admin-agents'), ...AGENT_TRACES_REQUIRE];

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(REQUIRES, (await getTranslations('agents.runs'))('title'));
}

/**
 * Admin › Agents › Runs (G6, docs/runs/phase6/g6-phase6-exit.md point 10): one company's agent runs
 * of the last 30 days, by agent and outcome, each with its trace when one is kept. Opened with
 * Admin › Agents' control, the audit trail and the Executive's agent control (an Executive); no
 * menu entry, only Admin › Agents' link.
 */
export default async function AgentRunsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { access, activeEntityId } = await screenAccess(REQUIRES);
  const t = await getTranslations('agents.runs');
  const query = runsQuery(await searchParams, {
    entityIds: access.entities.map((e) => e.entityId),
    fallbackEntityId: activeEntityId ?? access.entities[0]?.entityId,
    agents: AGENT_ROLE_KEYS,
    outcomes: AGENT_RUN_OUTCOMES,
  });
  const { entityId } = query;
  const page =
    entityId === undefined
      ? undefined
      : await agentRuns({
          entityId,
          ...(query.agent === undefined ? {} : { agent: query.agent }),
          ...(query.outcome === undefined ? {} : { outcome: query.outcome }),
          ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
        });
  const companyName = access.entities.find((e) => e.entityId === entityId)?.entityName;
  return (
    <Page
      title={t('title')}
      description={
        companyName === undefined ? t('intro') : t('introCompany', { company: companyName })
      }
      actions={
        <Button asChild variant="secondary">
          <Link href="/admin/agents">{t('back')}</Link>
        </Button>
      }
    >
      {page === undefined || entityId === undefined ? null : page.ok ? (
        <AgentRuns
          page={page.data}
          query={query}
          entityId={entityId}
          agents={AGENT_ROLE_KEYS}
          outcomes={AGENT_RUN_OUTCOMES}
        />
      ) : (
        <FailureMessage failure={firstFailure(page)} />
      )}
    </Page>
  );
}
