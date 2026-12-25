import {
  HomeOrdersByDayDto,
  HomePastDueDto,
  HomeWeekDto,
  newId,
  type ConvertingLeadDto,
  type HomeLaneDto,
  type HomeMarkDto,
} from '@shakti/contracts';
import { nextBestActions } from '@shakti/domain';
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
  inRows,
  mergeLanes,
  minutesToday,
  shortRupees,
  stepsOf,
  weekdayName,
  rowsOfStore,
  visitTone,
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
  late: 0,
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
    // No first call was due yet: nothing is said, not "0 of 0".
    const none = { thisWeek: { inTime: 0, of: 0 }, lastWeek: { inTime: 5, of: 9 } };
    expect(addWeeks([week({ firstCallsInTime: none })]).firstCalls).toBeNull();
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
  // 11:20 in India.
  const person = (name: string, count: number, at: string, first = 0): WaitingPerson => ({
    id: newId(),
    name,
    count,
    first,
    at,
    entityIds: [2],
  });
  const laneOf = (p: { id: string | null; name: string | null }, extra: Partial<HomeLaneDto>) =>
    lane({ person: { id: p.id ?? '', name: p.name ?? '' }, ...extra });
  const lateMark = (at: string) => ({ ...mark(at), tone: 'late' as const });

  it('names six callers, whoever has the most late first and then whose call comes next', () => {
    const late = person('Late', 1, '2026-12-23T04:30:00Z');
    const latest = person('Latest', 4, '2026-12-23T03:00:00Z', 4);
    const coming = Array.from({ length: 7 }, (_, i) => person(`Next ${String(i)}`, 0, ''));
    const { lanes, more } = callerLanes(
      [
        ...coming.map((p, i) =>
          laneOf(p, { marks: [mark(`2026-12-23T${String(16 - i)}:00:00Z`)] }),
        ),
        laneOf(late, { marks: [lateMark('2026-12-23T04:30:00Z')], late: 1 }),
      ],
      [latest, late],
      NOW,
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

  it('makes one mark of a caller’s late calls, two of the next, and counts the others', () => {
    const busy = person('Busy', 7, '2026-12-21T03:00:00Z', 1);
    const next = [mark('2026-12-23T07:00:00Z'), mark('2026-12-23T09:00:00Z')];
    const own = laneOf(busy, {
      marks: [lateMark('2026-12-23T04:30:00Z'), ...next],
      late: 4,
      more: 8,
    });
    const [only] = callerLanes([own], [busy], NOW).lanes;
    // Since the day before: from the morning on.
    expect(only?.late).toMatchObject({ from: 9 * 60, person: { count: 7 }, only: undefined });
    expect(only?.next).toEqual(next);
    // 11 of today: 4 late, 2 named.
    expect(only?.more).toBe(5);
    // What waits could not be read: the late ones of today still show.
    const [known] = callerLanes([own], [], NOW).lanes;
    expect(known?.late).toMatchObject({ from: 10 * 60, person: { count: 4 } });
  });

  it('calls a single late call by its customer', () => {
    const one = person('One', 1, '2026-12-23T04:30:00Z');
    const late = lateMark('2026-12-23T04:30:00Z');
    const [only] = callerLanes([laneOf(one, { marks: [late], late: 1 })], [one], NOW).lanes;
    expect(only?.late?.only).toBe(late);
  });

  it('leaves the second call out where it has no room beside the first, and callers where rows end', () => {
    const near = [mark('2026-12-23T07:00:00Z'), mark('2026-12-23T07:30:00Z')];
    const [only] = callerLanes([laneOf(person('Near', 0, ''), { marks: near })], [], NOW).lanes;
    expect(only?.next).toEqual([near[0]]);
    expect(only?.more).toBe(1);
    // Six whose late call and next call stand one under the other would take twelve rows.
    const tight = Array.from({ length: 6 }, (_, i) => person(String(i), 1, '2026-12-23T05:45:00Z'));
    const { lanes, more } = callerLanes(
      tight.map((p) =>
        laneOf(p, {
          marks: [lateMark('2026-12-23T05:45:00Z'), mark('2026-12-23T06:00:00Z')],
          late: 1,
        }),
      ),
      tight,
      NOW,
    );
    expect([lanes.length, more]).toEqual([4, 2]);
  });

  it('keeps the lanes of a kind of work out, which are not a caller’s', () => {
    expect(
      callerLanes([lane({ lane: 'visits', marks: [mark('2026-12-23T09:00:00Z')] })], [], NOW),
    ).toEqual({ lanes: [], more: 0 });
  });
});

it('writes an amount without its paise only where there are none', () => {
  expect(shortRupees('₹2,40,000.00')).toBe('₹2,40,000');
  expect(shortRupees('₹2,40,000.50')).toBe('₹2,40,000.50');
});

describe('stepsOf', () => {
  const lead = (
    entityId: number,
    customerName: string,
    facts: Partial<ConvertingLeadDto>,
  ): ConvertingLeadDto =>
    ({
      opportunityId: newId(),
      entityId,
      accountId: newId(),
      customerName,
      segment: 'farmer_pumps',
      state: 'open',
      needsQuote: false,
      sizing: 'current',
      stageSince: '2026-12-20T05:00:00.000Z',
      nextCall: null,
      quote: null,
      heldOrder: null,
      ...facts,
    }) as ConvertingLeadDto;
  const call = (dueAt: string) => ({ nextCall: { kind: 'callback', dueAt } }) as never;
  const board = (leads: ConvertingLeadDto[], truncated = false) => ({ leads, truncated });

  it('has the steps of several companies in Converting’s own order, each beside its lead', () => {
    const sizing = lead(2, 'Sizing', { needsQuote: true, sizing: 'missing' } as never);
    const later = lead(2, 'Later call', call('2026-12-23T05:00:00.000Z'));
    const sooner = lead(3, 'Sooner call', call('2026-12-23T04:00:00.000Z'));
    const boards = [board([sizing, later]), board([sooner])];
    const { steps, cut } = stepsOf(boards, NOW);
    // A call that is late in the second company stands before a sizing missing in the first.
    expect(steps.map((s) => s.lead.customerName)).toEqual(['Sooner call', 'Later call', 'Sizing']);
    expect(steps.map(({ opportunityId, rule }) => [opportunityId, rule])).toEqual(
      nextBestActions([sizing, later, sooner], NOW).map((s) => [s.opportunityId, s.rule]),
    );
    expect(cut).toBe(false);
  });

  it('says so where a company has more leads than were read', () => {
    expect(stepsOf([board([]), board([], true)], NOW).cut).toBe(true);
  });
});

describe('inRows', () => {
  const day = { from: 9 * 60, to: 19 * 60 };
  type Mark = Parameters<typeof inRows>[0][number];
  const at = (from: number, state: Mark['state'], to?: number): Mark => ({
    from,
    state,
    ...(to === undefined ? {} : { to }),
  });

  it('keeps every mark that fits, side by side or in up to three rows', () => {
    const marks = [at(540, 'done'), at(700, 'next'), at(705, 'next'), at(710, 'next')];
    expect(inRows(marks, day)).toEqual({ shown: marks, left: 0 });
  });

  it('gives late ones their place first, then what is to come, in the lane’s own order', () => {
    const done = at(600, 'done');
    const next = [at(602, 'next'), at(604, 'next')];
    const late = at(606, 'late');
    expect(inRows([done, ...next, late], day)).toEqual({ shown: [...next, late], left: 1 });
  });

  it('counts what holds for the whole day as one row of three at most', () => {
    const whole = Array.from({ length: 5 }, (): Mark => ({ state: 'next' }));
    const timed = [at(600, 'next'), at(601, 'next'), at(602, 'next')];
    const { shown, left } = inRows([...whole, ...timed], day);
    expect(shown.filter((m) => m.from === undefined)).toHaveLength(3);
    expect(shown.filter((m) => m.from !== undefined)).toHaveLength(2);
    expect(left).toBe(3);
  });
});

describe('rowsOfStore', () => {
  const day = { from: 9 * 60, to: 19 * 60 };
  const lane = (count: number, state: 'done' | 'next' | 'late', cuts = true) => ({
    items: Array.from({ length: count }, (_, i) => ({ from: 600 + i, state })),
    cuts,
  });

  it('leaves a day alone whose lanes have room together', () => {
    expect(
      rowsOfStore([lane(1, 'late'), lane(1, 'done'), lane(9, 'next'), lane(1, 'late', false)], day),
    ).toEqual([1, 1, 3, 1]);
  });

  it('keeps a full day to seven rows, what is done first to give way, one row for each', () => {
    const full = [lane(6, 'next'), lane(8, 'done'), lane(9, 'next'), lane(5, 'next')];
    expect(rowsOfStore(full, day)).toEqual([2, 1, 2, 2]);
    // A lane with no way to say that there is more keeps what it has.
    expect(rowsOfStore([lane(8, 'next', false), lane(3, 'next')], day)).toEqual([8, 1]);
  });
});

describe('visitTone', () => {
  const now = new Date('2026-12-23T05:30:00.000Z');
  const visit = (from: string, to: string | null) => ({
    startsAt: `2026-12-23T${from}:00.000Z`,
    endsAt: to === null ? null : `2026-12-23T${to}:00.000Z`,
  });

  it('says that a visit of this hour is on, and never that it is to come', () => {
    expect(visitTone(visit('06:00', '07:00'), now)).toBe('to_come');
    expect(visitTone(visit('05:00', '07:00'), now)).toBe('on_now');
    expect(visitTone(visit('05:30', null), now)).toBe('on_now');
  });

  it('says of one whose hours are over that nobody has marked it done', () => {
    expect(visitTone(visit('03:00', '05:30'), now)).toBe('not_done');
  });
});
