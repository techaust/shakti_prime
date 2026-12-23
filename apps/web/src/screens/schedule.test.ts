import { describe, expect, it } from 'vitest';
import {
  addDays,
  boardColumns,
  boardDays,
  bookVisitHref,
  dayColumn,
  dayInWords,
  dayPoints,
  hoursShown,
  isDay,
  istInstant,
  istTime,
  checkInputOf,
  lastMinuteAway,
  lengthMinutes,
  mapTileUrlFrom,
  minutesInDay,
  moveToCell,
  moveToMinute,
  offeredMapTiles,
  planProblem,
  saveInputOf,
  targetClashes,
  targetPlan,
  visitOf,
  visitStep,
  type VisitTarget,
  sameMove,
  scheduleHref,
  scheduleTab,
  slotColumn,
  slotInRow,
  weekDaysShown,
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

  it('says a day in words, with its date', () => {
    expect(dayInWords('2098-06-02')).toBe('Monday, 2 June 2098');
    expect(dayInWords('2027-01-01')).toBe('Friday, 1 January 2027');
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
    expect(bookVisitHref(2, 'the-project')).toBe(
      '/projects/schedule?company=2&tab=queue&project=the-project',
    );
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

  it('in its engineer’s row or its crew’s row, and read only in a crew member’s row', () => {
    const slot = { engineerId: 'e1', crewId: null };
    expect(slotInRow(slot, { id: 'e1', kind: 'engineer' })).toBe('own');
    expect(slotInRow(slot, { id: 'e1', kind: 'crew' })).toBeUndefined();
    const crewVisit = { engineerId: null, crewId: 'c1' };
    expect(slotInRow(crewVisit, { id: 'c1', kind: 'crew' })).toBe('own');
    const members = new Map([['c1', ['e2']]]);
    expect(slotInRow(crewVisit, { id: 'e2', kind: 'engineer' }, members)).toBe('member');
    expect(slotInRow(crewVisit, { id: 'e3', kind: 'engineer' }, members)).toBeUndefined();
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

describe('the end of a time away, as people read it', () => {
  it('ends at 23:59 on the last day when the stored end is midnight in India', () => {
    // Leave from 7 to 8 April ends at the midnight after the 8th, which is 18:30 UTC on the 8th.
    expect(lastMinuteAway('2036-04-08T18:30:00.000Z')).toBe(at('2036-04-08T23:59'));
    expect(lastMinuteAway('2036-03-31T18:30:00.000Z')).toBe(at('2036-03-31T23:59'));
  });

  it('leaves every other end as it is, midnight in UTC included', () => {
    for (const end of [at('2036-04-08T23:59'), at('2036-04-08T00:01'), '2036-04-08T00:00:00.000Z'])
      expect(lastMinuteAway(end)).toBe(end);
  });
});

describe('the map is offered only when flagged and set', () => {
  it('reads an https tile address with {z}, {x} and {y}, and nothing else', () => {
    expect(mapTileUrlFrom({})).toBeUndefined();
    expect(
      mapTileUrlFrom({ SCHEDULE_MAP_TILE_URL: 'http://t.local/{z}/{x}/{y}.png' }),
    ).toBeUndefined();
    expect(mapTileUrlFrom({ SCHEDULE_MAP_TILE_URL: 'https://t.local/tiles.png' })).toBeUndefined();
    expect(mapTileUrlFrom({ SCHEDULE_MAP_TILE_URL: ' https://t.local/{z}/{x}/{y}.png ' })).toBe(
      'https://t.local/{z}/{x}/{y}.png',
    );
  });

  it('hands the board no tiles while the flag is off, or with no address', () => {
    const url = 'https://t.local/{z}/{x}/{y}.png';
    expect(offeredMapTiles(false, url)).toBeUndefined();
    expect(offeredMapTiles(true, undefined)).toBeUndefined();
    expect(offeredMapTiles(true, url)).toBe(url);
  });
});

describe('the keyboard’s move: the visit form’s plan, check and save', () => {
  const slot = {
    id: 'slot-1',
    projectId: 'project-1',
    engineerId: 'e1',
    crewId: null,
    startsAt: at('2026-12-03T10:00'),
    endsAt: at('2026-12-03T11:00'),
  };
  const move: VisitTarget = { mode: 'move', entityId: 2, slot, label: 'PRJ/0001' };

  it('opens on the visit’s own place, changes the time, and checks and moves that visit', () => {
    const plan = targetPlan(move, '2026-12-01');
    expect(plan).toEqual({ who: 'e:e1', day: '2026-12-03', start: '10:00', length: 60 });
    expect(targetClashes(move)).toBeUndefined();
    const later = visitOf({ ...plan, start: '14:30', who: 'c:c1' });
    expect(later).toEqual({
      engineerId: null,
      crewId: 'c1',
      startsAt: at('2026-12-03T14:30'),
      endsAt: at('2026-12-03T15:30'),
    });
    expect(checkInputOf(move, later)).toEqual({
      entityId: 2,
      slotId: 'slot-1',
      projectId: 'project-1',
      ...later,
    });
    expect(saveInputOf(move, later, null)).toEqual({
      entityId: 2,
      slotId: 'slot-1',
      ...later,
      overrideReason: null,
    });
  });

  it('keeps a drop’s place and its named clashes, and asks a reason before saving over them', () => {
    const clash = {
      kind: 'double_booking' as const,
      personId: 'e2',
      slotId: 'slot-2',
      projectNo: 'PRJ/0002',
      unavailabilityId: null,
      unavailabilityKind: null,
      neededMin: null,
      gapMin: null,
    };
    const dropped: VisitTarget = {
      ...move,
      dropped: {
        engineerId: 'e2',
        crewId: null,
        startsAt: at('2026-12-04T10:00'),
        endsAt: at('2026-12-04T11:00'),
        conflicts: [clash],
      },
    };
    expect(targetPlan(dropped, '2026-12-01')).toEqual({
      who: 'e:e2',
      day: '2026-12-04',
      start: '10:00',
      length: 60,
    });
    expect(targetClashes(dropped)).toEqual([clash]);
    expect(visitStep(targetClashes(dropped), '')).toBe('askReason');
    expect(visitStep(targetClashes(dropped), 'customer asked')).toBe('saveWithReason');
    expect(visitStep([], '')).toBe('check');
    expect(visitStep(undefined, 'any')).toBe('check');
  });

  it('proposes a new visit for the step, and says what a plan lacks', () => {
    const propose: VisitTarget = {
      mode: 'propose',
      entityId: 2,
      projectId: 'project-9',
      milestoneId: 'step-9',
      subsidyStage: null,
      label: 'PRJ/0009',
    };
    const plan = targetPlan(propose, '2026-12-01');
    expect(planProblem(plan)).toBe('who');
    expect(planProblem({ ...plan, who: 'e:e1', day: '' })).toBe('day');
    expect(planProblem({ ...plan, who: 'e:e1', start: '9' })).toBe('start');
    const visit = visitOf({ ...plan, who: 'e:e1' });
    expect(checkInputOf(propose, visit)).toMatchObject({ slotId: null, projectId: 'project-9' });
    expect(saveInputOf(propose, visit, 'reason')).toEqual({
      entityId: 2,
      projectId: 'project-9',
      milestoneId: 'step-9',
      subsidyStage: null,
      ...visit,
      overrideReason: 'reason',
    });
    // A PM Surya Ghar project's visit names its stage and no step.
    expect(
      saveInputOf({ ...propose, milestoneId: null, subsidyStage: 'installation' }, visit, null),
    ).toMatchObject({ milestoneId: null, subsidyStage: 'installation' });
  });
});

// docs/runs/phase7/vs-visits.md, points 4 to 7: the day by the hour. 30 November 2026 is a Monday.
describe('the day by the hour', () => {
  const DAY = '2026-12-06';
  const ASHA = { id: 'asha', kind: 'engineer' } as const;
  const RAVI = { id: 'ravi', kind: 'engineer' } as const;
  let n = 0;
  const visit = (from: string, to: string, who: { engineerId?: string; crewId?: string } = {}) => ({
    id: `v${String((n += 1)).padStart(3, '0')}`,
    engineerId: who.crewId === undefined ? (who.engineerId ?? ASHA.id) : null,
    crewId: who.crewId ?? null,
    startsAt: at(from.includes('T') ? from : `${DAY}T${from}`),
    endsAt: at(to.includes('T') ? to : `${DAY}T${to}`),
  });

  it('a drop goes to the nearest quarter of an hour and keeps the length', () => {
    const slot = visit('09:30', '11:00');
    const start = (minute: number) => istTime(moveToMinute(slot, RAVI, DAY, minute).startsAt);
    expect(start(607)).toBe('10:00');
    expect(start(608)).toBe('10:15');
    expect(start(613)).toBe('10:15');
    expect(moveToMinute(slot, RAVI, '2026-12-07', 840)).toEqual({
      engineerId: 'ravi',
      crewId: null,
      startsAt: at('2026-12-07T14:00'),
      endsAt: at('2026-12-07T15:30'),
    });
    expect(moveToMinute(slot, { id: 'crew', kind: 'crew' }, DAY, 570)).toMatchObject({
      engineerId: null,
      crewId: 'crew',
    });
  });

  it('a drop past either end of the day stays in that day in India', () => {
    const slot = visit('09:30', '10:30');
    expect(moveToMinute(slot, ASHA, DAY, -40).startsAt).toBe(at(`${DAY}T00:00`));
    expect(moveToMinute(slot, ASHA, DAY, 1439)).toMatchObject({
      startsAt: at(`${DAY}T23:45`),
      endsAt: at('2026-12-07T00:45'),
    });
    // The day before in UTC, the day itself in India.
    expect(moveToMinute(slot, ASHA, DAY, 0).startsAt).toBe('2026-12-05T18:30:00.000Z');
  });

  it('shows 08:00 to 18:00, and whole hours further for a visit outside them', () => {
    expect(hoursShown([], DAY)).toEqual({ first: 8, last: 18 });
    expect(hoursShown([visit('09:30', '18:00')], DAY)).toEqual({ first: 8, last: 18 });
    expect(hoursShown([visit('07:45', '09:00'), visit('17:30', '18:15')], DAY)).toEqual({
      first: 7,
      last: 19,
    });
    expect(hoursShown([visit('23:30', '2026-12-07T01:00')], DAY)).toEqual({ first: 8, last: 24 });
    // The same visit on the day it ends in; another day's visit widens nothing.
    const over = visit('2026-12-05T23:30', '01:00');
    expect(hoursShown([over], DAY)).toEqual({ first: 0, last: 18 });
    expect(hoursShown([visit('2026-12-05T06:00', '2026-12-05T07:00')], DAY)).toEqual({
      first: 8,
      last: 18,
    });
  });

  it('takes the part of a visit that lies in the day, from midnight to midnight in India', () => {
    expect(minutesInDay(visit('23:30', '2026-12-07T01:00'), DAY)).toEqual({ from: 1410, to: 1440 });
    expect(minutesInDay(visit('2026-12-05T23:30', '01:00'), DAY)).toEqual({ from: 0, to: 60 });
    // Ending at midnight, it is not of the next day.
    expect(minutesInDay(visit('2026-12-05T23:00', '00:00'), DAY)).toBeUndefined();
    expect(minutesInDay(visit('2026-12-07T00:00', '2026-12-07T01:00'), DAY)).toBeUndefined();
  });

  const lanes = (visits: ReturnType<typeof visit>[]) =>
    dayColumn(visits, ASHA, DAY).map((p) => [istTime(p.visit.startsAt), p.lane, p.lanes]);

  it('two visits at once stand side by side, and one after the other take the whole width', () => {
    expect(lanes([visit('10:30', '11:30'), visit('10:00', '11:00')])).toEqual([
      ['10:00', 0, 2],
      ['10:30', 1, 2],
    ]);
    expect(lanes([visit('10:00', '11:00'), visit('11:00', '12:00')])).toEqual([
      ['10:00', 0, 1],
      ['11:00', 0, 1],
    ]);
  });

  it('visits that run into one another share the width, a free lane used again', () => {
    expect(
      lanes([
        visit('09:00', '12:00'),
        visit('09:30', '10:00'),
        visit('10:00', '11:00'),
        visit('10:30', '11:30'),
        visit('13:00', '14:00'),
      ]),
    ).toEqual([
      ['09:00', 0, 3],
      ['09:30', 1, 3],
      ['10:00', 1, 3],
      ['10:30', 2, 3],
      ['13:00', 0, 1],
    ]);
    // Never two in one lane at once, whatever their order.
    const many = Array.from({ length: 40 }, (_, i) =>
      visit(`${String(8 + ((i * 7) % 10)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`, '18:30'),
    );
    const placed = dayColumn(many, ASHA, DAY);
    expect(placed).toHaveLength(40);
    for (const a of placed) {
      expect(a.lane).toBeLessThan(a.lanes);
      for (const b of placed) {
        if (a === b || a.lane !== b.lane) continue;
        expect(a.to <= b.from || b.to <= a.from).toBe(true);
      }
    }
  });

  it('a crew’s visit stands in the column of each of its people, moved only in the crew’s own', () => {
    const crewMembers = new Map([['pumps', [ASHA.id, RAVI.id]]]);
    const ofCrew = visit('10:00', '12:00', { crewId: 'pumps' });
    const visits = [ofCrew, visit('11:00', '12:00')];
    const column = (row: { id: string; kind: 'engineer' | 'crew' }) =>
      dayColumn(visits, row, DAY, crewMembers).map((p) => [p.visit.id, p.how, p.lane, p.lanes]);
    expect(column(ASHA)).toEqual([
      [ofCrew.id, 'member', 0, 2],
      [visits[1]?.id, 'own', 1, 2],
    ]);
    expect(column(RAVI)).toEqual([[ofCrew.id, 'member', 0, 1]]);
    expect(column({ id: 'pumps', kind: 'crew' })).toEqual([[ofCrew.id, 'own', 0, 1]]);
    expect(column({ id: 'meena', kind: 'engineer' })).toEqual([]);
  });

  it('the week is Monday to Saturday, and Sunday only with a visit on it in India', () => {
    const week = [
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
    ];
    expect(weekDaysShown(DAY, [])).toEqual(week);
    expect(weekDaysShown(DAY, [visit('2026-12-05T22:00', '2026-12-05T23:59')])).toEqual(week);
    expect(weekDaysShown('2026-12-02', [visit('00:15', '01:00')])).toEqual([...week, DAY]);
  });
});
