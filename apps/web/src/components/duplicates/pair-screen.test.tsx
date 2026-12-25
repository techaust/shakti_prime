// @vitest-environment jsdom
import { DuplicatePairDto, type DuplicateSideDto } from '@shakti/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { acted, button, click, mount, settled, unmount } from '../../testing/mount';
import { PairScreen } from './pair-screen';

// A pair on a page of its own, with the real React: which record is kept, what the question says
// before anything is joined, and what is sent.

const sent = vi.hoisted(() => ({
  preview: vi.fn<(input: { keptAccountId: string }) => unknown>(),
  joinCustomers: vi.fn<(...input: unknown[]) => unknown>(),
  joinLeads: vi.fn<(...input: unknown[]) => unknown>(),
  apart: vi.fn<(...input: unknown[]) => unknown>(),
  push: vi.fn(),
}));
vi.mock('../../actions/duplicates', () => ({
  previewCustomerMerge: (input: { keptAccountId: string }) => Promise.resolve(sent.preview(input)),
  mergeCustomers: (...input: unknown[]) => Promise.resolve(sent.joinCustomers(...input)),
  mergeLeads: (...input: unknown[]) => Promise.resolve(sent.joinLeads(...input)),
  dismissDuplicate: (...input: unknown[]) => Promise.resolve(sent.apart(...input)),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: sent.push, refresh: vi.fn() }),
}));

const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
/** Why the pair was put forward; no reason of a refusal, which the catalogue's check looks for. */
const SAME_PHONE = 'phone' as const;
const [FIRST, SECOND, PAIR, NEXT] = [id(1), id(2), id(3), id(4)];
const NONE = {
  contacts: 0,
  sites: 0,
  relationships: 0,
  leads: 0,
  archivedLeads: 0,
  tasks: 0,
  tags: 0,
  consents: 0,
  activities: 0,
  quotes: 0,
  orders: 0,
  projects: 0,
  documents: 0,
  products: 0,
  claims: 0,
};

const side = (n: number, change: Partial<DuplicateSideDto> = {}): DuplicateSideDto => ({
  accountId: id(n),
  accountName: n === 1 ? 'Mohan Lal Saini' : 'Mohanlal Saini',
  accountType: 'farm',
  phoneLast4: '4417',
  village: 'Renwal',
  entityIds: [1],
  addedAt: `2026-0${String(n)}-12T04:30:00.000Z`,
  addedByName: 'Farida Khan',
  holds: { leads: 1, quotes: 0, orders: n === 1 ? 1 : 0 },
  opportunityId: null,
  pipelineName: null,
  stageName: null,
  opportunityState: null,
  ownerName: null,
  ...change,
});

function pair(change: Partial<DuplicatePairDto['pair']> = {}, next = true): DuplicatePairDto {
  const facts = { lookedAfterBy: null, lastContactAt: null, papers: 0 };
  return DuplicatePairDto.parse({
    pair: {
      id: PAIR,
      entityId: 1,
      kind: 'customer',
      reason: SAME_PHONE,
      signals: ['same_phone', 'same_village'],
      confidence: 95,
      state: 'open',
      createdAt: '2026-10-06T04:30:00.000Z',
      first: side(1),
      second: side(2),
      mergeByManager: false,
      ...change,
    },
    otherCompany: false,
    facts: { first: { ...facts, papers: 3 }, second: facts },
    place: { number: 1, of: 3 },
    next: next ? { entityId: 1, candidateId: NEXT } : null,
  });
}

const show = (data: DuplicatePairDto, maySwitch = false) =>
  mount(<PairScreen initial={data} companies={{ 1: 'Shakti Supreme' }} maySwitch={maySwitch} />);
const text = () => document.body.textContent;
const question = () => document.querySelector('[role="alertdialog"]')?.textContent ?? '';

sent.preview.mockImplementation(({ keptAccountId }) => ({
  ok: true,
  data: keptAccountId === FIRST ? { ...NONE, leads: 1 } : { ...NONE, leads: 1, documents: 3 },
}));

afterEach(async () => {
  await unmount();
  for (const one of [sent.joinCustomers, sent.joinLeads, sent.apart, sent.push]) one.mockReset();
});

describe('a pair of customers', () => {
  it('keeps the one added first until another is chosen, and counts what moves for each', async () => {
    await show(pair());
    await settled();
    expect(text()).toContain('Pair 1 of 3. They have the same phone number and the same village.');
    expect(text()).toContain('Mohan Lal Saini stays. 1 lead of the other one');
    const second = document.querySelector<HTMLInputElement>('input[value="second"]');
    await acted(() => second?.click());
    await settled();
    expect(text()).toContain('Mohanlal Saini stays. 1 lead and 3 papers of the other one');
  });

  it('asks before it joins them, then opens the next pair', async () => {
    sent.joinCustomers.mockReturnValue({ ok: true, data: {} });
    await show(pair());
    await settled();
    await click(button('Join them'));
    await settled();
    expect(sent.joinCustomers).not.toHaveBeenCalled();
    expect(question()).toContain('You keep Mohan Lal Saini. 1 lead');
    await click(button('Join them', document.querySelector('[role="alertdialog"]') ?? document));
    await settled();
    expect(sent.joinCustomers.mock.calls[0]?.[0]).toMatchObject({
      entityId: 1,
      keptAccountId: FIRST,
      mergedAccountId: SECOND,
      candidateId: PAIR,
    });
    expect(sent.push).toHaveBeenCalledWith(`/duplicates/1/${NEXT}`);
  });

  it('goes back to the list after the last pair, and joins nothing on No', async () => {
    sent.apart.mockReturnValue({ ok: true, data: {} });
    await show(pair({}, false));
    await click(button('Not the same'));
    await settled();
    await click(button('They are different'));
    await settled();
    expect(sent.apart.mock.calls[0]?.[0]).toEqual({ entityId: 1, candidateId: PAIR });
    expect(sent.joinCustomers).not.toHaveBeenCalled();
    expect(sent.push).toHaveBeenCalledWith('/customers?view=may_be_same');
  });

  it('says whose work it is where the reader may not join them', async () => {
    sent.preview.mockClear();
    await show(pair({ mergeByManager: true }));
    await settled();
    expect(text()).toContain('Ask a General Manager or an Executive to join them.');
    expect(() => button('Join them')).toThrow();
    expect(button('Not the same')).toBeDefined();
    expect(sent.preview).not.toHaveBeenCalled();
  });

  it('says before the press that one of them is with a company the reader is not in', async () => {
    sent.preview.mockClear();
    const shared = { ...pair(), otherCompany: true };
    await show(shared);
    await settled();
    expect(text()).toContain('Ask an Executive, or someone who works for both companies');
    expect(document.querySelectorAll('input[type="radio"]')).toHaveLength(0);
    expect(() => button('Join them')).toThrow();
    expect(button('Not the same')).toBeDefined();
    expect(sent.preview).not.toHaveBeenCalled();
    await unmount();
    // One who works for more companies than they look at now is told how to see the other.
    await show(shared, true);
    expect(text()).toContain('Switch to all companies to join them.');
    expect(() => button('Join them')).toThrow();
  });

  it('answered by somebody meanwhile says how, and asks nothing', async () => {
    await show(pair({ state: 'merged' }));
    expect(text()).toContain('These two were joined.');
    expect(() => button('Join them')).toThrow();
    expect(() => button('Not the same')).toThrow();
  });
});

describe('a pair of leads', () => {
  it('keeps the open one of an open lead and one to follow up later, without a choice', async () => {
    sent.joinLeads.mockReturnValue({ ok: true, data: {} });
    const lead = (n: number, opportunityState: 'open' | 'nurture') =>
      side(n, {
        opportunityId: id(10 + n),
        pipelineName: 'Farmer pumps',
        stageName: 'New',
        opportunityState,
      });
    await show(pair({ kind: 'lead', first: lead(1, 'nurture'), second: lead(2, 'open') }));
    expect(document.querySelectorAll('input[type="radio"]')).toHaveLength(0);
    expect(text()).toContain('The open lead is kept');
    await click(button('Join them'));
    await settled();
    expect(question()).toContain('This cannot be undone.');
    await click(button('Join them', document.querySelector('[role="alertdialog"]') ?? document));
    await settled();
    expect(sent.joinLeads.mock.calls[0]?.[0]).toMatchObject({
      keptOpportunityId: id(12),
      mergedOpportunityId: id(11),
    });
  });
});
