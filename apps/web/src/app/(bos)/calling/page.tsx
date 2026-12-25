import { Button } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { listCallQueue, listTeamQueues, loadCallingTeam } from '../../../actions/calling';
import { loadLeadPage } from '../../../actions/leads-page';
import { CallingScreen } from '../../../components/calling/calling-screen';
import { TeamQueues } from '../../../components/calling/team-queues';
import { PartFailure } from '../../../components/calling/signal';
import { DrawnFor } from '../../../components/shell/drawn-for';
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
import { isInTeam } from '../../../screens/in-team';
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
  const mine = !canTeam || query.view === 'mine' || query.caller === principal.id;
  const companies = companyNames(access);
  const several = principal.entityIds.length > 1;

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
            showCompany={several}
            inTeam={can('calls.log', 'entity') || isInTeam(principal, principal.entityIds)}
          />
        ) : (
          <PartFailure failure={firstFailure(team)} />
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
        <PartFailure failure={firstFailure(queue)} />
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
    member?.entityId === undefined || !several ? undefined : companies[member.entityId];
  return (
    <DrawnFor>
      <CallingScreen
        key={member === undefined ? 'mine' : `${member.callerId}-${String(member.entityId)}`}
        initialQueue={queue.data}
        initialLead={lead?.ok === true ? lead.data : null}
        companies={companies}
        severalCompanies={several}
        {...(member === undefined ? {} : { member })}
        {...(callerName === undefined
          ? {}
          : {
              callerName:
                company === undefined ? callerName : t('viewingIn', { name: callerName, company }),
            })}
        {...(back === undefined ? {} : { back })}
      />
    </DrawnFor>
  );
}
