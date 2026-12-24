import type { Principal } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { customerScope } from './across-companies';

const TEAM = '01990000-0000-7000-8000-00000000f001';

/** A person of companies 1 and 2 who reads leads and customers over `scope`. */
const person = (
  scope: Principal['permissions'][number]['scope'],
  over: Partial<Principal> = {},
): Principal => ({
  kind: 'user',
  id: '01990000-0000-7000-8000-00000000f002',
  entityIds: [1, 2],
  roleKey: 'sales_team_lead',
  entityTeams: [{ entityId: 1, teamId: TEAM }],
  permissions: [
    { key: 'crm.account.read', scope },
    { key: 'crm.lead.read', scope },
  ],
  ...over,
});

describe('customerScope', () => {
  it('narrows a team reader of several companies to the company named', () => {
    expect(customerScope(person('team'), 1)).toEqual({ entityIds: [1] });
    // The company they lead no team in too, where they read their own.
    expect(customerScope(person('team'), 2)).toEqual({ entityIds: [2] });
  });

  it('keeps the whole request for everyone else', () => {
    for (const who of [
      person('own'),
      person('entity'),
      person('all'),
      person('team', { entityTeams: [] }),
      person('team', { entityIds: [1], teamId: TEAM }),
    ]) {
      expect(customerScope(who, 1)).toEqual({});
    }
  });

  it('narrows nothing without a company, or for one outside the request', () => {
    expect(customerScope(person('team'), undefined)).toEqual({});
    expect(customerScope(person('team'), 3)).toEqual({});
  });
});
