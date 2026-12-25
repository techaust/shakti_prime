import { describe, expect, it } from 'vitest';
import { addDays } from '../projects/schedule';
import { forAllSeeded } from '../seeded-generator';
import { endAfterLastDay } from './last-day';
import { planPeriod, planTakeBack, type TaxPeriod } from './periods';
import { effectiveOn } from './resolve-rate';

const TODAY = '2026-12-24';

/** A period with the terms it taxes by, one letter each. */
interface P extends TaxPeriod {
  terms: string;
}

const same = (a: P, b: P) => a.terms === b.terms;
const everything = () => true;

let made = 0;

/** What `tax.rate.set` writes for a plan. */
function set(rows: P[], terms: string, from: string, lastDay?: string): P[] | null {
  const plan = planPeriod(rows, { from, to: endAfterLastDay(lastDay) }, TODAY);
  if (plan === null) return null;
  const id = (made += 1).toString();
  const next = rows.map((r) => (r.id === plan.cut?.id ? { ...r, effectiveTo: from } : r));
  next.push({
    id,
    terms,
    effectiveFrom: from,
    effectiveTo: plan.effectiveTo,
    plannedTo: plan.plannedTo,
  });
  if (plan.cut !== null && plan.goesOnTo !== undefined && plan.effectiveTo !== null) {
    next.push({
      id: `${id} goes on`,
      terms: plan.cut.terms,
      effectiveFrom: plan.effectiveTo,
      effectiveTo: plan.goesOnTo,
      plannedTo: plan.cut.plannedTo,
    });
  }
  return next.sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? -1 : 1));
}

/** What `tax.rate.take_back` leaves of a plan. */
function takeBack(rows: P[], from: string, free: (p: P) => boolean = everything): P[] {
  const taken = rows.find((r) => r.effectiveFrom === from);
  if (taken === undefined) throw new Error(`nothing starts on ${from}`);
  const { goesOn, joined } = planTakeBack(rows, taken, same, free);
  return rows
    .filter((r) => r.id !== taken.id && r.id !== joined?.id)
    .map((r) => (r.id === goesOn?.period.id ? { ...r, effectiveTo: goesOn.effectiveTo } : r));
}

const said = (rows: P[] | null) =>
  rows?.map((r) => [r.terms, r.effectiveFrom, r.effectiveTo]) ?? null;

/** Sets in turn, each of which must be taken. */
function after(...sets: [string, string, string?][]): P[] {
  return sets.reduce<P[]>((rows, [terms, from, lastDay]) => {
    const next = set(rows, terms, from, lastDay);
    if (next === null) throw new Error(`${terms} from ${from} was refused`);
    return next;
  }, []);
}

describe('where a new rate fits among the others', () => {
  it('ends the one that applied, and goes on after the last day of a bounded one', () => {
    expect(said(after(['a', '2026-04-01'], ['b', '2027-04-01']))).toEqual([
      ['a', '2026-04-01', '2027-04-01'],
      ['b', '2027-04-01', null],
    ]);
    expect(said(after(['a', '2026-04-01'], ['b', '2027-04-01', '2027-06-30']))).toEqual([
      ['a', '2026-04-01', '2027-04-01'],
      ['b', '2027-04-01', '2027-07-01'],
      ['a', '2027-07-01', null],
    ]);
  });

  it('takes a sooner rate before one still to come, which then follows it', () => {
    const rows = after(['a', '2026-04-01'], ['b', '2027-04-01']);
    expect(said(set(rows, 'c', '2027-01-01'))).toEqual([
      ['a', '2026-04-01', '2027-01-01'],
      ['c', '2027-01-01', '2027-04-01'],
      ['b', '2027-04-01', null],
    ]);
    // Up to the day before the one to come, and to a day sooner than that.
    expect(said(set(rows, 'c', '2027-01-01', '2027-03-31'))).toEqual([
      ['a', '2026-04-01', '2027-01-01'],
      ['c', '2027-01-01', '2027-04-01'],
      ['b', '2027-04-01', null],
    ]);
    expect(said(set(rows, 'c', '2027-01-01', '2027-01-31'))).toEqual([
      ['a', '2026-04-01', '2027-01-01'],
      ['c', '2027-01-01', '2027-02-01'],
      ['a', '2027-02-01', '2027-04-01'],
      ['b', '2027-04-01', null],
    ]);
    // Before the first rate of all there is nothing to end.
    expect(said(set(after(['b', '2027-04-01']), 'c', '2027-01-01'))).toEqual([
      ['c', '2027-01-01', '2027-04-01'],
      ['b', '2027-04-01', null],
    ]);
  });

  it('refuses the same first day, a last day past the next start, and a change of what has ended', () => {
    const rows = after(['a', '2026-04-01'], ['b', '2027-04-01']);
    expect(set(rows, 'c', '2027-04-01')).toBeNull();
    expect(set(rows, 'c', '2027-01-01', '2027-04-01')).toBeNull();
    const past = after(['a', '2025-04-01'], ['b', '2026-04-01']);
    expect(set(past, 'c', '2025-10-01')).toBeNull();
    expect(set(past, 'c', '2025-10-01', '2025-12-31')).toBeNull();
    expect(set(past, 'c', '2025-01-01')).toBeNull();
    // A period wholly before the first one touches nothing.
    expect(set(past, 'c', '2025-01-01', '2025-03-31')).not.toBeNull();
  });
});

describe('what taking a rate back leaves', () => {
  it('gives the one before it back the end it had', () => {
    const open = after(['a', '2026-04-01']);
    const cut = set(open, 'b', '2027-04-01') ?? [];
    expect(said(takeBack(cut, '2027-04-01'))).toEqual(said(open));
    const twice = set(cut, 'c', '2027-01-01') ?? [];
    expect(said(takeBack(twice, '2027-01-01'))).toEqual(said(cut));
    // The one to come first, then the sooner one: each in any order.
    expect(said(takeBack(takeBack(twice, '2027-04-01'), '2027-01-01'))).toEqual(said(open));
    expect(said(takeBack(takeBack(twice, '2027-01-01'), '2027-04-01'))).toEqual(said(open));
  });

  it('keeps the last day somebody set, and joins the two pieces a bounded one made', () => {
    const planned = after(['a', '2026-04-01', '2027-06-30'], ['b', '2027-04-01', '2027-04-30']);
    expect(said(planned)).toEqual([
      ['a', '2026-04-01', '2027-04-01'],
      ['b', '2027-04-01', '2027-05-01'],
      ['a', '2027-05-01', '2027-07-01'],
    ]);
    expect(said(takeBack(planned, '2027-04-01'))).toEqual([['a', '2026-04-01', '2027-07-01']]);
    // A piece somebody used stays, and the first goes on up to it.
    expect(said(takeBack(planned, '2027-04-01', () => false))).toEqual([
      ['a', '2026-04-01', '2027-05-01'],
      ['a', '2027-05-01', '2027-07-01'],
    ]);
  });

  it('starts nothing where the one before had ended by itself, or there was none', () => {
    const ended = after(['a', '2026-04-01', '2027-03-31'], ['b', '2027-04-01']);
    expect(said(takeBack(ended, '2027-04-01'))).toEqual([['a', '2026-04-01', '2027-04-01']]);
    expect(said(takeBack(after(['b', '2027-04-01']), '2027-04-01'))).toEqual([]);
  });
});

it('never leaves a day with two rates, and a rate set takes no day from having one', () => {
  forAllSeeded(24_122_026, 200, (random) => {
    const days = Array.from({ length: 640 }, (_, n) => addDays('2026-06-01', n));
    const covered = (rows: P[]) =>
      days.map((day) => rows.filter((r) => effectiveOn(r, day)).length);
    let rows = after(['a', '2026-06-01']);
    for (let step = 0; step < 8; step += 1) {
      const before = covered(rows);
      const taken = rows.length > 1 && random.int(0, 3) === 0 ? random.pick(rows) : undefined;
      if (taken === undefined) {
        const from = random.int(1, 500);
        const lastDay = random.chance() ? undefined : days[from + random.int(0, 120)];
        rows = set(rows, `set ${String(step)}`, days[from] ?? '', lastDay) ?? rows;
        // One comparison of all days: a million calls of `expect()` took the test's five seconds.
        const lost = covered(rows).findIndex((n, day) => n < (before[day] ?? 0));
        expect(days[lost]).toBeUndefined();
      } else {
        const free = random.chance();
        rows = takeBack(rows, taken.effectiveFrom, () => free);
      }
      expect(Math.max(...covered(rows))).toBeLessThanOrEqual(1);
      for (const r of rows) {
        expect(r.effectiveTo === null || r.effectiveTo > r.effectiveFrom).toBe(true);
        expect(
          r.plannedTo === null || (r.effectiveTo !== null && r.effectiveTo <= r.plannedTo),
        ).toBe(true);
      }
    }
  });
});
