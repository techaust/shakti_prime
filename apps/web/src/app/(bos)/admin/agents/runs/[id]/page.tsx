import { IdSchema } from '@shakti/contracts';
import { Button, StatusBadge } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { agentRunTrace } from '../../../../../../actions/agent-runs';
import { AgentRunTrace } from '../../../../../../components/agents/agent-run-trace';
import { FailedRead } from '../../../../../../components/integrations/failed-read';
import { Page } from '../../../../../../components/shell/page';
import { navRequires } from '../../../../../../nav';
import { AGENT_TRACES_REQUIRE, RUN_TONE, subjectHref } from '../../../../../../screens/agent-runs';
import { companyNames, screenAccess, screenTitle } from '../../../../../../screens/access';
import { actionTypeName } from '../../../../../../screens/agents';
import { assistantHref } from '../../../../../../screens/assistants';
import { agentNameKey } from '../../../../../../screens/contract-values';
import { companyParam } from '../../../../../../screens/customers';
import { firstFailure } from '../../../../../../screens/result';

export const dynamic = 'force-dynamic';

const REQUIRES = [...navRequires('admin-agents'), ...AGENT_TRACES_REQUIRE];

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(REQUIRES, (await getTranslations('agents.trace'))('title'));
}

/**
 * Settings › Assistants › What it did › one run (docs/runs/phase7/vs-settings-systems.md point 7):
 * what the run was for, how it ended and why, and, folded, each question the assistant asked the
 * AI with its answer, masked as they are stored. Opened as the list is, whose link names the company.
 */
export default async function AgentRunPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, activeEntityId } = await screenAccess(REQUIRES);
  const { id } = await params;
  if (!IdSchema.safeParse(id).success) notFound();
  const asked = companyParam((await searchParams).company);
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined || !principal.entityIds.includes(entityId)) notFound();
  const t = await getTranslations('agents.trace');
  const agents = await getTranslations('agents');
  const trace = await agentRunTrace({ entityId, runId: id });
  if (!trace.ok) {
    if (trace.error === 'agent_run_missing') notFound();
    return (
      <Page
        title={t('title')}
        width="detail"
        back={{ href: '/admin/agents/runs', label: t('back') }}
      >
        <FailedRead failure={firstFailure(trace)} />
      </Page>
    );
  }
  const { run } = trace.data;
  const kind = actionTypeName(run.actionType);
  return (
    <Page
      width="detail"
      title={kind === undefined ? agents('copilot.suggestion') : agents(`actionTypes.${kind}`)}
      badge={
        <StatusBadge tone={RUN_TONE[run.outcome]}>{agents(`outcome.${run.outcome}`)}</StatusBadge>
      }
      back={{
        href: assistantHref(run.agent, { view: 'runs', company: entityId }),
        label: t('back'),
      }}
      secondary={
        run.subject === null ? undefined : (
          <Button asChild variant="secondary">
            <Link href={subjectHref(entityId, run.subject)}>{t(`open.${run.subject.type}`)}</Link>
          </Button>
        )
      }
    >
      <AgentRunTrace
        trace={trace.data}
        agent={agents(`names.${agentNameKey(run.agent)}`)}
        company={companyNames(access)[entityId] ?? ''}
      />
    </Page>
  );
}
