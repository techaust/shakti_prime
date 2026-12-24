import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { agentSettings, agentSpendSummary } from '../../../../actions/agents';
import { StartAllAssistants, StopAllAssistants } from '../../../../components/agents/assistant-asks';
import { AssistantsOverview } from '../../../../components/agents/assistants-overview';
import { FailedRead } from '../../../../components/integrations/failed-read';
import { Page } from '../../../../components/shell/page';
import { PageMore } from '../../../../components/shell/page-more';
import { aiProvider } from '../../../../integrations/ai';
import { navRequires } from '../../../../nav';
import {
  canChooseAllCompanies,
  companyNames,
  screenAccess,
  screenTitle,
} from '../../../../screens/access';
import { AGENT_TRACES_REQUIRE } from '../../../../screens/agent-runs';
import { companyParam } from '../../../../screens/customers';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('admin-agents'), (await getTranslations('assistants'))('title'));
}

/**
 * Settings › Assistants: what each assistant may do and what it spends, for the company chosen at
 * the top or every company viewed, and the stop of all of them, always in sight. What an Executive
 * changes is on each one's own page. `?company=` opens one company the person works in (the link
 * of a notice that an assistant asks again).
 */
export default async function AssistantsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('admin-agents'));
  const { principal, access, activeEntityId, can } = screen;
  const asked = companyParam((await searchParams).company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const t = await getTranslations('assistants');
  const at = asked === undefined ? undefined : { entityId: asked };
  const [settings, spend] = await Promise.all([agentSettings(at), agentSpendSummary(at)]);
  const level = asked ?? activeEntityId;
  const names = companyNames(access);
  const company = level === undefined ? undefined : names[level];
  // The switches of the group are set only while every company is viewed (ADR 0016).
  const mayStop = settings.ok && (settings.data.entityId !== null || settings.data.coversGroup);
  return (
    <Page
      title={t('title')}
      description={
        company === undefined ? t('introGroup') : t('introCompany', { company })
      }
      secondary={
        mayStop && settings.data.allEnabled ? (
          <StopAllAssistants entityId={settings.data.entityId} company={company} />
        ) : undefined
      }
      more={
        AGENT_TRACES_REQUIRE.every((g) => can(g.key, g.scope)) ? (
          <PageMore
            label={t('more')}
            items={[{ id: 'runs', label: t('openRuns'), href: '/admin/agents/runs' }]}
          />
        ) : undefined
      }
    >
      {settings.ok ? (
        <AssistantsOverview
          settings={settings.data}
          spend={spend}
          asked={asked}
          company={company}
          companies={names}
          connected={aiProvider().claudeAvailable}
          start={
            mayStop ? (
              <StartAllAssistants entityId={settings.data.entityId} company={company} />
            ) : undefined
          }
          canSetAutonomy={can('agents.autonomy.write', 'all')}
          canSignOff={can('agents.promotion.signoff', 'all')}
          canStopVoice={can('admin.flags.write', 'all')}
          canChooseAll={canChooseAllCompanies(screen)}
        />
      ) : (
        <FailedRead failure={firstFailure(settings)} />
      )}
    </Page>
  );
}
