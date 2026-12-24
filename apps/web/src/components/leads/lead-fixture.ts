import type { LeadPageDto, LeadStageDto } from '@shakti/contracts';

const NOW = '2030-03-05T10:00:00.000Z';
const id = (tail: string) => `01990000-0000-7000-8000-00000000${tail}`;

const stage = (n: number, name: string, over: Partial<LeadStageDto> = {}): LeadStageDto => ({
  id: id(`f00${String(n)}`),
  key: name.toLowerCase(),
  name,
  kind: 'open',
  reached: n <= 2,
  current: n === 2,
  reachedAt: n <= 2 ? NOW : null,
  ...over,
});

/** A lead as `loadLeadPage` answers it, for the tests alone: open, sized by nobody, may be called. */
export function leadFixture(over: Partial<LeadPageDto> = {}): LeadPageDto {
  return {
    opportunityId: id('c001'),
    entityId: 1,
    accountId: id('d001'),
    state: 'open',
    customerName: 'Dhanna Ram Bairwa',
    contactName: null,
    language: 'en',
    village: 'Sanganer',
    district: 'Jaipur',
    phoneLast4: '0191',
    consentWithdrawn: false,
    segment: 'residential_rooftop',
    pipelineName: 'Residential Rooftop',
    stageId: id('f002'),
    stageName: 'Qualified',
    score: 40,
    createdAt: NOW,
    source: null,
    owner: { id: id('a001'), name: 'Kavita Sharma', isReader: false },
    stages: [stage(1, 'New'), stage(2, 'Qualified'), stage(3, 'Quoted')],
    waitsFor: null,
    lostReason: null,
    nurtureReason: null,
    reopenUntil: null,
    sizing: 'none',
    size: null,
    sizeGap: 'size_missing',
    quotes: [],
    readiness: { state: 'missing', gaps: ['size_missing'] },
    heldOrder: null,
    sold: false,
    nextCall: null,
    lastContact: null,
    counts: { sizes: 0, calls: 0, chats: 0 },
    exitChecks: [],
    dispositions: [
      {
        id: id('e003'),
        entityId: null,
        segment: null,
        key: 3,
        code: 'not_reachable',
        label: 'Not reachable',
        nextAction: 'retry',
        effect: { kind: 'calls_again', at: NOW },
      },
      {
        id: id('e005'),
        entityId: null,
        segment: null,
        key: 5,
        code: 'not_interested',
        label: 'Not interested',
        nextAction: 'not_interested',
        effect: { kind: 'closes' },
      },
    ],
    attempts: 0,
    maxAttempts: 3,
    recentActivity: [],
    can: { log: true, write: true, assign: false, quote: true, message: false },
    ...over,
  };
}
