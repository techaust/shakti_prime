import { describe, expect, it } from 'vitest';
import { DOCUMENT_REQUIREMENT_KEYS, requirementsToAdd } from './document-values';

// The settings audit of 23-12-2026, S2: Add never replaces a requirement a step already lists.
describe('requirementsToAdd', () => {
  const listed = [
    { flow: 'standard', stepKey: 'survey', requirementKey: 'electricity_bill' },
    { flow: 'standard', stepKey: 'dispatch', requirementKey: 'agreement' },
    { flow: 'surya_ghar', stepKey: 'survey', requirementKey: 'bank_proof' },
  ] as const;

  it('leaves out what the step lists, and only that', () => {
    const offered = requirementsToAdd(listed, 'standard', 'survey');
    expect(offered).not.toContain('electricity_bill');
    expect(offered).toEqual(DOCUMENT_REQUIREMENT_KEYS.filter((k) => k !== 'electricity_bill'));
    expect(requirementsToAdd(listed, 'surya_ghar', 'survey')).toContain('electricity_bill');
  });

  it('offers nothing once the step lists every document', () => {
    const all = DOCUMENT_REQUIREMENT_KEYS.map((requirementKey) => ({
      flow: 'standard' as const,
      stepKey: 'survey',
      requirementKey,
    }));
    expect(requirementsToAdd(all, 'standard', 'survey')).toEqual([]);
  });
});
