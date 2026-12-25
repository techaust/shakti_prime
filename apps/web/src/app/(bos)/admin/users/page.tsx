import { STAFF_ROLE_KEYS, StaffRoleKeySchema } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { DrawnFor } from '../../../../components/shell/drawn-for';
import { countUsers, listUsers, readUser } from '../../../../actions/admin';
import { listTeamOptions } from '../../../../actions/teams';
import { ReadFailed } from '../../../../components/companies/read-failed';
import { InviteForm } from '../../../../components/users/person-forms';
import { PeopleFrame, PeopleScreen } from '../../../../components/users/people-screen';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { peopleView, type PeopleFilters } from '../../../../screens/people';
import { firstFailure } from '../../../../screens/result';
import { personHref } from '../../../../screens/user-roles';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('admin-users'), (await getTranslations('users'))('title'));
}

/** The filters of the address; one that names nothing being viewed is left out. */
function filtersOf(
  search: Record<string, string | string[] | undefined>,
  viewed: readonly number[],
): PeopleFilters {
  const q = typeof search.q === 'string' ? search.q.trim().slice(0, 80) : '';
  const entityId = companyParam(search.company);
  const role = StaffRoleKeySchema.safeParse(search.role);
  return {
    ...(q === '' ? {} : { q }),
    ...(entityId === undefined || !viewed.includes(entityId) ? {} : { entityId }),
    ...(role.success ? { roleKey: role.data } : {}),
  };
}

/**
 * Admin › People: for a user administrator (`admin.users.write` for the whole group) only; anyone
 * else meets the not-found screen. The page opens on who needs somebody, or on who is at work when
 * nobody does. `?invite=1` (the search box's "Invite a person") is the form of an invitation, which
 * covers the companies being viewed, as its command requires; `?person=`, from links made before a
 * person had a page, leads to that page.
 */
export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, can } = await screenAccess(navRequires('admin-users'));
  const t = await getTranslations('users');
  const search = await searchParams;
  const names = companyNames(access);
  const companies = principal.entityIds.map((id) => ({ id, name: names[id] ?? String(id) }));
  const canOpenRoles = can('admin.roles.write', 'all');

  if (search.invite === '1') {
    const teams = await listTeamOptions();
    return teams.ok ? (
      <DrawnFor>
        <InviteForm
          // Another company chosen at the top starts it afresh: what one form sent is not the next's.
          key={principal.entityIds.join()}
          companies={companies}
          roleKeys={[...STAFF_ROLE_KEYS]}
          teamOptions={teams.data}
        />
      </DrawnFor>
    ) : (
      <PeopleFrame canOpenRoles={canOpenRoles}>
        <ReadFailed failure={firstFailure(teams)} />
      </PeopleFrame>
    );
  }

  const person = search.person;
  let notice: string | undefined;
  if (typeof person === 'string') {
    if (UUID.test(person) && (await readUser({ userId: person })).ok) redirect(personHref(person));
    notice = t('onlyEmpty');
  }

  const filters = filtersOf(search, principal.entityIds);
  const asked = peopleView(search.view);
  const [counts, whole, teams] = await Promise.all([
    countUsers(filters),
    // The view it opens on is chosen from everyone, so that a filter never moves the page.
    asked === undefined && Object.keys(filters).length > 0 ? countUsers({}) : undefined,
    listTeamOptions(),
  ]);
  const everyone = whole ?? counts;
  const needsYou = everyone.ok ? everyone.data.needsYou : 0;
  const view = asked ?? (needsYou > 0 ? 'needs_you' : 'working');
  const page = await listUsers({ limit: 50, view, ...filters });
  if (!counts.ok || !page.ok || !teams.ok) {
    return (
      <PeopleFrame canOpenRoles={canOpenRoles}>
        <ReadFailed failure={firstFailure(counts, page, teams)} />
      </PeopleFrame>
    );
  }
  const roles = await getTranslations('roles');
  return (
    <PeopleScreen
      view={view}
      chosen={asked !== undefined}
      filters={filters}
      counts={counts.data}
      initial={page.data}
      selfId={principal.id}
      companies={companies}
      companyNames={names}
      roles={STAFF_ROLE_KEYS.map((key) => ({ value: key, label: roles(key) }))}
      teamNames={Object.fromEntries(teams.data.teams.map((team) => [team.id, team.name]))}
      canOpenRoles={canOpenRoles}
      canPutBack={can('hr.employee.write', 'all')}
      notice={notice}
    />
  );
}
