import type { Principal } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  companyScope,
  customerScope,
  readAcrossCompanies,
  readsTeamsApart,
  type CompanyRead,
} from './across-companies';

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

describe('companyScope', () => {
  it('narrows by the permission the record is read under, and by that alone', () => {
    const mixed = person('team', {
      permissions: [
        { key: 'crm.lead.read', scope: 'team' },
        { key: 'sales.quote.create', scope: 'entity' },
      ],
    });
    expect(companyScope(mixed, ['crm.lead.read'], 1)).toEqual({ entityIds: [1] });
    expect(companyScope(mixed, ['sales.quote.create'], 1)).toEqual({});
    expect(companyScope(mixed, ['sales.order.create'], 1)).toEqual({});
  });
});

describe('readsTeamsApart', () => {
  it('needs a team in a company of the request', () => {
    expect(readsTeamsApart(person('team'), ['crm.lead.read'])).toBe(true);
    // A team elsewhere gives nothing here: one read shows the same.
    const elsewhere = person('team', { entityTeams: [{ entityId: 3, teamId: TEAM }] });
    expect(readsTeamsApart(elsewhere, ['crm.lead.read'])).toBe(false);
    expect(readsTeamsApart(person('team', { teamId: TEAM }), ['crm.lead.read'])).toBe(false);
  });
});

describe('readAcrossCompanies', () => {
  const scopesOf = async (who: Principal, entityId?: number) => {
    const scopes: unknown[] = [];
    const read = ((scope: unknown) => {
      scopes.push(scope);
      return Promise.resolve(null);
    }) as unknown as CompanyRead;
    await readAcrossCompanies(who, ['crm.lead.read'], entityId, read, () => Promise.resolve(null));
    return scopes;
  };

  it('reads a team reader’s companies one by one, and everyone else’s at once', async () => {
    expect(await scopesOf(person('team'))).toEqual([{ entityIds: [1] }, { entityIds: [2] }]);
    expect(await scopesOf(person('team'), 2)).toEqual([{ entityIds: [2] }]);
    for (const who of [person('own'), person('entity'), person('all')]) {
      expect(await scopesOf(who)).toEqual([{}]);
    }
  });
});
