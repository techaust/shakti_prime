import type { DocumentRequirementDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { DOCUMENT_REQUIREMENT_KEYS } from './document-values';
import { isStepOf, kindOf, papersOfStep } from './papers';

const paper = (
  requirementKey: DocumentRequirementDto['requirementKey'],
  position: number,
  over: Partial<DocumentRequirementDto> = {},
): DocumentRequirementDto => ({
  id: requirementKey,
  entityId: 1,
  flow: 'standard',
  stepKey: 'survey',
  requirementKey,
  mandatory: true,
  acceptedKinds: ['agreement'],
  position,
  active: true,
  ...over,
});

describe('papers of a step', () => {
  it('stand by their place, then by name, of that step and installation alone', () => {
    const list = [
      paper('site_photos', 2),
      paper('identity_proof', 1),
      paper('electricity_bill', 1),
      paper('agreement', 1, { stepKey: 'handover' }),
      paper('bank_proof', 1, { flow: 'surya_ghar' }),
    ];
    expect(papersOfStep(list, 'standard', 'survey').map((p) => p.requirementKey)).toEqual([
      'electricity_bill',
      'identity_proof',
      'site_photos',
    ]);
  });
});

describe('a paper and its step', () => {
  it('a paper starts with the kind of file of its own name', () => {
    expect(kindOf('site_photos')).toBe('site_photo');
    for (const key of DOCUMENT_REQUIREMENT_KEYS) expect(kindOf(key)).toBeDefined();
  });
  it('a step belongs to its kind of installation', () => {
    expect(isStepOf('standard', 'dispatch')).toBe(true);
    expect(isStepOf('standard', 'net_metering')).toBe(false);
    expect(isStepOf('surya_ghar', undefined)).toBe(false);
  });
});
