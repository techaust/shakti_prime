import { describe, expect, it } from 'vitest';
import type { SlotSuggestion } from './schedule';
import { pickVisitOffers, visitMilestoneValues, visitTimeWords } from './visits';

// Visit booking's pure parts (J9, docs/03-roadmap-appendix/phase4.md §8.2).

const A = '01990000-0000-7000-8000-0000000000e1';
const B = '01990000-0000-7000-8000-0000000000e2';
const at = (iso: string, engineerId = A, travelMin: number | null = null): SlotSuggestion => ({
  engineerId,
  startsAt: new Date(iso),
  endsAt: new Date(new Date(iso).getTime() + 2 * 3_600_000),
  travelMin,
});

describe('pickVisitOffers', () => {
  it('takes one time a day first, in the finder’s order, and answers them by start', () => {
    const found = [
      at('2026-12-04T04:00:00Z', A, 10),
      at('2026-12-04T06:00:00Z', B, 12),
      at('2026-12-03T04:00:00Z', A, 20),
      at('2026-12-05T04:00:00Z', B, 30),
    ];
    expect(pickVisitOffers(found).map((s) => s.startsAt.toISOString())).toEqual([
      '2026-12-03T04:00:00.000Z',
      '2026-12-04T04:00:00.000Z',
      '2026-12-05T04:00:00.000Z',
    ]);
  });

  it('fills with other times of the same days, never two at one start', () => {
    const found = [
      at('2026-12-03T04:00:00Z', A),
      at('2026-12-03T04:00:00Z', B),
      at('2026-12-03T08:00:00Z', B),
    ];
    const picked = pickVisitOffers(found);
    expect(picked.map((s) => [s.startsAt.toISOString(), s.engineerId])).toEqual([
      ['2026-12-03T04:00:00.000Z', A],
      ['2026-12-03T08:00:00.000Z', B],
    ]);
  });

  it('offers nothing when the finder found nothing, and at most the count asked', () => {
    expect(pickVisitOffers([])).toEqual([]);
    const many = [1, 2, 3, 4, 5].map((d) => at(`2026-12-0${String(d)}T04:00:00Z`));
    expect(pickVisitOffers(many)).toHaveLength(3);
    expect(pickVisitOffers(many, 2)).toHaveLength(2);
  });
});

describe('the visit milestone values', () => {
  it('give who comes and when, in India, as the documents write a date', () => {
    expect(visitTimeWords(new Date('2026-12-03T05:00:00Z'))).toBe('Thursday 03-12-2026, 10:30 am');
    expect(visitTimeWords(new Date('2026-12-03T12:30:00Z'))).toBe('Thursday 03-12-2026, 6:00 pm');
    expect(
      visitMilestoneValues({
        with: 'Field Engineer One',
        startsAt: new Date('2026-12-03T05:00:00Z'),
      }),
    ).toEqual(['Field Engineer One', 'Thursday 03-12-2026, 10:30 am']);
  });
});
