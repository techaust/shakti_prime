import type { EntityRoleDto, UserDto } from '@shakti/contracts';
import type { Route } from 'next';

/** What the roles form holds for a company: a role key, or '' for no access, and the team or ''. */
export interface RoleChoice {
  roleKey: string;
  teamId: string;
}
export type RoleChoices = Readonly<Record<number, RoleChoice>>;

/** The form's starting choices: the person's current role and team in each company offered. */
export function roleChoicesOf(
  current: readonly EntityRoleDto[],
  companies: readonly { id: number }[],
): Record<number, RoleChoice> {
  return Object.fromEntries(
    companies.map((c) => {
      const row = current.find((r) => r.entityId === c.id);
      return [c.id, { roleKey: row?.roleKey ?? '', teamId: row?.teamId ?? '' }];
    }),
  );
}

/**
 * The `entityRoles` of `admin.user.invite` and `admin.user.role.set` from the form: one row per
 * company given a role, in the order the companies are offered. The team is sent only when it was
 * changed, null for No team; left out, the command keeps the team the person is in there at that
 * moment, so a change of role alone never moves anybody.
 */
export function entityRolesFrom(
  choices: RoleChoices,
  companies: readonly { id: number }[],
  current: readonly EntityRoleDto[] = [],
): { entityId: number; roleKey: string; teamId?: string | null }[] {
  return companies.flatMap((c) => {
    const choice = choices[c.id];
    if (choice === undefined || choice.roleKey === '') return [];
    const row = { entityId: c.id, roleKey: choice.roleKey };
    return [teamChanged(choice, c.id, current) ? { ...row, teamId: choice.teamId || null } : row];
  });
}

/** Whether the form names another team than the one the person is in there. */
function teamChanged(
  choice: RoleChoice,
  entityId: number,
  current: readonly EntityRoleDto[],
): boolean {
  return choice.teamId !== (current.find((r) => r.entityId === entityId)?.teamId ?? '');
}

/**
 * What the form says under a company's team (docs/07-security.md §3.1): what the
 * change does to a person who already works there, before it is saved, or that their role is of
 * little use without a team. `openLeads` is undefined while they are being counted.
 */
export type TeamNote =
  | { kind: 'joins' | 'moves'; openLeads: number | undefined }
  | { kind: 'leaves'; openLeads: number | undefined; needsTeam: boolean }
  | { kind: 'needs_team' | 'no_team' | 'reaches_team' | 'in_team' };

export function teamNote(
  choice: RoleChoice,
  entityId: number,
  current: readonly EntityRoleDto[],
  rolesNeedingTeam: readonly string[],
  openLeads: number | undefined,
): TeamNote {
  const row = current.find((r) => r.entityId === entityId);
  const needsTeam = rolesNeedingTeam.includes(choice.roleKey);
  // Somebody back in a company they left can still own leads there, which go along too.
  const worksThere = row !== undefined || (openLeads ?? 0) > 0;
  if (worksThere && teamChanged(choice, entityId, current)) {
    if (choice.teamId === '') return { kind: 'leaves', openLeads, needsTeam };
    return { kind: (row?.teamId ?? null) === null ? 'joins' : 'moves', openLeads };
  }
  if (choice.teamId !== '') return { kind: needsTeam ? 'reaches_team' : 'in_team' };
  return { kind: needsTeam ? 'needs_team' : 'no_team' };
}

/** The address that opens Team members with a person's row first. */
export function personHref(userId: string): Route {
  return `/admin/users?person=${userId}` as Route;
}

/** Whether a row's changes wait for every company to be viewed, which the screen then says. */
export function needsEveryCompany(user: UserDto, selfId: string): boolean {
  return user.id !== selfId && user.status !== 'offboarded' && !user.canChangeAccess;
}

/**
 * What an administrator may do to a row of the team list. Their roles, status and authenticator
 * reach every company they work in, so those change only where all of them are being viewed.
 */
export function userActions(user: UserDto, selfId: string) {
  const self = user.id === selfId;
  const gone = user.status === 'offboarded';
  const access = !self && user.canChangeAccess;
  return {
    changeRoles: access && !gone,
    suspend: access && (user.status === 'active' || user.status === 'invited'),
    reactivate: access && user.status === 'suspended',
    resetAuthenticator: access && !gone && user.twoFactorEnabled,
    liftLock: !self && !gone,
    // Leads move out of a person who works on them in some company; the screen checks the rest.
    moveLeads: !self && user.entityRoles.length > 0,
  };
}
