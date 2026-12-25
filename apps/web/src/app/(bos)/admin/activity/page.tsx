import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listAuditLog, listAuditPeople } from '../../../../actions/admin';
import { ActivityFilters } from '../../../../components/activity/activity-filters';
import { ActivityList } from '../../../../components/activity/activity-list';
import { FailedRead } from '../../../../components/integrations/failed-read';
import { Page } from '../../../../components/shell/page';
import { screenNames } from '../../../../help/screen-names';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { navRequires } from '../../../../nav';
import { peopleNamed, programNames } from '../../../../observability/activity-names';
import { activityAsked } from '../../../../screens/audit';
import { agentNameKey } from '../../../../screens/contract-values';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('admin-activity'), (await getTranslations('activity'))('title'));
}

/**
 * Settings › Activity log (`audit.read`): what was done and by whom, newest first, over the last
 * seven days or the dates of the address (`?from=&to=`), narrowed by result, action and person.
 * The database decides which rows each person reads.
 */
export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { access } = await screenAccess(navRequires('admin-activity'));
  const t = await getTranslations('activity');
  const { dates, asked, person } = activityAsked(await searchParams, new Date());
  const people = await listAuditPeople({ from: asked.from, to: asked.to });
  // Someone who did nothing in these dates cannot be asked for: the box then says Anyone.
  const actor = people.ok ? people.data.find((p) => p.id === person)?.id : undefined;
  const input = {
    ...asked,
    ...(actor === undefined ? {} : { actorPrincipalId: actor }),
    limit: 50,
  };
  const page = await listAuditLog(input);
  const agents = await getTranslations('agents.names');
  const programs = programNames((agent) => agents(agentNameKey(agent)), t('system'));
  return (
    <Page title={t('title')} description={t('intro')}>
      {page.ok && people.ok ? (
        <>
          <ActivityFilters
            from={dates.from}
            to={dates.to}
            people={peopleNamed(people.data, programs)}
          />
          <ActivityList
            key={JSON.stringify(input)}
            initial={page.data}
            asked={input}
            companies={companyNames(access)}
            programs={programs}
            screenNames={screenNames()}
          />
        </>
      ) : (
        <FailedRead failure={firstFailure(page, people)} />
      )}
    </Page>
  );
}
