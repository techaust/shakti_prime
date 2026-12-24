import type { CustomerDocumentsDto, DocumentRequirementDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { papersFor } from './papers';

const requirement = (
  requirementKey: DocumentRequirementDto['requirementKey'],
  stepKey: DocumentRequirementDto['stepKey'],
  mandatory: boolean,
  position = 1,
): DocumentRequirementDto =>
  ({
    id: `${stepKey}-${requirementKey}`,
    flow: 'standard',
    stepKey,
    requirementKey,
    acceptedKinds: ['other'],
    mandatory,
    position,
  }) as unknown as DocumentRequirementDto;

const paper = (requirementKey: string, unfiledAt: string | null = null) =>
  ({
    id: requirementKey,
    kind: 'other',
    requirementKey,
    unfiledAt,
  }) as unknown as CustomerDocumentsDto['documents'][number];

const bill = requirement('electricity_bill', 'survey', true, 2);
const identity = requirement('identity_proof', 'survey', true, 1);
const photos = requirement('site_photos', 'survey', false, 3);
const report = requirement('commissioning_report', 'commission', true);

describe('the papers a project still needs', () => {
  const view = {
    requirements: [report, photos, bill, identity],
    missing: [
      { flow: 'standard', stepKey: 'survey', requirementKeys: ['identity_proof'] },
      { flow: 'standard', stepKey: 'commission', requirementKeys: ['commissioning_report'] },
    ] as unknown as CustomerDocumentsDto['missing'],
    documents: [paper('electricity_bill')],
  };

  it('are those missing, by the steps of a project, with what may be added apart', () => {
    const { missing, optional } = papersFor(view, 'standard');
    expect(missing).toEqual([identity, report]);
    expect(optional).toEqual([photos]);
  });

  it('are none for a kind of project that asks for none', () => {
    expect(papersFor(view, 'surya_ghar')).toEqual({ missing: [], optional: [] });
  });

  it('offers what may be added until it is there, and again once it was taken off', () => {
    const offered = (unfiledAt: string | null) =>
      papersFor({ ...view, documents: [paper('site_photos', unfiledAt)] }, 'standard').optional;
    expect(offered(null)).toEqual([]);
    expect(offered('2026-12-20T04:30:00.000Z')).toEqual([photos]);
  });
});
