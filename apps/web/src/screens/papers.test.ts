import type { DocumentRequirementDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { DOCUMENT_REQUIREMENT_KEYS } from './document-values';
import { isStepOf, kindOf, papersOfStep, placesAfterMove } from './papers';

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
const moves = (list: DocumentRequirementDto[], index: number, by: -1 | 1) =>
  placesAfterMove(list, index, by).map((m) => [m.paper.requirementKey, m.position]);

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

  it('change places in two writes when they are numbered in order', () => {
    const list = [
      paper('electricity_bill', 1),
      paper('identity_proof', 2),
      paper('site_photos', 3),
    ];
    expect(moves(list, 1, -1)).toEqual([
      ['identity_proof', 1],
      ['electricity_bill', 2],
    ]);
    expect(moves(list, 0, -1)).toEqual([]);
    expect(moves(list, 2, 1)).toEqual([]);
  });

  it('are numbered afresh when two had the same place', () => {
    const list = [
      paper('electricity_bill', 1),
      paper('identity_proof', 1),
      paper('site_photos', 1),
    ];
    expect(moves(list, 2, -1)).toEqual([
      ['site_photos', 2],
      ['identity_proof', 3],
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
