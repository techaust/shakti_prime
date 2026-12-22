import { IdSchema } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { agentRunTrace } from '../../../../../../actions/agent-runs';
import { AgentRunTrace } from '../../../../../../components/agents/agent-run-trace';
import { FailureMessage } from '../../../../../../components/screens/failure';
import { Page } from '../../../../../../components/shell/page';
import { navRequires } from '../../../../../../nav';
import { AGENT_TRACES_REQUIRE, runsHref } from '../../../../../../screens/agent-runs';
import { screenAccess, screenTitle } from '../../../../../../screens/access';
import { companyParam } from '../../../../../../screens/customers';
import { firstFailure } from '../../../../../../screens/result';

export const dynamic = 'force-dynamic';

const REQUIRES = [...navRequires('admin-agents'), ...AGENT_TRACES_REQUIRE];

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(REQUIRES, (await getTranslations('agents.trace'))('title'));
}

/**
 * Admin › Agents › Runs › a run (G6, docs/runs/phase6/g6-phase6-exit.md point 10): what the run was
 * and each model call's masked prompt and answer, as stored, so an Executive can see why an agent
 * did what it did. Opened as the runs list is; the company comes from the list's link.
 */
export default async function AgentRunTracePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, activeEntityId } = await screenAccess(REQUIRES);
  const { id } = await params;
  if (!IdSchema.safeParse(id).success) notFound();
  const asked = companyParam((await searchParams).company);
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined || !principal.entityIds.includes(entityId)) notFound();
  const t = await getTranslations('agents.trace');
  const trace = await agentRunTrace({ entityId, runId: id });
  if (!trace.ok && firstFailure(trace)?.error === 'agent_run_missing') notFound();
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      actions={
        <Button asChild variant="secondary">
          <Link href={runsHref(entityId)}>{t('back')}</Link>
        </Button>
      }
    >
      {trace.ok ? (
        <AgentRunTrace trace={trace.data} />
      ) : (
        <FailureMessage failure={firstFailure(trace)} />
      )}
    </Page>
  );
}
