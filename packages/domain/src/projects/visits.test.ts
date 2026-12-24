import { describe, expect, it } from 'vitest';
import type { SlotSuggestion } from './schedule';
import { DEFAULT_SEND_RULES } from '../messaging/send-checks';
import { filterOutbound } from '../messaging/output-filter';
import { maskIdentityNumbers } from '../privacy/identity-numbers';
import {
  cancelledVisitWords,
  pickVisitOffers,
  visitMessageRefusal,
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

  it('name one time once, though two visits were to start then', () => {
    const [one, two] = days as [Date, Date, Date];
    expect(cancelledVisitWords([one, new Date(one)])).toBe(first);
    expect(cancelledVisitWords([one, two, new Date(one), new Date(two)])).toBe(
      `${first} and ${second}`,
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

describe('why a visit’s waiting message may no longer go', () => {
  const visit: MessagedVisit = {
    slotId: A,
    state: 'confirmed',
    startsAt: new Date('2026-12-03T05:00:00Z'),
    with: 'Field Engineer One',
    stands: true,
    replaced: false,
    firstTime: new Date('2026-12-03T05:00:00Z'),
  };
  const before = new Date('2026-12-03T04:59:59Z');
  const values = visitMilestoneValues(visit);

  it.each(['visit_booked', 'visit_reminder'])('%s: confirmed, same time, same person', (name) => {
    const why = (over: Partial<MessagedVisit> = {}, now = before) =>
      visitMessageRefusal(name, values, { ...visit, ...over }, now);
    expect(why()).toBeNull();
    for (const state of ['proposed', 'cancelled', 'done']) {
      expect(why({ state })).toBe('visit_changed');
    }
    expect(why({ stands: false })).toBe('visit_changed');
    expect(why({ startsAt: new Date('2026-12-03T06:00:00Z') })).toBe('visit_changed');
    expect(why({ with: 'Field Engineer Two' })).toBe('visit_changed');
    expect(visitMessageRefusal(name, values, null, before)).toBe('visit_changed');
    expect(why({}, visit.startsAt)).toBe('visit_time_passed');
  });

  it('visit_cancelled: what it says is no longer so, or the first time it names has come', () => {
    // Told the 2nd of a visit that has moved to the 3rd: the time told is what counts.
    const cancelled = {
      ...visit,
      state: 'cancelled',
      firstTime: new Date('2026-12-02T05:00:00Z'),
    };
    const why = (now: string, over: Partial<MessagedVisit> = {}) =>
      visitMessageRefusal('visit_cancelled', ['any day'], { ...cancelled, ...over }, new Date(now));
    expect(why('2026-12-02T04:59:59Z')).toBeNull();
    expect(why('2026-12-02T05:00:00Z')).toBe('visit_time_passed');
    expect(why('2026-12-01T05:00:00Z', { stands: false })).toBe('visit_changed');
    expect(why('2026-12-02T05:00:00Z', { stands: false })).toBe('visit_changed');
  });

  it('reads the stored values with their long numbers masked', () => {
    const crew = { ...visit, with: 'Crew 234567890124' };
    const stored = visitMilestoneValues(crew).map((v) => maskIdentityNumbers(v).text);
    expect(visitMessageRefusal('visit_booked', stored, crew, before)).toBeNull();
  });

  it('leaves every other milestone alone', () => {
    const late = new Date('2027-12-03T05:00:00Z');
    expect(visitMessageRefusal('quote_sent', ['any'], null, late)).toBeNull();
    expect(visitMessageRefusal('installed', ['any'], null, late)).toBeNull();
  });
});
