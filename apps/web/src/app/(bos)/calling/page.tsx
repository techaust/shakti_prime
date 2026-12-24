import { Button } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { listCallQueue, listTeamQueues, loadCallingTeam } from '../../../actions/calling';
import { loadLeadPage } from '../../../actions/leads-page';
import { CallingScreen } from '../../../components/calling/calling-screen';
import { TeamQueues } from '../../../components/calling/team-queues';
import { FailureMessage } from '../../../components/screens/failure';
import { Page } from '../../../components/shell/page';
import { navRequires } from '../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../screens/access';
import { inShownOrder, MY_CALLS_HREF } from '../../../screens/calling';
import { companyParam } from '../../../screens/customers';
import { firstFailure } from '../../../screens/result';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('calling'), (await getTranslations('calling'))('title'));
}

/**
 * Calling (`/calling`, PRD TEL-01, docs/runs/phase7/vs-leads.md, points 3 and 7): one lead at a
 * time, with the queue beside it. A team lead (`calls.log` at team scope or wider) opens on their
 * team, a caller's queue from there (`?caller=<id>&company=<id>`), and their own calls from the
 * header (`?view=mine`).
 */
export default async function CallingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, can } = await screenAccess(navRequires('calling'));
  const query = await searchParams;
  const t = await getTranslations('calling');
  const canTeam = can('calls.log', 'team');
  const callerParam = typeof query.caller === 'string' ? query.caller : undefined;
  const callerId =
    canTeam && callerParam !== undefined && UUID.test(callerParam) && callerParam !== principal.id
      ? callerParam
      : undefined;
  const mine = !canTeam || query.view === 'mine' || callerParam === principal.id;
  const companies = companyNames(access);

  if (callerId === undefined && !mine) {
    const team = await loadCallingTeam({});
    return (
      <Page
        title={t('title')}
        description={t('teamIntro')}
        secondary={
          <Button asChild variant="secondary">
            <Link href={MY_CALLS_HREF}>{t('myCalls')}</Link>
          </Button>
        }
      >
        {team.ok ? (
          <TeamQueues
            team={team.data}
            companies={companies}
            showCompany={principal.entityIds.length > 1}
          />
        ) : (
          <FailureMessage failure={firstFailure(team)} />
        )}
      </Page>
    );
  }

  const entityId = callerId === undefined ? undefined : companyParam(query.company);
  const [queue, members] = await Promise.all([
    listCallQueue({
      limit: 50,
      ...(callerId === undefined ? {} : { callerId }),
      ...(entityId === undefined ? {} : { entityId }),
    }),
    callerId === undefined ? undefined : listTeamQueues(entityId === undefined ? {} : { entityId }),
  ]);
  const back = canTeam ? { href: '/calling' as const, label: t('backToTeam') } : undefined;
  if (!queue.ok) {
    return (
      <Page title={t('title')} back={back}>
        <FailureMessage failure={firstFailure(queue)} />
      </Page>
    );
  }
  const first = inShownOrder(queue.data.items)[0];
  const lead =
    first === undefined
      ? undefined
      : await loadLeadPage({ entityId: first.entityId, opportunityId: first.opportunityId });
  const callerName =
    members?.ok === true
      ? members.data.find((m) => m.callerId === callerId)?.callerName
      : undefined;
  return (
    <CallingScreen
      key={callerId ?? 'mine'}
      initialQueue={queue.data}
      initialLead={lead?.ok === true ? lead.data : null}
      companies={companies}
      severalCompanies={principal.entityIds.length > 1}
      {...(callerId === undefined ? {} : { callerId })}
      {...(callerName === undefined ? {} : { callerName })}
      {...(entityId === undefined ? {} : { entityId })}
      {...(back === undefined ? {} : { back })}
    />
  );
}
