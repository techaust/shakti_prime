import { hasGrant, STAFF_ROLE_KEYS } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listUsers } from '../../../../actions/admin';
import { listTeamOptions } from '../../../../actions/teams';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { UsersScreen } from '../../../../components/users/users-screen';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { navRequires } from '../../../../nav';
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
 * invite dialog straight away; `?person=<id>` (the Teams page's people) puts that person's row first.
 */
export default async function TeamMembersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('admin-users'));
  const t = await getTranslations('users');
  const { invite, person } = await searchParams;
  const [page, teams, named] = await Promise.all([
    listUsers({ limit: 50 }),
    listTeamOptions(),
    typeof person === 'string' && UUID.test(person)
      ? listUsers({ limit: 1, userId: person })
      : undefined,
  ]);
  const viewed = access.entities
    .filter((e) => principal.entityIds.includes(e.entityId))
    .map((e) => ({ id: e.entityId, name: e.entityName }));
  return (
    <Page title={t('title')} description={t('intro')}>
      {page.ok && teams.ok ? (
        <UsersScreen
          key={named?.ok === true ? named.data.items[0]?.id : 'all'}
          initial={page.data}
          selfId={principal.id}
          companies={viewed}
          companyNames={companyNames(access)}
          roleKeys={[...STAFF_ROLE_KEYS]}
          teamOptions={teams.data}
          person={named?.ok === true ? named.data.items[0] : undefined}
          startInviting={invite === '1'}
          canRevokePhones={hasGrant(principal.permissions, 'field.device.revoke', 'entity')}
        />
      ) : (
        <FailureMessage failure={firstFailure(page, teams)} />
      )}
    </Page>
  );
}
