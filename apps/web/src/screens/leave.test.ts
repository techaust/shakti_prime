import { describe, expect, it } from 'vitest';
import { awayInWeeks, twoWeeksFrom } from './leave';

describe('the two weeks of who is away', () => {
  it('begin on the Monday of the day’s week, over the end of a year', () => {
    const days = twoWeeksFrom('2026-12-27');
    expect(days).toHaveLength(14);
    expect([days[0], days.at(-1)]).toEqual(['2026-12-21', '2027-01-03']);
    expect(twoWeeksFrom('2026-12-21')[0]).toBe('2026-12-21');
  });

  it('have a row a person, the first to go first, and leave out what is outside them', () => {
    const waits = (employeeId: string, fromDate: string, toDate: string) => ({
      employeeId,
      employeeName: `Person ${employeeId}`,
      fromDate,
      toDate,
    });
    const people = awayInWeeks(
      twoWeeksFrom('2026-12-23'),
      [
        { employeeId: 'a', name: 'Person a', fromDate: '2026-12-29', toDate: '2026-12-30' },
        { employeeId: 'b', name: 'Person b', fromDate: '2026-12-22', toDate: '2026-12-22' },
      ],
      [
        waits('a', '2026-12-24', '2026-12-24'),
        waits('c', '2026-12-01', '2026-12-20'),
        waits('c', '2027-01-04', '2027-01-05'),
      ],
    );
    expect(people.map((p) => p.employeeId)).toEqual(['b', 'a']);
    expect(people[1]?.spells).toEqual([
      { state: 'waits', from: '2026-12-24', to: '2026-12-24' },
      { state: 'approved', from: '2026-12-29', to: '2026-12-30' },
    ]);
  });
});
