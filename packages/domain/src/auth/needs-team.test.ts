import { STAFF_ROLE_KEYS } from '@shakti/contracts';
import { grantsForRole } from '@shakti/db/testing';
import { describe, expect, it } from 'vitest';
import { needsTeam } from './needs-team';

describe('needsTeam', () => {
  it('is true for the seeded team lead alone', () => {
    expect(STAFF_ROLE_KEYS.filter((r) => needsTeam(grantsForRole(r)))).toEqual(['sales_team_lead']);
  });

  it('follows the grants, not the role: one permission read through the team is enough', () => {
    expect(needsTeam([])).toBe(false);
    expect(needsTeam([{ key: 'crm.lead.read', scope: 'own' }])).toBe(false);
    expect(needsTeam([{ key: 'crm.lead.read', scope: 'team' }])).toBe(true);
    expect(needsTeam([{ key: 'crm.lead.read', scope: 'entity' }])).toBe(false);
  });

  it('leaves out what follows the manager and what only reaches through other permissions', () => {
    expect(
      needsTeam([
        { key: 'hr.leave.approve', scope: 'team' },
        { key: 'hr.attendance.read', scope: 'team' },
        { key: 'finance.expense.approve', scope: 'team' },
        { key: 'crm.lead.merge', scope: 'team' },
        { key: 'reports.read', scope: 'team' },
        { key: 'reports.export', scope: 'team' },
        { key: 'knowledge.ask', scope: 'team' },
      ]),
    ).toBe(false);
  });
});
