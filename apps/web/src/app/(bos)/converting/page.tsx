import { Button } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { loadConvertingBoard, loadConvertingTeam } from '../../../actions/converting';
import { loadLeadPage } from '../../../actions/leads-page';
import { ConvertingScreen } from '../../../components/converting/converting-screen';
import { ConvertersTable } from '../../../components/converting/team-table';
import { PartFailure } from '../../../components/calling/signal';
import { DrawnFor } from '../../../components/shell/drawn-for';
import { Page } from '../../../components/shell/page';
import { navRequires } from '../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../screens/access';
import { memberOf } from '../../../screens/calling';
import { boardInput, groupByStage, MY_LEADS_HREF } from '../../../screens/converting';
import { isInTeam } from '../../../screens/in-team';
import { firstFailure } from '../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('converting'), (await getTranslations('converting'))('pageTitle'));
}

/**
 * Converting (`/converting`, PRD TEL-03, docs/runs/phase7/vs-leads.md, points 6 and 7): what to do
 * next, the converter's leads by stage, and the open lead beside them. A team lead (`calls.log` at
 * team scope or wider) opens on their converters, one converter's leads from there
 * (`?owner=<id>&company=<id>`), and their own from the header (`?view=mine`).
 */
export default async function ConvertingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, can } = await screenAccess(navRequires('converting'));
  const query = await searchParams;
  const t = await getTranslations('converting');
  const canTeam = can('calls.log', 'team');
  const member = canTeam ? memberOf(query.owner, query.company, principal.id) : undefined;
  const { callerId: ownerId, entityId } = member ?? {};
  const mine = !canTeam || query.view === 'mine' || query.owner === principal.id;
  const companies = companyNames(access);
  const several = principal.entityIds.length > 1;

  if (ownerId === undefined && !mine) {
    const team = await loadConvertingTeam({});
    return (
      <Page
        title={t('title')}
        description={t('teamIntro')}
        secondary={
          <Button asChild variant="secondary">
            <Link href={MY_LEADS_HREF}>{t('myLeads')}</Link>
          </Button>
        }
      >
        {team.ok ? (
          <ConvertersTable
            people={team.data.people}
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

  const [board, members] = await Promise.all([
    loadConvertingBoard(boardInput({ ownerId, entityId })),
    ownerId === undefined
      ? undefined
      : loadConvertingTeam(entityId === undefined ? {} : { entityId }),
  ]);
  const back = canTeam ? { href: '/converting' as const, label: t('backToTeam') } : undefined;
  if (!board.ok) {
    return (
      <Page title={t('title')} back={back}>
        <PartFailure failure={firstFailure(board)} />
      </Page>
    );
  }
  // It opens on the first thing to do; with nothing to do, on the first of all the leads.
  const first = board.data.actions[0] ?? groupByStage(board.data.leads)[0]?.leads[0];
  const lead =
    first === undefined
      ? undefined
      : await loadLeadPage({ entityId: first.entityId, opportunityId: first.opportunityId });
  const ownerName =
    members?.ok === true ? members.data.people.find((m) => m.userId === ownerId)?.name : undefined;
  const company = entityId === undefined || !several ? undefined : companies[entityId];
  return (
    <DrawnFor>
      <ConvertingScreen
        key={member === undefined ? 'mine' : `${member.callerId}-${String(entityId)}`}
        initialBoard={board.data}
        initialLead={lead?.ok === true ? lead.data : null}
        companies={companies}
        severalCompanies={several}
        {...(ownerId === undefined ? {} : { ownerId })}
        {...(ownerName === undefined
          ? {}
          : {
              ownerName:
                company === undefined ? ownerName : t('viewingIn', { name: ownerName, company }),
            })}
        {...(entityId === undefined ? {} : { entityId })}
        {...(back === undefined ? {} : { back })}
      />
    </DrawnFor>
  );
}
