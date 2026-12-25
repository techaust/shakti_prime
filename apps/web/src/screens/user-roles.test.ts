import { SetUserRolesInput, type TeamOptionsDto, type UserDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  changedMeanwhile,
  choicesAfter,
  entityRolesFrom,
  needsEveryCompany,
  roleChoicesOf,
  shownStatus,
  teamNote,
  userActions,
  type RoleChoice,
} from './user-roles';

const companies = [{ id: 1 }, { id: 2 }, { id: 3 }];
const team = '01990000-0000-7000-8000-00000000a001';
const otherTeam = '01990000-0000-7000-8000-00000000a003';

describe('the roles form', () => {
  const none = { roleKey: '', teamId: '' };
  const caller = { entityId: 1, roleKey: 'tele_caller_cc' as const, teamId: team };

  it('starts from the person’s current role and team in each company offered', () => {
    expect(
      roleChoicesOf([caller, { entityId: 4, roleKey: 'hr_admin', teamId: null }], companies),
    ).toEqual({ 1: { roleKey: 'tele_caller_cc', teamId: team }, 2: none, 3: none });
  });

  it('leaves the team out while it is not changed, so the command keeps it with a new role too', () => {
    const rows = entityRolesFrom(
      {
        1: { roleKey: 'sales_team_lead', teamId: team },
        2: { roleKey: 'store_manager', teamId: '' },
        3: none,
      },
      companies,
      [caller, { entityId: 2, roleKey: 'accounts', teamId: null }],
    );
    expect(rows).toEqual([
      { entityId: 1, roleKey: 'sales_team_lead' },
      { entityId: 2, roleKey: 'store_manager' },
    ]);
  });

  it('sends the team that was chosen, and null for No team', () => {
    const rows = entityRolesFrom(
      {
        1: { roleKey: 'tele_caller_cc', teamId: '' },
        2: { roleKey: 'tele_caller_cc', teamId: otherTeam },
      },
      companies,
      [caller],
    );
    expect(rows).toEqual([
      { entityId: 1, roleKey: 'tele_caller_cc', teamId: null },
      { entityId: 2, roleKey: 'tele_caller_cc', teamId: otherTeam },
    ]);
    expect(
      SetUserRolesInput.safeParse({
        userId: '01990000-0000-7000-8000-00000000a002',
        entityRoles: rows,
      }).success,
    ).toBe(true);
  });

  it('sends nothing for a person given no role, which the contract refuses', () => {
    expect(entityRolesFrom({ 1: none, 2: none }, companies)).toEqual([]);
  });
});

describe('what the form says under a team', () => {
  const named = (id: string, hasLead: boolean) => ({
    id,
    entityId: 1,
    name: 'A team',
    archivedAt: null,
    hasLead,
  });
  const options: TeamOptionsDto = {
    teams: [named(team, true), named(otherTeam, false)],
    rolesNeedingTeam: ['sales_team_lead'],
    rolesNeedingTarget: ['tele_caller_cc'],
  };
  const at = (teamId: string | null) => [
    { entityId: 1, roleKey: 'sales_team_lead' as const, teamId },
  ];
  const lead = (teamId: string) => ({ roleKey: 'sales_team_lead', teamId });
  const caller = (teamId: string) => ({ roleKey: 'tele_caller_cc', teamId });
  const accounts = (teamId: string) => ({ roleKey: 'accounts', teamId });

  it('says what a changed team does, with the open leads that go along and who will see them', () => {
    expect(teamNote(lead(team), 1, at(null), options, 3)).toEqual({
      kind: 'joins',
      openLeads: 3,
      sight: 'reaches',
    });
    expect(teamNote(caller(otherTeam), 1, at(team), options, 0)).toEqual({
      kind: 'moves',
      openLeads: 0,
      sight: 'no_lead',
    });
    expect(teamNote(lead(''), 1, at(team), options, undefined)).toEqual({
      kind: 'leaves',
      openLeads: undefined,
      need: 'team',
    });
  });

  it('says what a role loses without a team, and nothing of the kind for one that loses nothing', () => {
    const none = (choice: RoleChoice) => teamNote(choice, 1, [], options, undefined);
    expect(none(lead(''))).toEqual({ kind: 'no_team', need: 'team' });
    expect(none(caller(''))).toEqual({ kind: 'no_team', need: 'target' });
    expect(none(accounts(''))).toEqual({ kind: 'no_team', need: undefined });
    expect(none(lead(team))).toEqual({ kind: 'in_team', sight: 'reaches' });
    expect(none(caller(team))).toEqual({ kind: 'in_team', sight: 'led' });
    expect(none(caller(otherTeam))).toEqual({ kind: 'in_team', sight: 'no_lead' });
  });

  it('counts the leads of somebody who comes back to a company they had left', () => {
    expect(teamNote(caller(team), 1, [], options, 2)).toEqual({
      kind: 'joins',
      openLeads: 2,
      sight: 'led',
    });
  });

  it('warns them that the leads leave their old team when no team is chosen, as the form starts', () => {
    expect(teamNote(caller(''), 1, [], options, 2)).toEqual({
      kind: 'leaves',
      openLeads: 2,
      need: 'target',
    });
  });
});

describe('row actions', () => {
  const user = (over: Partial<UserDto>): UserDto => ({
    id: 'u1',
    email: 'meena@shakti.in',
    displayName: 'Meena',
    phone: null,
    status: 'active',
    theme: 'system',
    twoFactorEnabled: true,
    lastLoginAt: null,
    entityRoles: [],
    canChangeAccess: true,
    left: false,
    updatedAt: '2026-09-27T00:00:00.000Z',
    ...over,
  });

  it('never offers an administrator a change to their own access', () => {
    expect(Object.values(userActions(user({ id: 'me' }), 'me'))).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it('offers Move all leads for anybody else, whether or not they still have a role', () => {
    expect(userActions(user({ entityRoles: [] }), 'me').moveLeads).toBe(true);
    expect(userActions(user({ status: 'offboarded' }), 'me').moveLeads).toBe(true);
    expect(userActions(user({ id: 'me' }), 'me').moveLeads).toBe(false);
  });

  it('offers no change to the access of a person who also works in a company not being viewed', () => {
    for (const status of ['active', 'suspended'] as const) {
      expect(userActions(user({ status, canChangeAccess: false }), 'me')).toMatchObject({
        changeRoles: false,
        suspend: false,
        reactivate: false,
        resetAuthenticator: false,
        // A lock on the sign-in screen is lifted from any company they work in.
        letIn: false,
      });
    }
  });

  it('says so for such a person, one who left included, never for oneself', () => {
    const elsewhere = { canChangeAccess: false } as const;
    expect(needsEveryCompany(user(elsewhere), 'me')).toBe(true);
    expect(needsEveryCompany(user({}), 'me')).toBe(false);
    expect(needsEveryCompany(user({ ...elsewhere, id: 'me' }), 'me')).toBe(false);
    expect(needsEveryCompany(user({ ...elsewhere, status: 'offboarded' }), 'me')).toBe(true);
  });

  it('offers reactivation to a person whose sign-in is closed for either reason, and a reset only when an app is set up', () => {
    expect(userActions(user({ status: 'suspended' }), 'me')).toMatchObject({
      suspend: false,
      reactivate: true,
    });
    expect(userActions(user({ twoFactorEnabled: false }), 'me').resetAuthenticator).toBe(false);
    expect(userActions(user({ status: 'offboarded' }), 'me')).toMatchObject({
      // They come back in the roles they are to have, and in no other.
      changeRoles: true,
      reactivate: true,
      suspend: false,
      letIn: false,
      inviteAgain: false,
    });
  });

  it('offers the invitation again only to somebody still invited', () => {
    const held = [{ entityId: 1, roleKey: 'store_manager' as const, teamId: null }];
    const again = (over: Partial<UserDto>) =>
      userActions(user({ entityRoles: held, ...over }), 'me').inviteAgain;
    expect(again({ status: 'invited' })).toBe(true);
    expect(again({ status: 'active' })).toBe(false);
    expect(again({ status: 'suspended' })).toBe(false);
    expect(again({ status: 'invited', canChangeAccess: false })).toBe(false);
  });
});

describe('how a sign-in stands, as People says it', () => {
  it('is Left only while no staff list has the person back', () => {
    expect(shownStatus({ status: 'offboarded', left: true })).toBe('offboarded');
    expect(shownStatus({ status: 'offboarded', left: false })).toBe('suspended');
    for (const status of ['active', 'invited', 'suspended'] as const) {
      expect(shownStatus({ status, left: false })).toBe(status);
    }
  });
});

describe('the roles form after somebody else changed the roles', () => {
  const row = (
    entityId: number,
    roleKey: UserDto['entityRoles'][number]['roleKey'],
    teamId: string | null,
  ) => ({
    entityId,
    roleKey,
    teamId,
  });
  const read = [row(1, 'tele_caller_cc', team), row(2, 'accounts', null)];

  it('names each company with another role or team, a new one and one taken away', () => {
    expect(changedMeanwhile(read, read, companies)).toEqual([]);
    const now = [row(1, 'tele_caller_cc', otherTeam), row(3, 'hr_admin', null)];
    expect(changedMeanwhile(read, now, companies)).toEqual([
      { entityId: 1, before: read[0], now: now[0] },
      { entityId: 2, before: read[1], now: undefined },
      { entityId: 3, before: undefined, now: now[1] },
    ]);
  });

  it('keeps what the person chose, and follows the change where they chose nothing', () => {
    const now = [row(1, 'sales_team_lead', otherTeam), row(3, 'hr_admin', null)];
    const chosen = {
      ...roleChoicesOf(read, companies),
      // A role chosen here; the team was left alone.
      1: { roleKey: 'store_manager', teamId: team },
    };
    expect(choicesAfter(chosen, read, now, companies)).toEqual({
      1: { roleKey: 'store_manager', teamId: otherTeam },
      2: { roleKey: '', teamId: '' },
      3: { roleKey: 'hr_admin', teamId: '' },
    });
    // A team chosen here stays too, and so does a role given back or taken away here.
    expect(
      choicesAfter(
        {
          1: { roleKey: 'tele_caller_cc', teamId: '' },
          2: { roleKey: '', teamId: '' },
          3: { roleKey: 'accounts', teamId: '' },
        },
        read,
        now,
        companies,
      ),
    ).toEqual({
      1: { roleKey: 'sales_team_lead', teamId: '' },
      2: { roleKey: '', teamId: '' },
      3: { roleKey: 'accounts', teamId: '' },
    });
  });
});
