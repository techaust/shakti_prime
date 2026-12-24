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
import {
  inShownOrder,
  memberOf,
  memberTeamInput,
  MY_CALLS_HREF,
  queueInput,
} from '../../../screens/calling';
import { firstFailure } from '../../../screens/result';

export const dynamic = 'force-dynamic';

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
  const member = canTeam ? memberOf(query.caller, query.company, principal.id) : undefined;
  const own = typeof query.caller === 'string' && query.caller.toLowerCase() === principal.id;
  const mine = !canTeam || query.view === 'mine' || own;
  const companies = companyNames(access);

  if (member === undefined && !mine) {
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

  const [queue, members] = await Promise.all([
    listCallQueue(queueInput(member)),
    member === undefined ? undefined : listTeamQueues(memberTeamInput(member)),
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
      ? members.data.find((m) => m.callerId === member?.callerId)?.callerName
      : undefined;
  const company =
    member?.entityId === undefined || principal.entityIds.length < 2
      ? undefined
      : companies[member.entityId];
  return (
    <CallingScreen
      key={member?.callerId ?? 'mine'}
      initialQueue={queue.data}
      initialLead={lead?.ok === true ? lead.data : null}
      companies={companies}
      severalCompanies={principal.entityIds.length > 1}
      {...(member === undefined ? {} : { member })}
      {...(callerName === undefined
        ? {}
        : {
            callerName:
              company === undefined ? callerName : t('personIn', { name: callerName, company }),
          })}
      {...(back === undefined ? {} : { back })}
    />
  );
}
