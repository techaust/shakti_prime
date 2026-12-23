import { hasGrant, LIBRARY_REPORTS, STAFF_ROLE_KEYS } from '@shakti/contracts';
import { grantsForRole } from '@shakti/db/testing';
import { reportLibrary } from '@shakti/domain';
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
