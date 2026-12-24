import type { AgentSettingsDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { Section } from '@shakti/ui/section';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { agentSettings } from '../../../../../actions/agents';
import { AssistantMore } from '../../../../../components/agents/assistant-asks';
import { AssistantForm } from '../../../../../components/agents/assistant-form';
import { AssistantNotes } from '../../../../../components/agents/assistant-notes';
import { AssistantRecord } from '../../../../../components/agents/assistant-record';
import { AssistantRuns } from '../../../../../components/agents/agent-runs';
import { LimitNote, WorkList } from '../../../../../components/agents/assistant-work';
import { PrintButton } from '../../../../../components/agents/print-button';
import { PrintSheet } from '../../../../../components/agents/print-sheet';
import { CompanyBox, type CompanyChoice } from '../../../../../components/integrations/company-box';
import { FailedRead } from '../../../../../components/integrations/failed-read';
import { Page, type PageProps } from '../../../../../components/shell/page';
import { aiProvider } from '../../../../../integrations/ai';
import { navRequires } from '../../../../../nav';
import {
  canChooseAllCompanies,
  companyNames,
  screenAccess,
  screenTitle,
} from '../../../../../screens/access';
import { AGENT_TRACES_REQUIRE } from '../../../../../screens/agent-runs';
import { moneyFromPaise } from '../../../../../screens/agents';
import {
  ASSISTANT_VIEWS,
  assistantHref,
  assistantOf,
  assistantView,
  levelOf,
  standingOf,
  type AssistantView,
} from '../../../../../screens/assistants';
import { agentNameKey } from '../../../../../screens/contract-values';
import { companyParam } from '../../../../../screens/customers';
import { formatRupees } from '../../../../../screens/format';
import { firstFailure } from '../../../../../screens/result';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ agent: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const agent = assistantOf((await params).agent);
  if (agent === undefined) return {};
  const names = await getTranslations('agents.names');
  return screenTitle(navRequires('admin-agents'), names(agentNameKey(agent)));
}

/**
 * Settings › Assistants › one assistant (docs/runs/phase7/vs-settings-systems.md points 5 to 7),
 * in three views the address names: what it may do and its daily limit, at a company or for every
 * one; its record in one company; and what it did, for whoever reads the runs. Opened with either
 * agent control. A General Manager reads the first view without its boxes, and may stop it.
 */
export default async function AssistantPage({ params, searchParams }: Props) {
  const agent = assistantOf((await params).agent);
  if (agent === undefined) notFound();
  const screen = await screenAccess(navRequires('admin-agents'));
  const { principal, access, activeEntityId, can } = screen;
  const query = await searchParams;
  const view = assistantView(query.view);
  const mayRead = AGENT_TRACES_REQUIRE.every((g) => can(g.key, g.scope));
  if (view === 'runs' && !mayRead) notFound();
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();

  const t = await getTranslations('systems.assistant');
  const names = companyNames(access);
  const several = principal.entityIds.length > 1;
  // What holds for every company is read, and so offered, only while they all are viewed.
  const whole = asked === undefined || several ? await agentSettings() : undefined;
  const coversGroup = whole?.ok === true && whole.data.coversGroup;
  const first = activeEntityId ?? principal.entityIds[0];
  const company =
    asked ?? (view === 'settings' && (coversGroup || !several) ? activeEntityId : first);
  const settings =
    company === undefined || (whole !== undefined && company === activeEntityId)
      ? (whole ?? (await agentSettings()))
      : await agentSettings({ entityId: company });
  const title = (await getTranslations('agents.names'))(agentNameKey(agent));
  const setting = settings.ok ? settings.data.agents.find((a) => a.agent === agent) : undefined;
  const companyName = company === undefined ? undefined : names[company];

  const choice = (id: number): CompanyChoice => ({
    value: String(id),
    label: names[id] ?? String(id),
    href: assistantHref(agent, { view, company: id }),
  });
  const box = !several ? null : (
    <CompanyBox
      label={t('company')}
      value={company === undefined ? '' : String(company)}
      choices={[
        ...(view === 'settings' && coversGroup
          ? [{ value: '', label: t('allCompanies'), href: assistantHref(agent) }]
          : []),
        ...principal.entityIds.map(choice),
      ]}
    />
  );
  const mayStop =
    setting?.enabled === true &&
    settings.ok &&
    settings.data.allEnabled &&
    (settings.data.entityId !== null || settings.data.coversGroup);
  const header = {
    title,
    description: t(`about.${agentNameKey(agent)}`),
    back: { href: '/admin/agents', label: t('back') },
    badge:
      setting === undefined || !settings.ok ? undefined : (
        <Working setting={setting} settings={settings.data} />
      ),
    tabs: (
      <Views
        agent={agent}
        view={view}
        // The company goes from view to view; the group has no record and no runs of its own.
        company={company}
        views={ASSISTANT_VIEWS.filter((v) => v !== 'runs' || mayRead)}
      />
    ),
    more: mayStop ? (
      <span className="print:hidden">
        <AssistantMore agent={agent} entityId={settings.data.entityId} company={companyName} stop />
      </span>
    ) : undefined,
  } satisfies Partial<PageProps>;

  if (setting === undefined || !settings.ok) {
    return (
      <Page {...header} width="detail">
        <FailedRead failure={firstFailure(settings)} />
      </Page>
    );
  }
  if (view === 'record') {
    return (
      <PrintSheet>
        <Page
          {...header}
          width="detail"
          secondary={agent === 'agent:chief' ? undefined : <PrintButton label={t('print')} />}
        >
          <AssistantRecord
            agent={agent}
            setting={setting}
            settings={settings.data}
            company={{ id: company ?? 0, name: companyName ?? '' }}
            box={box}
            query={query}
          />
        </Page>
      </PrintSheet>
    );
  }
  if (view === 'runs') {
    return (
      <Page {...header} width="detail">
        <AssistantRuns
          agent={agent}
          entityId={company ?? 0}
          href={assistantHref(agent, { view, company })}
          box={box}
          query={query}
        />
      </Page>
    );
  }
  const canSetAutonomy = can('agents.autonomy.write', 'all');
  const savable = settings.data.entityId !== null || settings.data.coversGroup;
  const before = (
    <>
      {box}
      {canSetAutonomy && settings.data.entityId !== null && !coversGroup ? (
        <p className="text-text-muted">
          {t(canChooseAllCompanies(screen) ? 'groupChoice' : 'groupElse')}
        </p>
      ) : null}
      <AssistantNotes
        setting={setting}
        settings={settings.data}
        company={companyName}
        connected={aiProvider().claudeAvailable}
        mayStop={savable}
        canSetAutonomy={canSetAutonomy}
        canChooseAll={canChooseAllCompanies(screen)}
      />
    </>
  );
  const canSignOff = can('agents.promotion.signoff', 'all');
  if (canSetAutonomy && savable) {
    return (
      <AssistantForm
        {...header}
        key={`${agent} ${String(company)}`}
        setting={setting}
        settings={settings.data}
        company={companyName}
        before={before}
        canSignOff={canSignOff}
      />
    );
  }
  return (
    <Page {...header} width="detail">
      {before}
      <WorkList
        setting={setting}
        settings={settings.data}
        company={companyName}
        canSignOff={canSignOff}
      />
      <Section title={t('limit')}>
        <p className="font-semibold">
          {setting.dailySpendCapPaise === null
            ? t('noLimitSet')
            : t('limitRead', { limit: formatRupees(moneyFromPaise(setting.dailySpendCapPaise)) })}
        </p>
        <p className="text-text-muted">
          <LimitNote setting={setting} company={companyName} canSet={false} />
        </p>
      </Section>
      <p className="text-text-muted">{(await getTranslations('assistants'))('readOnly')}</p>
    </Page>
  );
}

/** Whether it works at all, beside its name. */
async function Working({
  setting,
  settings,
}: {
  setting: AgentSettingsDto['agents'][number];
  settings: AgentSettingsDto;
}) {
  const t = await getTranslations('systems.assistant');
  const page = await getTranslations('assistants');
  if (setting.stopped || !settings.allEnabled) {
    return <StatusBadge tone="danger">{page('stopped')}</StatusBadge>;
  }
  const standing = standingOf(setting);
  if (standing.state === 'no_limit') {
    return <StatusBadge tone="warning">{page('offNoLimit')}</StatusBadge>;
  }
  if (standing.state === 'some_companies') {
    return (
      <StatusBadge tone="success">{page('inCompanies', { count: standing.companies })}</StatusBadge>
    );
  }
  const practises =
    setting.actionTypes.length > 0 && setting.actionTypes.every((k) => levelOf(k) === 'shadow');
  return practises ? (
    <StatusBadge tone="neutral">{t('practises')}</StatusBadge>
  ) : (
    <StatusBadge tone="success">{t('working')}</StatusBadge>
  );
}

async function Views({
  agent,
  view,
  company,
  views,
}: {
  agent: Parameters<typeof assistantHref>[0];
  view: AssistantView;
  company: number | undefined;
  views: readonly AssistantView[];
}): Promise<ReactNode> {
  const t = await getTranslations('systems.assistant.tabs');
  return (
    <div className="print:hidden">
      <PageTabs label={t('label')}>
        {views.map((v) => (
          <PageTab key={v} asChild current={v === view}>
            <Link href={assistantHref(agent, { view: v, company })}>{t(v)}</Link>
          </PageTab>
        ))}
      </PageTabs>
    </div>
  );
}
