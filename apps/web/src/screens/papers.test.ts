import type { CustomerDocumentsDto, DocumentRequirementDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { DOCUMENT_REQUIREMENT_KEYS } from './document-values';
import { isLive, isStepOf, kindOf, papersFor, papersOfStep, papersWanted } from './papers';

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

const filedPaper = (requirementKey: string, unfiledAt: string | null = null) =>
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
    documents: [filedPaper('electricity_bill')],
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
      papersFor({ ...view, documents: [filedPaper('site_photos', unfiledAt)] }, 'standard')
        .optional;
    expect(offered(null)).toEqual([]);
    expect(offered('2026-12-20T04:30:00.000Z')).toEqual([photos]);
  });
});

describe('the papers a customer is asked for', () => {
  const ask = { askedAt: '2026-12-23T18:31:00.000Z', askedToday: true, outcome: null };
  const needed = (stepKey: string) => ({ requirementKey: 'agreement' as const, stepKey });

  it('are those of the step the project stands at, with its last ask', () => {
    expect(
      papersWanted({
        stepKey: 'survey',
        neededLater: [needed('handover')],
        missingOf: { survey: ['identity_proof'], handover: ['agreement'] },
        asks: { survey: ask },
      }),
    ).toEqual({ stepKey: 'survey', missing: ['identity_proof'], ask });
  });

  it('are those of the next step that needs any, and none where no step does', () => {
    const later = { stepKey: 'survey', neededLater: [needed('handover')], asks: {} };
    expect(papersWanted({ ...later, missingOf: { handover: ['agreement'] } })).toEqual({
      stepKey: 'handover',
      missing: ['agreement'],
      ask: undefined,
    });
    expect(papersWanted({ ...later, neededLater: [], missingOf: {} })).toBeUndefined();
    expect(papersWanted({ ...later, stepKey: null, neededLater: [], missingOf: {} })).toBe(
      undefined,
    );
  });

  it('are asked for while the project goes on', () => {
    expect(
      (['active', 'on_hold', 'completed', 'cancelled'] as const).map((state) => isLive({ state })),
    ).toEqual([true, true, false, false]);
  });
});
