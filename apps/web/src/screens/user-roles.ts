import type { EntityRoleDto, TeamOptionsDto, UserDto, UserStatus } from '@shakti/contracts';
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

/** A company where somebody else changed the person's role or team since the form read them. */
export interface ChangedMeanwhile {
  entityId: number;
  before: EntityRoleDto | undefined;
  now: EntityRoleDto | undefined;
}

/** What somebody else changed between the two readings, in the order the companies are offered. */
export function changedMeanwhile(
  read: readonly EntityRoleDto[],
  now: readonly EntityRoleDto[],
  companies: readonly { id: number }[],
): ChangedMeanwhile[] {
  return companies.flatMap(({ id }) => {
    const [before, after] = [read, now].map((rows) => rows.find((r) => r.entityId === id));
    return before?.roleKey === after?.roleKey && before?.teamId === after?.teamId
      ? []
      : [{ entityId: id, before, now: after }];
  });
}

/**
 * The form's choices once somebody else changed the roles it was filled in from: what the person
 * chose stays as they chose it, and what they left alone follows the change, so saving again puts
 * nothing of the other's back that they did not decide themselves.
 */
export function choicesAfter(
  choices: RoleChoices,
  read: readonly EntityRoleDto[],
  now: readonly EntityRoleDto[],
  companies: readonly { id: number }[],
): Record<number, RoleChoice> {
  const was = roleChoicesOf(read, companies);
  const is = roleChoicesOf(now, companies);
  return Object.fromEntries(
    companies.map(({ id }) => {
      const [mine, before, after] = [choices[id], was[id], is[id]];
      if (mine === undefined || before === undefined || after === undefined) {
        return [id, after ?? { roleKey: '', teamId: '' }];
      }
      return [
        id,
        {
          roleKey: mine.roleKey === before.roleKey ? after.roleKey : mine.roleKey,
          teamId: mine.teamId === before.teamId ? after.teamId : mine.teamId,
        },
      ];
    }),
  );
}

/** Who sees the work of a person in a team: the person's own role reaches it, its lead, or nobody. */
export type TeamSight = 'reaches' | 'led' | 'no_lead';

/** What a role loses without a team: its reach over colleagues, or a target of its own. */
export type RoleNeed = 'team' | 'target' | undefined;

/** The need of a role, from the team options. */
export function roleNeed(roleKey: string, options: TeamOptionsDto): RoleNeed {
  const has = (keys: readonly string[]) => keys.includes(roleKey);
  if (has(options.rolesNeedingTeam)) return 'team';
  return has(options.rolesNeedingTarget) ? 'target' : undefined;
}

/**
 * What the form says under a company's team (docs/07-security.md §3.1): what the change does to a
 * person who already works there, before it is saved, and who will see the work; or what their role
 * loses without a team. `openLeads` is undefined while they are being counted, and when the reader
 * does not see every lead.
 */
export type TeamNote =
  | { kind: 'joins' | 'moves'; openLeads: number | undefined; sight: TeamSight }
  | { kind: 'leaves'; openLeads: number | undefined; need: RoleNeed }
  | { kind: 'in_team'; sight: TeamSight }
  | { kind: 'no_team'; need: RoleNeed };

export function teamNote(
  choice: RoleChoice,
  entityId: number,
  current: readonly EntityRoleDto[],
  options: TeamOptionsDto,
  openLeads: number | undefined,
): TeamNote {
  const row = current.find((r) => r.entityId === entityId);
  const need = roleNeed(choice.roleKey, options);
  const team = options.teams.find((t) => t.id === choice.teamId);
  const sight = need === 'team' ? 'reaches' : team?.hasLead === true ? 'led' : 'no_lead';
  // Somebody back in a company they left can still own leads there, which go along too.
  const worksThere = row !== undefined || (openLeads ?? 0) > 0;
  // The form starts such a person on No team, and saving it takes the leads off their old team.
  const back = row === undefined && (openLeads ?? 0) > 0;
  if (worksThere && (back || teamChanged(choice, entityId, current))) {
    if (choice.teamId === '') return { kind: 'leaves', openLeads, need };
    return { kind: (row?.teamId ?? null) === null ? 'joins' : 'moves', openLeads, sight };
  }
  return choice.teamId === '' ? { kind: 'no_team', need } : { kind: 'in_team', sight };
}

/** The address of a person's own page in Admin › People. */
export function personHref(userId: string): Route {
  return `/admin/users/${userId}` as Route;
}

/** The address of the form of a person's roles and teams, on their own page. */
export function rolesHref(userId: string): Route {
  return `${personHref(userId)}?change=roles` as Route;
}

/**
 * How a person's sign-in stands, as People says it: Left only while no staff list has them. Back on
 * one, their closed sign-in reads Suspended, which *Reactivate* opens.
 */
export function shownStatus(user: Pick<UserDto, 'status' | 'left'>): UserStatus {
  return user.status === 'offboarded' && !user.left ? 'suspended' : user.status;
}

/** Whether what is changed for a person waits for every company to be viewed, which their page says. */
export function needsEveryCompany(user: UserDto, selfId: string): boolean {
  return user.id !== selfId && !user.canChangeAccess;
}

/**
 * What an administrator may do for a person. Their roles, status, authenticator app and sign-ins
 * reach every company they work in, so those change only where all of them are being viewed.
 */
export function userActions(user: UserDto, selfId: string) {
  const self = user.id === selfId;
  const gone = user.status === 'offboarded';
  const access = !self && user.canChangeAccess;
  return {
    // Of somebody whose sign-in is closed too: they come back in the roles they are to have.
    changeRoles: access,
    suspend: access && (user.status === 'active' || user.status === 'invited'),
    reactivate: access && (user.status === 'suspended' || gone),
    inviteAgain: access && user.status === 'invited' && user.entityRoles.length > 0,
    resetAuthenticator: access && !gone && user.twoFactorEnabled,
    letIn: access && !gone,
    // Somebody who lost their role in a company can still own open leads there.
    moveLeads: !self,
  };
}
