import type { Principal } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { isInTeam } from './in-team';

const TEAM = '01990000-0000-7000-8000-00000000a001';
const lead = (over: Partial<Principal>): Principal => ({
  id: '01990000-0000-7000-8000-00000000a002',
  kind: 'user',
  roleKey: 'sales_team_lead',
  entityIds: [1],
  permissions: [],
  ...over,
});

describe('whether a team lead is in a team, which an empty screen says', () => {
  it('reads the team of the company being viewed', () => {
    expect(isInTeam(lead({ teamId: TEAM }), [1])).toBe(true);
    expect(isInTeam(lead({ teamId: TEAM }), [2])).toBe(false);
    expect(isInTeam(lead({}), [1])).toBe(false);
  });

  it('reads the team of each company when several are viewed', () => {
    const both = lead({ entityIds: [1, 2], entityTeams: [{ entityId: 2, teamId: TEAM }] });
    expect(isInTeam(both, [1, 2])).toBe(true);
    expect(isInTeam(both, [1])).toBe(false);
  });
});
