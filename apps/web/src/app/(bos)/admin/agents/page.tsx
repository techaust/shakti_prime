import { Button } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { agentSettings } from '../../../../actions/agents';
import { AgentsScreen } from '../../../../components/agents/agents-screen';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { aiProvider } from '../../../../integrations/ai';
import { navRequires } from '../../../../nav';
import { AGENT_TRACES_REQUIRE } from '../../../../screens/agent-runs';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('admin-agents'), (await getTranslations('agents'))('admin.title'));
}

/**
 * Admin › Agents (docs/03-roadmap-appendix/phase1.md §7.1): the kill switches for an Executive or a GM
 * (`agents.killswitch`), and for an Executive (`agents.autonomy.write`) each agent's autonomy, its
 * daily spending limit and the autonomy of each action type, at the company chosen at the top or
 * for the whole group; and a way to the Triage agent's shadow report (A1), the Caller
 * Co-pilot's (A2) and the WhatsApp Concierge's (A3). At a company each action type shows its
 * promotion figures, the Executive's Sign off when the rule holds (`agents.promotion.signoff`) and
 * the last time it went back to asking for approval by itself (AU1). G6 adds the Sizing & Quote
 * agent's and the Orchestrator's reports, and, for an Executive, the runs and their traces. What
 * Talk to Shakti costs stands beside them, with the switch that stops it for everyone.
 */
export default async function AgentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('admin-agents'));
  const { principal, access, activeEntityId, can } = screen;
  // AU1: `?company=` opens one company the caller works in (a demotion notice's link).
  const asked = companyParam((await searchParams).company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const t = await getTranslations('agents');
  const settings = await agentSettings(asked === undefined ? undefined : { entityId: asked });
  const level = asked ?? activeEntityId;
  const companyName = level === undefined ? undefined : companyNames(access)[level];
  return (
    <Page
      title={t('admin.title')}
      description={t('admin.intro')}
      actions={
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="secondary">
            <Link href="/admin/agents/shadow">{t('admin.view')}</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/admin/agents/copilot">{t('copilotReport.open')}</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/admin/agents/concierge">{t('conciergeReport.open')}</Link>
          </Button>
          {/* G6: the Sizing & Quote agent's and the Orchestrator's reports, and the runs. */}
          <Button asChild variant="secondary">
            <Link href="/admin/agents/sizing">{t('phase6Report.openSizing')}</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/admin/agents/orchestrator">{t('phase6Report.openOrchestrator')}</Link>
          </Button>
          {AGENT_TRACES_REQUIRE.every((g) => can(g.key, g.scope)) ? (
            <Button asChild variant="secondary">
              <Link href="/admin/agents/runs">{t('runs.open')}</Link>
            </Button>
          ) : null}
        </div>
      }
    >
      {aiProvider().claudeAvailable ? null : (
        <p role="note" className="border-border bg-surface-2 rounded-lg border p-4">
          {t('admin.notConnected')}
        </p>
      )}
      {settings.ok ? (
        <AgentsScreen
          initial={settings.data}
          canSetAutonomy={can('agents.autonomy.write', 'all')}
          canSignOff={can('agents.promotion.signoff', 'all')}
          canStopVoice={can('admin.flags.write', 'all')}
          companyName={companyName}
        />
      ) : (
        <FailureMessage failure={firstFailure(settings)} />
      )}
    </Page>
  );
}
