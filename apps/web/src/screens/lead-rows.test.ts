import type { LeadListItemDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { stageNames, toLeadRows } from './lead-rows';

const id = (n: number) => `01990000-0000-7000-8000-00000000f0${String(n).padStart(2, '0')}`;

const lead: LeadListItemDto = {
  id: id(1),
  entityId: 2,
  pipelineId: id(2),
  stageId: id(3),
  state: 'open',
  score: 65,
  scoreReasons: [{ factor: 'source', points: 15, labelKey: 'leads.score.reasons.source' }],
  scoreChangedAt: '2026-12-01T05:00:00.000Z',
  scoreChangedBy: { kind: 'overnight' },
  ownerId: id(4),
  teamId: id(5),
  siteId: id(6),
  account: { id: id(7), type: 'farm', name: 'Meena Farms' },
  contact: { id: id(8), name: 'Kamla Meena', phone: '+919876540001' },
  phoneIsDnd: false,
  callConsentWithdrawn: false,
  updatedAt: '2026-12-02T05:00:00.000Z',
};

describe('the rows of the leads list', () => {
  it('hold what the list shows and nothing it does not (js-budget.json, /leads)', () => {
    expect(toLeadRows({ items: [lead], nextCursor: 'next' })).toEqual({
      items: [
        {
          id: id(1),
          entityId: 2,
          accountId: id(7),
          customer: 'Meena Farms',
          contact: 'Kamla Meena',
          phone: '+919876540001',
          callable: true,
          stageId: id(3),
          state: 'open',
          score: 65,
          reasons: [{ factor: 'source', points: 15 }],
          scoreChangedAt: '2026-12-01T05:00:00.000Z',
          scoreChangedBy: { kind: 'overnight' },
          updatedAt: '2026-12-02T05:00:00.000Z',
        },
      ],
      nextCursor: 'next',
    });
  });

  it('offer no call to a number on the do-not-disturb list or without consent', () => {
    const { items } = toLeadRows({
      items: [
        { ...lead, phoneIsDnd: true },
        { ...lead, callConsentWithdrawn: true },
        { ...lead, contact: null },
      ],
      nextCursor: null,
    });
    expect(items.map((r) => [r.phone, r.callable])).toEqual([
      ['+919876540001', false],
      ['+919876540001', false],
      [null, true],
    ]);
  });

  it('name each stage by its id, whichever line of business it belongs to', () => {
    const stage = (n: number, name: string) => ({
      id: id(n),
      key: name,
      name,
      kind: 'open' as const,
    });
    const pipeline = { key: 'p', name: 'P', segment: 'farmer_pumps' as const, entityId: null };
    expect(
      stageNames([
        { ...pipeline, id: id(20), stages: [stage(21, 'New'), stage(22, 'Qualified')] },
        { ...pipeline, id: id(30), stages: [stage(31, 'New')] },
      ]),
    ).toEqual({ [id(21)]: 'New', [id(22)]: 'Qualified', [id(31)]: 'New' });
  });
});
