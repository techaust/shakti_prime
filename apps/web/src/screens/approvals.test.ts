import type { PaperToCheckDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  approvalsAddress,
  approvalsHref,
  countsFor,
  kindsFor,
  paperChoices,
  paperHref,
} from './approvals';
import { documentQueueHref } from './projects';

const INTAKE = '01990000-0000-7000-8000-00000000d101';

describe('the addresses of Papers and approvals', () => {
  it('opens what the person does, and narrows by nothing it does not know', () => {
    const plain = { side: 'todo', filters: {} };
    expect(approvalsAddress({})).toEqual(plain);
    expect(approvalsAddress({ side: 'both', kind: 'visit', company: 'x', q: 'a' })).toEqual(plain);
    expect(approvalsHref('todo')).toBe('/projects/approvals');
  });

  it('reads back what it writes, on both sides', () => {
    for (const side of ['todo', 'waiting'] as const) {
      const filters = { entityId: 2, group: 'check', q: 'kamla devi' } as const;
      const url = new URL(approvalsHref(side, filters), 'https://bos.local');
      expect(approvalsAddress(Object.fromEntries(url.searchParams))).toEqual({ side, filters });
    }
  });

  it('keeps the filters on a paper, and opens a company’s papers from a project', () => {
    expect(paperHref({ entityId: 1, intakeId: INTAKE }, { q: 'jat' })).toBe(
      `/projects/approvals/1/${INTAKE}?q=jat`,
    );
    expect(paperHref({ entityId: 1, intakeId: INTAKE })).toBe(`/projects/approvals/1/${INTAKE}`);
    expect(documentQueueHref(3)).toBe('/projects/approvals?kind=paper&company=3');
    expect(documentQueueHref(3)).toBe(approvalsHref('todo', { entityId: 3, group: 'paper' }));
  });
});

describe('what a paper is filed as', () => {
  const paper: PaperToCheckDto = {
    intakeId: INTAKE,
    entityId: 1,
    projectId: '01990000-0000-7000-8000-00000000d102',
    projectNo: 'PRJ/0007',
    customerName: 'Kamla Devi',
    village: 'Sikar',
    receivedAt: '2026-12-23T05:00:00.000Z',
    suggestedKind: 'property_papers',
    confidence: 0.91,
    reviewReason: 'trial',
    senderIsCustomer: true,
    sensitive: false,
    stepKey: 'survey',
    askedFor: ['electricity_bill', 'property_papers'],
    needed: ['electricity_bill', 'property_papers', 'identity_proof', 'site_photos'],
    accepts: [
      { requirementKey: 'electricity_bill', kinds: ['electricity_bill'] },
      { requirementKey: 'property_papers', kinds: ['property_papers', 'agreement'] },
      { requirementKey: 'identity_proof', kinds: ['identity_proof'] },
      { requirementKey: 'site_photos', kinds: ['site_photo'] },
    ],
    mayFile: true,
    mayFileSensitive: true,
    next: null,
    left: 1,
  };
  const offered = (over: Partial<PaperToCheckDto> = {}) =>
    paperChoices({ ...paper, ...over }).map((one) => `${one.kind} ${one.why}`);

  it('offers our guess first, then what was asked for, then what the step needs, each once', () => {
    expect(offered()).toEqual([
      'property_papers suggested',
      'electricity_bill asked',
      'agreement asked',
      'identity_proof needed',
      'site_photo needed',
    ]);
    expect(offered({ suggestedKind: null })[0]).toBe('electricity_bill asked');
  });

  it('offers nothing that is here already, and no identity paper to who may not see one', () => {
    expect(offered({ needed: ['site_photos'] })).toEqual([
      'property_papers suggested',
      'site_photo needed',
    ]);
    expect(offered({ mayFileSensitive: false })).not.toContain('identity_proof needed');
    expect(kindsFor({ sensitive: false, mayFileSensitive: false })).not.toContain('bank_proof');
  });

  it('an identity or bank paper is filed only as one', () => {
    expect(kindsFor({ sensitive: true, mayFileSensitive: true })).toEqual([
      'identity_proof',
      'bank_proof',
    ]);
    expect(offered({ sensitive: true })).toEqual(['identity_proof needed']);
  });

  it('a kind counts for what takes it, and for nothing when nothing asked for does', () => {
    expect(countsFor(paper, 'agreement')).toEqual(['property_papers']);
    expect(countsFor(paper, 'net_meter_certificate')).toEqual([]);
    const both = {
      accepts: [...paper.accepts, { requirementKey: 'agreement', kinds: ['agreement'] } as const],
    };
    expect(countsFor(both as Pick<PaperToCheckDto, 'accepts'>, 'agreement')).toEqual([
      'property_papers',
      'agreement',
    ]);
  });
});
