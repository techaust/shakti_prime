import { describe, expect, it } from 'vitest';
import {
  addDays,
  boardColumns,
  boardDays,
  dayPoints,
  isDay,
  istInstant,
  istTime,
  lengthMinutes,
  moveToCell,
  sameMove,
  scheduleHref,
  scheduleTab,
  slotColumn,
  slotInRow,
  weekStart,
} from './schedule';

// J5's board (docs/03-roadmap-appendix/phase4.md §7.2): days, hours and moves, in IST.
const at = (ist: string) => new Date(`${ist}:00+05:30`).toISOString();

describe('the board days and columns', () => {
  it('starts a week on Monday and counts seven days', () => {
    expect(weekStart('2026-12-03')).toBe('2026-11-30');
    expect(weekStart('2026-11-30')).toBe('2026-11-30');
    expect(weekStart('2026-12-06')).toBe('2026-11-30');
    expect(boardDays('2026-12-03', 'week')).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ]);
    expect(boardDays('2026-12-03', 'day')).toEqual(['2026-12-03']);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('shows the hours 08:00 to 19:00 for a day', () => {
    const hours = boardColumns('2026-12-03', 'day');
    expect(hours[0]).toBe('2026-12-03T08');
    expect(hours.at(-1)).toBe('2026-12-03T19');
    expect(hours).toHaveLength(12);
  });

  it('tells a real day from anything else', () => {
    expect(isDay('2026-02-28')).toBe(true);
    expect(isDay('2026-02-30')).toBe(false);
    expect(isDay('28-02-2026')).toBe(false);
    expect(isDay(undefined)).toBe(false);
  });

  it('reads a tab, and builds the board’s address', () => {
    expect(scheduleTab('queue')).toBe('queue');
    expect(scheduleTab('map')).toBe('board');
    expect(
      scheduleHref({ entityId: 2, tab: 'away', day: '2026-12-03', range: 'day', view: 'crew' }),
    ).toBe('/projects/schedule?company=2&tab=away&day=2026-12-03&range=day&view=crew');
  });
});

describe('where a visit sits', () => {
  it('in its start’s day for a week, and its start’s hour for a day, in IST', () => {
    expect(slotColumn(at('2026-12-03T00:30'), '2026-11-30', 'week')).toBe('2026-12-03');
    expect(slotColumn(at('2026-12-03T10:45'), '2026-12-03', 'day')).toBe('2026-12-03T10');
    expect(slotColumn(at('2026-12-03T06:00'), '2026-12-03', 'day')).toBe('2026-12-03T08');
    expect(slotColumn(at('2026-12-03T22:00'), '2026-12-03', 'day')).toBe('2026-12-03T19');
    // A visit that started the night before sits in the first hour.
    expect(slotColumn(at('2026-12-02T23:00'), '2026-12-03', 'day')).toBe('2026-12-03T08');
  });

  it('in its engineer’s row or its crew’s row', () => {
    const slot = { engineerId: 'e1', crewId: null };
    expect(slotInRow(slot, { id: 'e1', kind: 'engineer' })).toBe(true);
    expect(slotInRow(slot, { id: 'e1', kind: 'crew' })).toBe(false);
    expect(slotInRow({ engineerId: null, crewId: 'c1' }, { id: 'c1', kind: 'crew' })).toBe(true);
  });
});

describe('a drop', () => {
  const slot = {
    engineerId: 'e1',
    crewId: null,
    startsAt: at('2026-12-03T10:15'),
    endsAt: at('2026-12-03T11:45'),
  };

  it('in the week view keeps the time of day and the length, on the new day and row', () => {
    const move = moveToCell(slot, { id: 'e2', kind: 'engineer' }, '2026-12-05', 'week');
    expect(move).toEqual({
      engineerId: 'e2',
      crewId: null,
      startsAt: at('2026-12-05T10:15'),
      endsAt: at('2026-12-05T11:45'),
    });
  });

  it('in the day view moves to the hour, keeping the minutes and the length', () => {
    expect(moveToCell(slot, { id: 'c1', kind: 'crew' }, '2026-12-03T14', 'day')).toEqual({
      engineerId: null,
      crewId: 'c1',
      startsAt: at('2026-12-03T14:15'),
      endsAt: at('2026-12-03T15:45'),
    });
  });

  it('to the same cell changes nothing', () => {
    expect(
      sameMove(slot, moveToCell(slot, { id: 'e1', kind: 'engineer' }, '2026-12-03', 'week')),
    ).toBe(true);
  });
});

describe('IST times', () => {
  it('reads and writes the time of day in IST', () => {
    expect(istInstant('2026-12-03', '09:30').toISOString()).toBe('2026-12-03T04:00:00.000Z');
    expect(istTime('2026-12-03T18:30:00.000Z')).toBe('00:00');
    expect(lengthMinutes(at('2026-12-03T10:00'), at('2026-12-03T11:30'))).toBe(90);
  });

  it('gives the map the day’s visits whose site is known', () => {
    const base = { lat: 26.9, lng: 75.8 };
    const slots = [
      { id: 'a', startsAt: at('2026-12-03T10:00'), ...base },
      { id: 'b', startsAt: at('2026-12-03T12:00'), lat: null, lng: null },
      { id: 'c', startsAt: at('2026-12-04T10:00'), ...base },
    ];
    expect(dayPoints(slots as never, '2026-12-03').map((s) => s.id)).toEqual(['a']);
  });
});
