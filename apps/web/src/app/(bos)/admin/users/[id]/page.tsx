import { IdSchema, STAFF_ROLE_KEYS } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { listUserSessions, readUser } from '../../../../../actions/admin';
import { listMobileDevices } from '../../../../../actions/field';
import { readPersonStanding } from '../../../../../actions/hr';
import type { ActionResult } from '../../../../../actions/result';
import { listTeamOptions } from '../../../../../actions/teams';
import { currentSignInId } from '../../../../../auth/current-principal';
import { ReadFailed } from '../../../../../components/companies/read-failed';
import { PersonScreen } from '../../../../../components/users/person-screen';
import { RolesForm } from '../../../../../components/users/person-forms';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { handsOver, standingLinks } from '../../../../../screens/leaving';
import { visibleNav } from '../../../../../screens/menu-access';
import { firstFailure } from '../../../../../screens/result';
import { userActions } from '../../../../../screens/user-roles';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('admin-users'), (await getTranslations('users'))('title'));
}

/** What a part of the page read, or why it could not: the rest of the page stands without it. */
const part = <T,>(result: ActionResult<T>) => ({
  data: result.ok ? result.data : undefined,
  failure: firstFailure(result),
});

/**
 * Admin › People, one person (`admin.users.write` for the whole group). A person with no role in
 * the companies being viewed is not found, as one who does not exist. `?change=roles` is the form of
 * their roles and teams, for whoever may change them from here. Of somebody who left or is suspended
 * it says what still stands in their name.
 */
export default async function PersonPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, can } = await screenAccess(navRequires('admin-users'));
  const { id } = await params;
  if (!IdSchema.safeParse(id).success) notFound();
  const { change } = await searchParams;
  const person = await readUser({ userId: id });
  if (!person.ok && person.error === 'user_missing') notFound();
  const teams = await listTeamOptions();
  if (!person.ok || !teams.ok) {
    const t = await getTranslations('users');
    return (
      <Page
        title={t('title')}
        back={{ href: '/admin/users', label: t('person.back') }}
        width="detail"
      >
        <ReadFailed failure={firstFailure(person, teams)} />
      </Page>
    );
  }
  const names = companyNames(access);
  const companies = principal.entityIds.map((entityId) => ({
    id: entityId,
    name: names[entityId] ?? String(entityId),
  }));
  const { user, leftSignIn } = person.data;
  if (change === 'roles' && userActions(user, principal.id).changeRoles) {
    return (
      <DrawnFor>
        <RolesForm
          // Another company chosen at the top starts it afresh: what one form saved is not the next's.
          key={principal.entityIds.join()}
          user={user}
          companies={companies}
          roleKeys={[...STAFF_ROLE_KEYS]}
          teamOptions={teams.data}
        />
      </DrawnFor>
    );
  }
  const [sessions, phones, standing] = await Promise.all([
    listUserSessions({ userId: user.id }),
    can('field.device.revoke', 'entity') ? listMobileDevices({ userId: user.id }) : undefined,
    handsOver(user, leftSignIn) ? readPersonStanding({ userId: user.id }) : undefined,
  ]);
  return (
    <DrawnFor>
      <PersonScreen
        person={person.data}
        selfId={principal.id}
        companies={companies}
        teamOptions={teams.data}
        sessions={part(sessions)}
        currentSessionId={await currentSignInId()}
        phones={phones === undefined ? undefined : part(phones)}
        standing={standing === undefined ? undefined : part(standing)}
        links={standingLinks(visibleNav(principal.permissions), user.id)}
        now={new Date().toISOString()}
        canOpenRoles={can('admin.roles.write', 'all')}
      />
    </DrawnFor>
  );
}
