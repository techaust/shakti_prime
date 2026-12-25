import { describe, expect, it } from 'vitest';
import {
  addDays,
  boardDays,
  bookVisitHref,
  crewHref,
  dayColumn,
  dayPoints,
  endWords,
  hoursShown,
  isDay,
  istInstant,
  istTime,
  lastMinuteAway,
  lengthMinutes,
  mapTileUrlFrom,
  minutesInDay,
  moveToDay,
  moveToMinute,
  moveVisitHref,
  newClashes,
  offeredMapTiles,
  placeOf,
  placeOfMove,
  planAt,
  planProblem,
  recordAwayHref,
  sameMove,
  scheduleAddress,
  scheduleHref,
  seenClashesIn,
  slotInRow,
  visitActs,
  visitHref,
  visitOf,
  weekDaysShown,
  weekdayOf,
  weekStart,
} from './schedule';

// J5's board (docs/03-roadmap-appendix/phase4.md §7.2): days, hours and moves, in IST.
const at = (ist: string) => new Date(`${ist}:00+05:30`).toISOString();

const ASHA_ID = '01990000-0000-7000-8000-00000000c501';
const CREW_ID = '01990000-0000-7000-8000-00000000c502';
const VISIT_ID = '01990000-0000-7000-8000-00000000c503';
const PROJECT_ID = '01990000-0000-7000-8000-00000000c504';

describe('the board days', () => {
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

  it('names the day of the week of a calendar day, whatever the time zone', () => {
    expect(weekdayOf('2098-06-02')).toBe('Monday');
    expect(weekdayOf('2027-01-01')).toBe('Friday');
  });

  it('tells a real day from anything else', () => {
    expect(isDay('2026-02-28')).toBe(true);
    expect(isDay('2026-02-30')).toBe(false);
    expect(isDay('28-02-2026')).toBe(false);
    expect(isDay(undefined)).toBe(false);
  });
});

describe('the addresses of the schedule', () => {
  const TODAY = '2026-12-23';

  it('opens the day of today for an address that asks for nothing it knows', () => {
    const plain = { tab: 'day', day: TODAY, who: undefined, map: false };
    expect(scheduleAddress({}, TODAY)).toEqual(plain);
    expect(
      scheduleAddress({ tab: 'month', day: '2026-13-40', who: 'e:nobody', map: 'yes' }, TODAY),
    ).toEqual(plain);
  });

  it('reads back what it writes, for each view', () => {
    for (const tab of ['day', 'week'] as const) {
      for (const who of [undefined, 'crews', `e:${ASHA_ID}`] as const) {
        const asked = { tab, day: '2026-12-03', who, map: true };
        const href = scheduleHref({ entityId: 2, ...asked });
        const query = Object.fromEntries(new URL(href, 'https://bos.local').searchParams);
        expect(query.company).toBe('2');
        expect(scheduleAddress(query, TODAY)).toEqual(asked);
      }
    }
    // The two lists have no day, person or map to keep.
    for (const tab of ['away', 'crews'] as const) {
      expect(scheduleHref({ entityId: 2, tab, day: '2026-12-03', who: 'crews', map: true })).toBe(
        `/projects/schedule?company=2&tab=${tab}`,
      );
    }
  });

  it('still opens what the addresses the page had before ask for', () => {
    const old = (query: Record<string, string>) => {
      const { tab, day, who } = scheduleAddress(query, TODAY);
      return [tab, day, who];
    };
    const day = '2026-12-03';
    expect(old({ tab: 'board', day, range: 'day', view: 'engineer' })).toEqual([
      'day',
      day,
      undefined,
    ]);
    expect(old({ tab: 'board', day, range: 'week', view: 'crew' })).toEqual(['week', day, 'crews']);
    expect(old({ tab: 'board', day })).toEqual(['week', day, undefined]);
    expect(old({ day })).toEqual(['day', day, undefined]);
    expect(old({ tab: 'away' })).toEqual(['away', TODAY, undefined]);
    expect(old({ tab: 'crews' })).toEqual(['crews', TODAY, undefined]);
  });

  it('gives each form its own address, with the place it was dropped on', () => {
    const place = { who: `c:${CREW_ID}`, at: '2026-12-03T14:15' };
    expect(bookVisitHref(2)).toBe('/projects/schedule/new?company=2');
    expect(bookVisitHref(2, PROJECT_ID)).toBe(
      `/projects/schedule/new?company=2&project=${PROJECT_ID}`,
    );
    expect(visitHref(2, VISIT_ID)).toBe(`/projects/schedule/2/${VISIT_ID}`);
    expect(moveVisitHref(2, VISIT_ID)).toBe(`/projects/schedule/2/${VISIT_ID}/move`);
    expect(recordAwayHref(2)).toBe('/projects/schedule/away/new?company=2');
    expect(crewHref(2)).toBe('/projects/schedule/crews/new?company=2');
    expect(crewHref(2, CREW_ID)).toBe(`/projects/schedule/crews/${CREW_ID}?company=2`);
    for (const href of [bookVisitHref(2, PROJECT_ID, place), moveVisitHref(2, VISIT_ID, place)]) {
      const query = Object.fromEntries(new URL(href, 'https://bos.local').searchParams);
      expect(placeOf(query)).toEqual(place);
    }
  });

  it('takes a place only whole and real', () => {
    const who = `e:${ASHA_ID}`;
    for (const query of [
      {},
      { who },
      { at: '2026-12-03T14:15' },
      { who: ASHA_ID, at: '2026-12-03T14:15' },
      { who, at: '2026-02-30T14:15' },
      { who, at: '2026-12-03T24:00' },
      { who, at: '2026-12-03' },
      { who: [who, who], at: '2026-12-03T14:15' },
    ]) {
      expect(placeOf(query)).toBeUndefined();
    }
  });
});

describe('where a visit sits', () => {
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

  it('on a day of the week keeps the time of day and the length, in the new row', () => {
    expect(moveToDay(slot, { id: 'e2', kind: 'engineer' }, '2026-12-05')).toEqual({
      engineerId: 'e2',
      crewId: null,
      startsAt: at('2026-12-05T10:15'),
      endsAt: at('2026-12-05T11:45'),
    });
    expect(moveToDay(slot, { id: 'c1', kind: 'crew' }, '2026-12-03')).toMatchObject({
      engineerId: null,
      crewId: 'c1',
    });
  });

  it('where it stands already changes nothing', () => {
    expect(sameMove(slot, moveToDay(slot, { id: 'e1', kind: 'engineer' }, '2026-12-03'))).toBe(
      true,
    );
    expect(sameMove(slot, moveToDay(slot, { id: 'e2', kind: 'engineer' }, '2026-12-03'))).toBe(
      false,
    );
  });
});

describe('what may still be done with a visit', () => {
  const now = new Date(at('2026-12-03T12:00'));
  const acts = (
    state: 'proposed' | 'confirmed' | 'done' | 'cancelled',
    startsAt: string,
    project: 'active' | 'on_hold' | 'completed' | 'cancelled' = 'active',
  ) => {
    const can = visitActs({ state, startsAt: at(startsAt) }, project, now);
    return Object.entries(can).flatMap(([act, may]) => (may ? [act] : []));
  };

  it('a kept time is confirmed only before it starts, a confirmed one is done only after', () => {
    expect(acts('proposed', '2026-12-03T14:00')).toEqual(['confirm', 'move', 'cancel']);
    expect(acts('proposed', '2026-12-03T09:00')).toEqual(['move', 'cancel']);
    expect(acts('confirmed', '2026-12-03T14:00')).toEqual(['move', 'cancel']);
    expect(acts('confirmed', '2026-12-03T12:00')).toEqual(['move', 'done', 'cancel']);
  });

  it('nothing is left for one that is over, and only its end for a project that does not go on', () => {
    expect(acts('done', '2026-12-03T09:00')).toEqual([]);
    expect(acts('cancelled', '2026-12-03T14:00')).toEqual([]);
    for (const project of ['on_hold', 'completed', 'cancelled'] as const) {
      expect(acts('proposed', '2026-12-03T14:00', project)).toEqual(['cancel']);
      expect(acts('confirmed', '2026-12-03T09:00', project)).toEqual(['done', 'cancel']);
    }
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

describe('the plan of the visit forms', () => {
  it('starts from a visit’s own place or a dropped one, and says when it is, in instants', () => {
    const slot = {
      engineerId: 'e1',
      crewId: null,
      startsAt: at('2026-12-03T10:00'),
      endsAt: at('2026-12-03T11:30'),
    };
    const plan = planAt(placeOfMove(slot), lengthMinutes(slot.startsAt, slot.endsAt));
    expect(plan).toEqual({ who: 'e:e1', day: '2026-12-03', start: '10:00', length: 90 });
    expect(visitOf(plan)).toEqual(slot);
    expect(visitOf({ ...plan, start: '14:30', who: 'c:c1', length: 60 })).toEqual({
      engineerId: null,
      crewId: 'c1',
      startsAt: at('2026-12-03T14:30'),
      endsAt: at('2026-12-03T15:30'),
    });
    expect(planAt({ who: 'e:e1', at: '2026-12-03T00:15' })).toEqual({
      who: 'e:e1',
      day: '2026-12-03',
      start: '00:15',
      length: 60,
    });
  });

  it('sends with the reason every clash that was shown, each once', () => {
    const away = {
      kind: 'unavailable' as const,
      personId: 'e1',
      slotId: null,
      projectNo: null,
      customerName: null,
      unavailabilityId: null,
      unavailabilityKind: 'leave' as const,
      neededMin: null,
      gapMin: null,
    };
    const visit = {
      ...away,
      kind: 'double_booking' as const,
      slotId: 'slot-2',
      projectNo: 'PRJ/0002',
      customerName: 'Gita Bai',
      unavailabilityKind: null,
    };
    const facts = { personId: 'e1', neededMin: null, gapMin: null };
    expect(seenClashesIn([away, { ...away, unavailabilityId: 'u1' }, visit])).toEqual([
      { ...facts, kind: 'unavailable', slotId: null, unavailabilityKind: 'leave' },
      { ...facts, kind: 'double_booking', slotId: 'slot-2', unavailabilityKind: null },
    ]);
    expect(newClashes([away, visit], [away])).toEqual([visit]);
    // Nothing is new where nothing was shown before.
    expect(newClashes([away, visit], [])).toEqual([]);
  });

  it('says the day of an end that is not the day of the start', () => {
    expect(endWords({ startsAt: at('2026-12-03T10:00'), endsAt: at('2026-12-03T11:00') })).toBe(
      '11:00',
    );
    expect(endWords({ startsAt: at('2026-12-03T23:00'), endsAt: at('2026-12-04T02:00') })).toBe(
      '04-12 02:00',
    );
  });

  it('says what it still lacks, one thing at a time', () => {
    const plan = { who: 'e:e1', day: '2026-12-03', start: '09:30', length: 60 };
    expect(planProblem(plan)).toBeUndefined();
    expect(planProblem({ ...plan, who: '', day: '' })).toBe('who');
    expect(planProblem({ ...plan, day: '' })).toBe('day');
    expect(planProblem({ ...plan, start: '9' })).toBe('start');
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
