import { hasGrant, STAFF_ROLE_KEYS } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listUsers } from '../../../../actions/admin';
import { listLeftSignIns, listNightClosed, readPersonStanding } from '../../../../actions/hr';
import { listTeamOptions } from '../../../../actions/teams';
import { ClosedLastNight } from '../../../../components/leaving/closed-last-night';
import { LeftSignIns } from '../../../../components/leaving/left-sign-ins';
import { StandingSection } from '../../../../components/leaving/standing';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { UsersScreen } from '../../../../components/users/users-screen';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { navRequires } from '../../../../nav';
import { standingLinks } from '../../../../screens/leaving';
import { visibleNav } from '../../../../screens/menu-access';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('admin-users'), (await getTranslations('users'))('title'));
}

/**
 * Admin › Team members: for a user administrator (`admin.users.write` for the whole group) only;
 * anyone else meets the not-found screen. Invitations and role changes cover the companies being
 * viewed, as the commands require. `?invite=1` (the ⌘K palette's "Invite a person") opens the
 * invite dialog straight away; `?person=` (the Teams page's people, or a team member the palette
 * found) shows them alone. Above the list, whoever left and can still sign in, and whose sign-in the
 * last night closed; for one person who left, what still stands in their name.
 */
export default async function TeamMembersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, can } = await screenAccess(navRequires('admin-users'));
  const t = await getTranslations('users');
  const { invite, person } = await searchParams;
  const only = typeof person === 'string' && UUID.test(person) ? person : undefined;
  const [page, teams, left, closed, standing] = await Promise.all([
    listUsers({ limit: 50, ...(only === undefined ? {} : { userId: only }) }),
    listTeamOptions(),
    listLeftSignIns(),
    listNightClosed(),
    only === undefined ? undefined : readPersonStanding({ userId: only }),
  ]);
  const shown = page.ok ? page.data.items.find((u) => u.id === only) : undefined;
  const leftShown = !left.ok
    ? undefined
    : only === undefined
      ? left.data
      : { people: left.data.people.filter((p) => p.userId === only), more: false };
  // What stands in the name of somebody at work is theirs to do.
  const leaves =
    shown !== undefined &&
    (shown.status === 'offboarded' ||
      shown.status === 'suspended' ||
      (leftShown?.people.length ?? 0) > 0);
  const viewed = access.entities
    .filter((e) => principal.entityIds.includes(e.entityId))
    .map((e) => ({ id: e.entityId, name: e.entityName }));
  return (
    <Page title={t('title')} description={t('intro')}>
      {left.ok && closed.ok && standing?.ok !== false ? null : (
        <FailureMessage
          failure={firstFailure(left, closed, ...(standing === undefined ? [] : [standing]))}
        />
      )}
      {leftShown === undefined ? null : (
        <LeftSignIns left={leftShown} companies={companyNames(access)} />
      )}
      {only === undefined && closed.ok ? (
        <ClosedLastNight
          closed={closed.data}
          companies={companyNames(access)}
          canPutBack={can('hr.employee.write', 'all')}
          canOpen
        />
      ) : null}
      {leaves && standing?.ok === true ? (
        <StandingSection
          name={shown.displayName}
          standing={standing.data}
          companies={companyNames(access)}
          links={standingLinks(visibleNav(principal.permissions), shown.id)}
        />
      ) : null}
      {page.ok && teams.ok ? (
        <UsersScreen
          key={only ?? 'everyone'}
          initial={page.data}
          selfId={principal.id}
          companies={viewed}
          companyNames={companyNames(access)}
          roleKeys={[...STAFF_ROLE_KEYS]}
          teamOptions={teams.data}
          only={only}
          startInviting={invite === '1'}
          canRevokePhones={hasGrant(principal.permissions, 'field.device.revoke', 'entity')}
        />
      ) : (
        <FailureMessage failure={firstFailure(page, teams)} />
      )}
    </Page>
  );
}
