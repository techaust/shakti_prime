import { describe, expect, it } from 'vitest';
import {
  addDays,
  boardColumns,
  boardDays,
  bookVisitHref,
  dayInWords,
  dayPoints,
  isDay,
  istInstant,
  istTime,
  checkInputOf,
  lastMinuteAway,
  lengthMinutes,
  mapTileUrlFrom,
  moveToCell,
  offeredMapTiles,
  planProblem,
  saveInputOf,
  targetClashes,
  targetPlan,
  visitOf,
  seenAwayIn,
  visitStep,
  type VisitTarget,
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
      seenAway: [],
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

  it('sends with the reason the time away the form showed, each person and kind once', () => {
    const away = {
      kind: 'unavailable' as const,
      personId: 'e1',
      slotId: null,
      projectNo: null,
      unavailabilityId: null,
      unavailabilityKind: 'leave' as const,
      neededMin: null,
      gapMin: null,
    };
    const visit = { ...away, kind: 'double_booking' as const, slotId: 'slot-2' };
    const shown = [away, { ...away, unavailabilityId: 'u1' }, visit];
    const seenAway = [{ personId: 'e1', kind: 'leave' }];
    expect(seenAwayIn(shown)).toEqual(seenAway);
    // Another company's comes without its kind.
    expect(seenAwayIn([{ ...away, unavailabilityKind: null }])).toEqual([
      { personId: 'e1', kind: null },
    ]);
    expect(seenAwayIn([visit])).toEqual([]);
    const plan = visitOf(targetPlan(move, '2026-12-01'));
    expect(saveInputOf(move, plan, 'back for the day', shown)).toMatchObject({
      overrideReason: 'back for the day',
      seenAway,
    });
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
      seenAway: [],
    });
    // A PM Surya Ghar project's visit names its stage and no step.
    expect(
      saveInputOf({ ...propose, milestoneId: null, subsidyStage: 'installation' }, visit, null),
    ).toMatchObject({ milestoneId: null, subsidyStage: 'installation' });
  });
});
