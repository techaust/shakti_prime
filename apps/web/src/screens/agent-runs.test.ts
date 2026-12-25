import { describe, expect, it } from 'vitest';
import { subjectHref, subjectName, traceHref } from './agent-runs';

// G6 a run's page and what the run was about (docs/runs/phase6/g6-phase6-exit.md point 10).

const LEAD = '01990000-0000-7000-8000-000000000001';
const CUSTOMER = '01990000-0000-7000-8000-000000000002';
const lead = {
  type: 'opportunity',
  id: LEAD,
  accountId: CUSTOMER,
  name: 'Test Customer',
  projectNo: null,
} as const;

describe("a run's subject", () => {
  it('opens the customer for a lead, who has no page of its own, and the project for a project', () => {
    expect(subjectHref(3, lead)).toBe(`/customers/${CUSTOMER}?company=3`);
    expect(subjectHref(3, { ...lead, type: 'account', id: CUSTOMER })).toBe(
      `/customers/${CUSTOMER}?company=3`,
    );
    expect(subjectHref(3, { ...lead, type: 'project' })).toContain(LEAD);
  });

  it('is named by the customer, with the number of a project', () => {
    expect(subjectName(lead)).toBe('Test Customer');
    expect(subjectName({ ...lead, type: 'project', projectNo: 'P-7' })).toBe('Test Customer, P-7');
  });
});

describe("a run's page", () => {
  it('keeps the company of its list', () => {
    expect(traceHref(3, LEAD)).toBe(`/admin/agents/runs/${LEAD}?company=3`);
  });
});
