import { describe, expect, it } from 'vitest';
import type { SlotSuggestion } from './schedule';
import { DEFAULT_SEND_RULES } from '../messaging/send-checks';
import { filterOutbound } from '../messaging/output-filter';
import { maskIdentityNumbers } from '../privacy/identity-numbers';
import {
  cancelledVisitWords,
  pickVisitOffers,
  visitMessageStands,
  visitMilestoneValues,
  visitTimeWords,
  type MessagedVisit,
} from './visits';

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

describe('the days of the visits one act cancelled', () => {
  const days = ['2026-12-03T05:00:00Z', '2026-12-04T08:30:00Z', '2026-12-05T05:00:00Z'].map(
    (iso) => new Date(iso),
  );
  const [first, second, third] = [
    'Thursday 03-12-2026, 10:30 am',
    'Friday 04-12-2026, 2:00 pm',
    'Saturday 05-12-2026, 10:30 am',
  ];

  it('are named in one line, by start', () => {
    expect(cancelledVisitWords(days.slice(0, 1))).toBe(first);
    expect(cancelledVisitWords([...days.slice(0, 2)].reverse())).toBe(`${first} and ${second}`);
    expect(cancelledVisitWords(days)).toBe(`${first}, ${second} and ${third}`);
  });

  it('beyond three, are counted', () => {
    const more = [6, 7, 8].map((d) => new Date(`2026-12-0${String(d)}T05:00:00Z`));
    expect(cancelledVisitWords([...days, ...more.slice(0, 1)])).toBe(
      `${first}, ${second}, ${third} and 1 more`,
    );
    expect(cancelledVisitWords([...more, ...days])).toBe(
      `${first}, ${second}, ${third} and 3 more`,
    );
  });

  it('go through the output filter and the masking of long numbers as they are, on any day', () => {
    const rules = { ...DEFAULT_SEND_RULES, companyNumbers: [] };
    for (let i = 0; i < 1_500; i += 1) {
      const start = Date.parse('2026-12-01T03:30:00Z') + i * (24 * 60 + 15) * 60_000;
      const words = cancelledVisitWords(
        [0, 1, 2, 3].map((d) => new Date(start + d * 25 * 3_600_000)),
      );
      expect(filterOutbound([words], rules), words).toMatchObject({ ok: true });
      expect(maskIdentityNumbers(words).text).toBe(words);
    }
  });
});

describe('whether a visit’s waiting message still says what is so', () => {
  const visit: MessagedVisit = {
    slotId: A,
    state: 'confirmed',
    startsAt: new Date('2026-12-03T05:00:00Z'),
    with: 'Field Engineer One',
    replaced: false,
  };
  const values = visitMilestoneValues(visit);

  it.each(['visit_booked', 'visit_reminder'])('%s: confirmed, same time, same person', (name) => {
    expect(visitMessageStands(name, values, visit)).toBe(true);
    for (const state of ['proposed', 'cancelled', 'done']) {
      expect(visitMessageStands(name, values, { ...visit, state })).toBe(false);
    }
    const later = new Date('2026-12-03T06:00:00Z');
    expect(visitMessageStands(name, values, { ...visit, startsAt: later })).toBe(false);
    expect(visitMessageStands(name, values, { ...visit, with: 'Field Engineer Two' })).toBe(false);
    expect(visitMessageStands(name, values, null)).toBe(false);
  });

  it('visit_cancelled: unless somebody comes at that time after all', () => {
    const cancelled = { ...visit, state: 'cancelled' };
    expect(visitMessageStands('visit_cancelled', ['any day'], cancelled)).toBe(true);
    expect(
      visitMessageStands('visit_cancelled', ['any day'], { ...cancelled, replaced: true }),
    ).toBe(false);
  });

  it('reads the stored values with their long numbers masked', () => {
    const crew = { ...visit, with: 'Crew 234567890124' };
    const stored = visitMilestoneValues(crew).map((v) => maskIdentityNumbers(v).text);
    expect(visitMessageStands('visit_booked', stored, crew)).toBe(true);
  });

  it('leaves every other milestone alone', () => {
    expect(visitMessageStands('quote_sent', ['any'], null)).toBe(true);
    expect(visitMessageStands('installed', ['any'], null)).toBe(true);
  });
});
