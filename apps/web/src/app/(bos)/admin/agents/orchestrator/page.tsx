import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import {
  AgentShadowReportPage,
  PHASE6_REPORT_TITLE,
} from '../../../../../components/agents/agent-shadow-report-page';
import { navRequires } from '../../../../../nav';
import { screenTitle } from '../../../../../screens/access';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('admin-agents'),
    (await getTranslations('agents.phase6Report'))(PHASE6_REPORT_TITLE.orchestrator),
  );
}

/** Admin › Agents › the Project Orchestrator’s report (G6, docs/runs/phase6/g6-phase6-exit.md point 11). */
export default function OrchestratorReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <AgentShadowReportPage agent="orchestrator" searchParams={searchParams} />;
}
