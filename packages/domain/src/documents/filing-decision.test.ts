import { describe, expect, it } from 'vitest';
import { WORKSHOP_DEFAULTS } from '../workshop-defaults';
import { decideFiling, type FilingFacts } from './filing-decision';

const SURE: FilingFacts = {
  trial: false,
  senderIsCustomer: true,
  identityPaper: false,
  answer: { kind: 'electricity_bill', confidence: 0.92 },
  threshold: WORKSHOP_DEFAULTS.documents.classifyThreshold,
  requested: [
    { requirementKey: 'electricity_bill', acceptedKinds: ['electricity_bill'] },
    { requirementKey: 'site_photos', acceptedKinds: ['site_photo'] },
  ],
};

describe('decideFiling (phase4 §2 question 9)', () => {
  it('files a sure answer of a requested kind from the customer, outside the trial', () => {
    expect(decideFiling(SURE)).toEqual({
      file: true,
      kind: 'electricity_bill',
      confidence: 0.92,
      requirementKey: 'electricity_bill',
    });
  });

  it('files at the threshold and leaves anything below it for a person', () => {
    expect(decideFiling({ ...SURE, answer: { kind: 'site_photo', confidence: 0.85 } })).toEqual({
      file: true,
      kind: 'site_photo',
      confidence: 0.85,
      requirementKey: 'site_photos',
    });
    expect(decideFiling({ ...SURE, answer: { kind: 'site_photo', confidence: 0.849 } })).toEqual({
      file: false,
      because: 'low_confidence',
    });
  });

  it('leaves a stranger’s file for a person, however sure the answer', () => {
    expect(
      decideFiling({
        ...SURE,
        senderIsCustomer: false,
        answer: { kind: 'electricity_bill', confidence: 1 },
      }),
    ).toEqual({ file: false, because: 'sender_not_customer' });
  });

  it('leaves everything for a person during the trial, saying what else would have stopped it', () => {
    expect(decideFiling({ ...SURE, trial: true })).toEqual({ file: false, because: 'trial' });
    expect(
      decideFiling({ ...SURE, trial: true, answer: { kind: 'agreement', confidence: 0.99 } }),
    ).toEqual({ file: false, because: 'kind_not_requested' });
  });

  it('treats no answer as not sure', () => {
    expect(decideFiling({ ...SURE, answer: null })).toEqual({ file: false, because: 'not_sure' });
  });

  it('files an identity or bank paper only as one', () => {
    expect(decideFiling({ ...SURE, identityPaper: true })).toEqual({
      file: false,
      because: 'identity_paper',
    });
    expect(
      decideFiling({
        ...SURE,
        identityPaper: true,
        answer: { kind: 'identity_proof', confidence: 0.9 },
        requested: [{ requirementKey: 'identity_proof', acceptedKinds: ['identity_proof'] }],
      }),
    ).toMatchObject({ file: true, requirementKey: 'identity_proof' });
  });

  it('leaves a kind the request did not ask for to a person', () => {
    expect(
      decideFiling({ ...SURE, answer: { kind: 'net_meter_certificate', confidence: 0.97 } }),
    ).toEqual({ file: false, because: 'kind_not_requested' });
  });
});
