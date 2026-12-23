import type { PermissionGrant, PermissionKey } from '@shakti/contracts';

/**
 * The permissions that may be granted at team scope and never look at the person's team. Leave,
 * attendance and expense claims follow the manager in HR; a merge, a report, its export and Ask
 * reach what the person's other permissions let them reach. Every other one is read through
 * `app.team_id()`; `packages/domain/tests/security/needs-team.test.ts` checks both halves in the
 * database.
 */
export const TEAM_SCOPE_WITHOUT_TEAM: readonly PermissionKey[] = [
  'crm.lead.merge',
  'finance.expense.approve',
  'hr.attendance.read',
  'hr.leave.approve',
  'knowledge.ask',
  'reports.export',
  'reports.read',
];

/**
 * Whether a role with these grants is of little use without a team: it holds, at team scope, a
 * permission that reaches colleagues through the person's team, so with no team its holder sees and
 * changes only their own work. Asked of the grants, never of the role's name, since an Executive can
 * edit a role.
 */
export function needsTeam(grants: readonly PermissionGrant[]): boolean {
  return grants.some((g) => g.scope === 'team' && !TEAM_SCOPE_WITHOUT_TEAM.includes(g.key));
}
