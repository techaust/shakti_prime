import type { Metadata } from 'next';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { AssistantRuns } from '../../../../../components/agents/agent-runs';
import { CompanyBox } from '../../../../../components/integrations/company-box';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { AGENT_TRACES_REQUIRE } from '../../../../../screens/agent-runs';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { companyParam } from '../../../../../screens/customers';

export const dynamic = 'force-dynamic';

const REQUIRES = [...navRequires('admin-agents'), ...AGENT_TRACES_REQUIRE];

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(REQUIRES, (await getTranslations('agents.runs'))('title'));
}

/**
 * Settings › Assistants › What they did (docs/runs/phase7/vs-settings-systems.md point 7): every
 * assistant's runs of the last 30 days in one company. One assistant's own stand on its page. For
 * people who read the activity log and set what assistants may do.
 */
export default async function AssistantRunsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { access, activeEntityId, principal } = await screenAccess(REQUIRES);
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const names = companyNames(access);
  const t = await getTranslations('agents.runs');
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      back={{ href: '/admin/agents', label: t('back') }}
    >
      <AssistantRuns
        entityId={entityId}
        href={`/admin/agents/runs?company=${String(entityId)}` as Route}
        query={query}
        box={
          principal.entityIds.length > 1 ? (
            <CompanyBox
              label={t('companyFilter')}
              value={String(entityId)}
              choices={principal.entityIds.map((id) => ({
                value: String(id),
                label: names[id] ?? String(id),
                href: `/admin/agents/runs?company=${String(id)}` as Route,
              }))}
            />
          ) : null
        }
      />
    </Page>
  );
}
