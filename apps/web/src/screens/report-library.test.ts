import { hasGrant, LIBRARY_REPORTS, STAFF_ROLE_KEYS } from '@shakti/contracts';
import { grantsForRole } from '@shakti/db/testing';
import { intersectGrants, reportLibrary } from '@shakti/domain';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { navAnyOf, navRequires } from '../nav';
import { opensReport, REPORT_PATHS, reportPath } from './report-library';

/** The menu entry whose page a report opens, for the reports that live in another area. */
const ELSEWHERE = {
  stock_valuation: 'inventory-valuation',
  payments_due: 'finance-ageing',
  incentive_statements: 'hr-incentives',
} as const;

const offered = (role: (typeof STAFF_ROLE_KEYS)[number]) =>
  reportLibrary(grantsForRole(role)).flatMap((g) => g.reports.map((r) => r.report));

describe('the library as its page lists it', () => {
  it('gives every report an address and its words', () => {
    expect(Object.keys(REPORT_PATHS).sort()).toEqual([...LIBRARY_REPORTS].sort());
    expect(new Set(Object.values(REPORT_PATHS)).size).toBe(LIBRARY_REPORTS.length);
    const words: Record<string, { name: string; line: string }> = en.reportPages.library.reports;
    expect(Object.keys(words).sort()).toEqual([...LIBRARY_REPORTS].sort());
    expect(reportPath('leads_and_orders')).toBe('/reports/funnel');
  });

  it('opens for exactly the roles that have a report to read in it', () => {
    for (const role of STAFF_ROLE_KEYS) {
      const grants = grantsForRole(role);
      const opens =
        navRequires('reports').every((g) => hasGrant(grants, g.key, g.scope)) &&
        navAnyOf('reports').some((g) => hasGrant(grants, g.key, g.scope));
      expect(opens, role).toBe(offered(role).length > 0);
    }
  });

  it('offers a person of two roles, with both companies in view, only what each role opens', () => {
    const roles = STAFF_ROLE_KEYS.map((roleKey, i) => ({
      entityId: i + 1,
      entityName: roleKey,
      roleKey,
      teamId: null,
      grants: grantsForRole(roleKey),
    }));
    const shared = (...held: typeof roles) =>
      reportLibrary(intersectGrants(held)).flatMap((g) => g.reports.map((r) => r.report));
    for (const one of roles) {
      for (const other of roles) {
        // No report is offered that a company of theirs then refuses.
        for (const report of shared(one, other)) {
          expect(offered(one.roleKey), `${one.roleKey}, ${other.roleKey}`).toContain(report);
          expect(offered(other.roleKey), `${one.roleKey}, ${other.roleKey}`).toContain(report);
        }
      }
    }
    // A manager who leads a team elsewhere finds the team lead's reports; the rest of the
    // manager's are listed once that company alone is in view, as the whole menu is.
    const pair = roles.filter((r) => ['general_manager', 'sales_team_lead'].includes(r.roleKey));
    expect(shared(...pair)).toEqual(offered('sales_team_lead'));
  });

  it('offers a page of another area only to whoever that page lets in', () => {
    for (const role of STAFF_ROLE_KEYS) {
      const grants = grantsForRole(role);
      for (const [report, id] of Object.entries(ELSEWHERE)) {
        if (!offered(role).includes(report as keyof typeof ELSEWHERE)) continue;
        const anyOf = navAnyOf(id);
        expect(
          navRequires(id).every((g) => hasGrant(grants, g.key, g.scope)) &&
            (anyOf.length === 0 || anyOf.some((g) => hasGrant(grants, g.key, g.scope))),
          `${role} ${report}`,
        ).toBe(true);
      }
    }
  });

  it('answers one report as the list does', () => {
    const manager = grantsForRole('inventory_manager');
    expect(opensReport(manager, 'stock_on_hand')).toBe(true);
    expect(opensReport(manager, 'leads_and_orders')).toBe(false);
    expect(opensReport(manager, 'job_cost_variance')).toBe(false);
  });
});
