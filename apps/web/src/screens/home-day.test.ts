import {
  HomeOrdersByDayDto,
  HomePastDueDto,
  HomeWeekDto,
  newId,
  type HomeLaneDto,
  type HomeMarkDto,
} from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  addOrders,
  addPastDue,
  addStages,
  addWeeks,
  beside,
  callerLanes,
  dayFrame,
  hoursBeside,
  mergeLanes,
  minutesToday,
  shortRupees,
  weekdayName,
} from './home-day';
import type { WaitingPerson } from './home-waiting';

const NOW = new Date('2026-12-23T05:50:00Z');

describe('the day in India', () => {
  it('places a time of today by India’s clock and leaves another day out', () => {
    expect(minutesToday('2026-12-23T03:30:00Z', NOW)).toBe(9 * 60);
    // 23:45 the day before in UTC is 05:15 today in India.
    expect(minutesToday('2026-12-22T23:45:00Z', NOW)).toBe(5 * 60 + 15);
    expect(minutesToday('2026-12-23T18:30:00Z', NOW)).toBeUndefined();
    expect(weekdayName(new Date('2026-12-22T20:00:00Z'))).toBe('Wednesday');
  });

  it('shows a working day, and more hours where something stands outside it', () => {
    expect(dayFrame([])).toEqual({
      from: 540,
      to: 1140,
      hours: [540, 660, 780, 900, 1020, 1140],
    });
    const early = dayFrame([5 * 60 + 15, 20 * 60]);
    expect(early.from).toBe(300);
    expect(early.to).toBe(1260);
    expect(early.hours.length).toBeLessThan(8);
  });

  it('writes no hour under the sign of the present minute', () => {
    expect(hoursBeside([540, 660, 780], 645)).toEqual([540, 780]);
    expect(hoursBeside([540, 660, 780], 700)).toEqual([540, 660, 780]);
  });
});

const mark = (startsAt: string): HomeMarkDto => ({
  id: newId(),
  opens: newId(),
  startsAt,
  endsAt: null,
  allDay: false,
  tone: 'to_come',
  number: null,
  name: null,
  place: null,
  who: null,
  step: null,
  accountId: null,
});
const lane = (extra: Partial<HomeLaneDto>): HomeLaneDto => ({
  lane: 'callbacks',
  entityId: 2,
  person: null,
  marks: [],
  more: 0,
  ...extra,
});

describe('mergeLanes', () => {
  it('makes one lane a kind over the companies, by the hour, and one a caller for a team', () => {
    const early = mark('2026-12-23T04:30:00Z');
    const late = mark('2026-12-23T09:30:00Z');
    const caller = { id: newId(), name: 'A caller' };
    const merged = mergeLanes([
      lane({ marks: [late], more: 1 }),
      lane({ entityId: 3, marks: [early], more: 2 }),
      lane({ person: caller, marks: [early] }),
      lane({ lane: 'visits' }),
    ]);
    expect(merged.map((l) => [l.lane, l.person?.name, l.marks.length, l.more])).toEqual([
      ['callbacks', undefined, 2, 3],
      ['callbacks', 'A caller', 1, 0],
    ]);
    expect(merged[0]?.marks[0]?.id).toBe(early.id);
  });

  it('keeps twelve over the companies: what is late and to come before what is done', () => {
    const done = Array.from({ length: 8 }, () => ({
      ...mark('2026-12-23T04:30:00Z'),
      tone: 'done' as const,
    }));
    const late = Array.from({ length: 4 }, () => ({
      ...mark('2026-12-23T05:00:00Z'),
      tone: 'late' as const,
    }));
    const [whole] = mergeLanes([
      lane({ marks: done, more: 1 }),
      lane({ entityId: 3, marks: [...late, mark('2026-12-23T09:30:00Z')] }),
    ]);
    expect(whole?.marks.map((m) => m.tone)).toEqual([
      ...Array.from({ length: 7 }, () => 'done'),
      ...Array.from({ length: 4 }, () => 'late'),
      'to_come',
    ]);
    // One of the done ones had no room, beside the one its company already left out.
    expect(whole?.more).toBe(2);
  });
});

describe('the figures over the companies', () => {
  it('adds a week up, a figure nobody may read left out', () => {
    const week = (extra: object) =>
      HomeWeekDto.parse({
        entityId: 2,
        from: '2026-12-21',
        lastFrom: '2026-12-14',
        days: 3,
        ordersConfirmed: { thisWeek: 4, lastWeek: 2 },
        firstCallLimitSet: false,
        firstCallsInTime: null,
        visitsDone: null,
        dispatchesDelivered: null,
        ...extra,
      });
    expect(
      addWeeks([
        week({}),
        week({
          entityId: 3,
          firstCallLimitSet: true,
          firstCallsInTime: { thisWeek: { inTime: 8, of: 9 }, lastWeek: { inTime: 5, of: 9 } },
        }),
      ]),
    ).toEqual({
      ordersConfirmed: { now: 8, before: 4 },
      firstCalls: { inTime: 8, of: 9, beforeInTime: 5 },
      limitSet: true,
      visitsDone: null,
      dispatchesDelivered: null,
    });
    expect(addWeeks([]).ordersConfirmed).toBeNull();
  });

  it('says how two figures stand to one another', () => {
    expect(beside(5, 3)).toEqual({ sense: 'better', went: 'up', by: 2 });
    expect(beside(3, 5)).toEqual({ sense: 'worse', went: 'down', by: 2 });
    expect(beside(3, 3)).toEqual({ sense: 'same', by: 0 });
  });

  it('adds the orders up day by day, to the paisa', () => {
    const month = (entityId: number, day: number, value: string) =>
      HomeOrdersByDayDto.parse({
        entityId,
        month: '2027-03-01',
        lastMonth: '2027-02-01',
        today: 5,
        thisMonthDays: [{ day, orders: 1, value }],
        lastMonthDays: [{ day: 28, orders: 2, value: '100.00' }],
        toDate: {
          thisMonth: { orders: 1, value },
          lastMonth: { orders: 0, value: '0.00' },
        },
      });
    const sum = addOrders([month(2, 2, '0.10'), month(3, 4, '0.20')]);
    expect(sum?.nowByDay).toEqual(['0.00', '0.10', '0.10', '0.30', '0.30']);
    expect(sum?.beforeByDay).toHaveLength(28);
    expect(sum?.beforeByDay.at(-1)).toBe('200.00');
    expect(sum).toMatchObject({
      today: 5,
      value: { now: '0.30', before: '0.00' },
      orders: { now: 2, before: 0 },
    });
    expect(addOrders([])).toBeUndefined();
  });

  it('adds what is past due by age, and its parts make the whole', () => {
    const due = (entityId: number) =>
      HomePastDueDto.parse({
        kind: 'customers_past_due',
        entityId,
        count: 2,
        at: '2026-12-01T00:00:00.000Z',
        time: 'since',
        rows: [],
        next: null,
        asOf: '2026-12-23',
        amount: '100.50',
        bucketDays: [30, 60, 90],
        buckets: { first: '50.25', second: '50.25', third: '0.00', beyond: '0.00' },
      });
    const sum = addPastDue([due(2), due(3)]);
    expect(sum).toMatchObject({ amount: '201.00', customers: 4 });
    expect(sum?.buckets.map((b) => [b.from, b.to, b.amount])).toEqual([
      [1, 30, '100.50'],
      [31, 60, '100.50'],
      [61, 90, '0.00'],
      [90, undefined, '0.00'],
    ]);
  });
});

it('adds the open leads up by stage over pipelines and companies, in the pipelines’ order', () => {
  const pipeline = (entityId: number, stages: [string, number, number][]) => ({
    entityId,
    pipelineId: newId(),
    pipelineName: 'Pumps',
    stages: stages.map(([stageName, position, leads]) => ({
      stageId: newId(),
      stageName,
      position,
      leads,
    })),
  });
  expect(
    addStages([
      pipeline(2, [
        ['New', 1, 3],
        ['Quoted', 4, 1],
      ]),
      pipeline(3, [
        ['New', 1, 2],
        ['Survey', 2, 5],
      ]),
    ]),
  ).toEqual([
    { name: 'New', leads: 5 },
    { name: 'Survey', leads: 5 },
    { name: 'Quoted', leads: 1 },
  ]);
});

describe('callerLanes', () => {
  const person = (name: string, count: number, first = 0, before = 0): WaitingPerson => ({
    id: newId(),
    name,
    count,
    first,
    before,
    entityIds: [2],
  });
  const laneOf = (p: { id: string | null; name: string | null }, marks: HomeMarkDto[], more = 0) =>
    lane({ person: { id: p.id ?? '', name: p.name ?? '' }, marks, more });
  const lateMark = (at: string) => ({ ...mark(at), tone: 'late' as const });

  it('names six callers, whoever has the most late first and then whose call comes next', () => {
    const late = person('Late', 1);
    const latest = person('Latest', 4, 4);
    const coming = Array.from({ length: 7 }, (_, i) => person(`Next ${String(i)}`, 0));
    const { lanes, more } = callerLanes(
      [
        ...coming.map((p, i) => laneOf(p, [mark(`2026-12-23T${String(15 - i)}:00:00Z`)])),
        laneOf(late, [lateMark('2026-12-23T04:30:00Z')]),
      ],
      [late, latest],
    );
    expect(lanes.map((l) => l.person.name)).toEqual([
      'Latest',
      'Late',
      'Next 6',
      'Next 5',
      'Next 4',
      'Next 3',
    ]);
    expect(more).toBe(3);
  });

  it('gives a caller three marks, what has no hour of today as one of them', () => {
    const busy = person('Busy', 5, 1, 2);
    const { lanes } = callerLanes(
      [
        laneOf(
          busy,
          [
            lateMark('2026-12-23T04:30:00Z'),
            lateMark('2026-12-23T05:00:00Z'),
            mark('2026-12-23T09:00:00Z'),
          ],
          4,
        ),
      ],
      [busy],
    );
    const [only] = lanes;
    expect(only?.untimed).toMatchObject({ count: 3, first: 1 });
    expect(only?.lane.marks.map((m) => m.tone)).toEqual(['late', 'late']);
    expect(only?.lane.more).toBe(5);
    // With nothing but calls of today the lane has room for all three.
    const [whole] = callerLanes(
      [laneOf(busy, [mark('2026-12-23T09:00:00Z'), mark('2026-12-23T10:00:00Z')])],
      [],
    ).lanes;
    expect(whole?.lane.marks).toHaveLength(2);
    expect(whole?.untimed).toBeUndefined();
  });

  it('keeps the lanes of a kind of work out, which are not a caller’s', () => {
    expect(
      callerLanes([lane({ lane: 'visits', marks: [mark('2026-12-23T09:00:00Z')] })], []),
    ).toEqual({ lanes: [], more: 0 });
  });
});

it('writes an amount without its paise only where there are none', () => {
  expect(shortRupees('₹2,40,000.00')).toBe('₹2,40,000');
  expect(shortRupees('₹2,40,000.50')).toBe('₹2,40,000.50');
});
