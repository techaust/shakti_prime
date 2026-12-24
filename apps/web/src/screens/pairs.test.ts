import { CustomerMergePreviewDto, DuplicateRowDto, type DuplicateSideDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { addedFirst, differingFirst, movesNamed, openLeadOf, pairHref, sureness } from './pairs';

type LeadState = DuplicateSideDto['opportunityState'];

function side(n: number, state: LeadState): DuplicateSideDto {
  return {
    accountId: '01990000-0000-7000-8000-00000000b001',
    accountName: 'Meera',
    accountType: 'farm',
    phoneLast4: '4321',
    village: null,
    entityIds: [1],
    addedAt: `2026-10-0${String(n)}T04:30:00.000Z`,
    addedByName: null,
    holds: { leads: 1, quotes: 0, orders: 0 },
    opportunityId: `01990000-0000-7000-8000-00000000c00${String(n)}`,
    pipelineName: 'Farmer pumps',
    stageName: 'New',
    opportunityState: state,
    ownerName: null,
  };
}

function row(
  kind: 'customer' | 'lead',
  first: LeadState,
  second: LeadState,
  [a, b] = [1, 2],
): DuplicateRowDto {
  return DuplicateRowDto.parse({
    id: '01990000-0000-7000-8000-00000000d001',
    entityId: 1,
    kind,
    reason: 'phone',
    signals: ['same_customer', 'same_phone'],
    confidence: 95,
    state: 'open',
    createdAt: '2026-10-06T04:30:00.000Z',
    first: side(a ?? 1, first),
    second: side(b ?? 2, second),
    mergeByManager: false,
  });
}

describe('openLeadOf', () => {
  it('keeps the open lead of an open lead and one to follow up later, whichever side it is', () => {
    expect(openLeadOf(row('lead', 'open', 'nurture'))).toBe('first');
    expect(openLeadOf(row('lead', 'nurture', 'open'))).toBe('second');
  });

  it('leaves the choice to the person for two open leads and for customers', () => {
    expect(openLeadOf(row('lead', 'open', 'open'))).toBeUndefined();
    expect(openLeadOf(row('lead', 'nurture', 'nurture'))).toBeUndefined();
    expect(openLeadOf(row('customer', null, null))).toBeUndefined();
  });
});

describe('movesNamed', () => {
  const none = {
    contacts: 1,
    sites: 0,
    relationships: 2,
    leads: 1,
    archivedLeads: 0,
    tasks: 0,
    tags: 0,
    consents: 0,
    activities: 9,
    quotes: 0,
    orders: 0,
    projects: 0,
    documents: 0,
    products: 0,
    claims: 0,
  };

  it('names what there is, and never says that there are no projects or papers', () => {
    expect(movesNamed(CustomerMergePreviewDto.parse(none))).toEqual([
      { key: 'leads', count: 1 },
      { key: 'contacts', count: 1 },
    ]);
  });

  it('names the papers and the projects, which move too', () => {
    const moved = CustomerMergePreviewDto.parse({ ...none, projects: 1, documents: 3 });
    expect(movesNamed(moved).map(({ key }) => key)).toEqual([
      'leads',
      'projects',
      'documents',
      'contacts',
    ]);
  });
});

describe('a pair', () => {
  it('has an address, and a first record by when it was added', () => {
    expect(pairHref(2, 'abc')).toBe('/duplicates/2/abc');
    expect(addedFirst(row('customer', null, null))).toBe('first');
    expect(addedFirst(row('customer', null, null, [2, 1]))).toBe('second');
  });

  it('says how sure it is in words', () => {
    expect([95, 85, 84, 60, 59, 1].map((n) => sureness(n).key)).toEqual([
      'very',
      'very',
      'likely',
      'likely',
      'maybe',
      'maybe',
    ]);
  });

  it('puts what differs on top, each part in its own order', () => {
    const facts = differingFirst([
      { key: 'phone', first: '1', second: '1' },
      { key: 'leads', first: '1', second: 'None' },
      { key: 'village', first: 'Bagru', second: 'Bagru' },
      { key: 'orders', first: 'None', second: '2' },
    ]);
    expect(facts.map((fact) => fact.key)).toEqual(['leads', 'orders', 'phone', 'village']);
  });
});
