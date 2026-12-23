import { SetUserRolesInput, type UserDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  entityRolesFrom,
  needsEveryCompany,
  roleChoicesOf,
  teamNote,
  userActions,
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
  const needing = ['sales_team_lead'];
  const at = (teamId: string | null) => [
    { entityId: 1, roleKey: 'sales_team_lead' as const, teamId },
  ];
  const lead = (teamId: string) => ({ roleKey: 'sales_team_lead', teamId });

  it('says what a changed team does, with the open leads that go along', () => {
    expect(teamNote(lead(team), 1, at(null), needing, 3)).toEqual({ kind: 'joins', openLeads: 3 });
    expect(teamNote(lead(otherTeam), 1, at(team), needing, 0)).toEqual({
      kind: 'moves',
      openLeads: 0,
    });
    expect(teamNote(lead(''), 1, at(team), needing, undefined)).toEqual({
      kind: 'leaves',
      openLeads: undefined,
      needsTeam: true,
    });
  });

  it('says that a role needing a team has none, and nothing of the kind for one that does not', () => {
    expect(teamNote(lead(''), 1, [], needing, undefined)).toEqual({ kind: 'needs_team' });
    expect(teamNote({ roleKey: 'accounts', teamId: '' }, 1, [], needing, undefined)).toEqual({
      kind: 'no_team',
    });
    expect(teamNote(lead(team), 1, [], needing, undefined)).toEqual({ kind: 'reaches_team' });
    expect(teamNote({ roleKey: 'accounts', teamId: team }, 1, [], needing, 0)).toEqual({
      kind: 'in_team',
    });
  });

  it('counts the leads of somebody who comes back to a company they had left', () => {
    expect(teamNote(lead(team), 1, [], needing, 2)).toEqual({ kind: 'joins', openLeads: 2 });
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
    ]);
  });

  it('offers no change to the access of a person who also works in a company not being viewed', () => {
    for (const status of ['active', 'suspended'] as const) {
      expect(userActions(user({ status, canChangeAccess: false }), 'me')).toMatchObject({
        changeRoles: false,
        suspend: false,
        reactivate: false,
        resetAuthenticator: false,
        // A lock on the sign-in screen is lifted from any company they work in.
        liftLock: true,
      });
    }
  });

  it('says so for such a person, never for oneself or a person who left', () => {
    const elsewhere = { canChangeAccess: false } as const;
    expect(needsEveryCompany(user(elsewhere), 'me')).toBe(true);
    expect(needsEveryCompany(user({}), 'me')).toBe(false);
    expect(needsEveryCompany(user({ ...elsewhere, id: 'me' }), 'me')).toBe(false);
    expect(needsEveryCompany(user({ ...elsewhere, status: 'offboarded' }), 'me')).toBe(false);
  });

  it('offers reactivation only to a suspended person, and a reset only when an app is set up', () => {
    expect(userActions(user({ status: 'suspended' }), 'me')).toMatchObject({
      suspend: false,
      reactivate: true,
    });
    expect(userActions(user({ twoFactorEnabled: false }), 'me').resetAuthenticator).toBe(false);
    expect(userActions(user({ status: 'offboarded' }), 'me')).toMatchObject({
      changeRoles: false,
      liftLock: false,
    });
  });
});
