import type {
  ConvertingBoardDto,
  ConvertingLeadDto,
  HomeLaneDto,
  HomeMarkDto,
  HomeOrdersByDayDto,
  HomePastDueDto,
  HomePeopleDto,
  HomeWaitingRowDto,
  HomeWeekDto,
  NextActionDto,
  PipelineStagesDto,
} from '@shakti/contracts';
import { moneyFromPaise, nextBestActions, toPaise } from '@shakti/domain';
import { HOME_LANE_MARKS_MAX, HOME_TEAM_NEXT_MAX } from './contract-values';
import type { WaitingPerson } from './home-waiting';
import { IST_OFFSET_MS, istDay } from './ist';

// The figures of Home's day put together over the companies a person views (docs/runs/phase7/
// vs-home.md). Each company answered for itself, under the person's own rights there; here they are
// only added up. Pure, so the page and its tests share it.

const DAY_MINUTES = 24 * 60;

/** Minutes from midnight in India, for a time of the day `now` falls on; undefined for another. */
export function minutesToday(iso: string, now: Date): number | undefined {
  const at = new Date(iso);
  if (istDay(at) !== istDay(now)) return undefined;
  const local = new Date(at.getTime() + IST_OFFSET_MS);
  return local.getUTCHours() * 60 + local.getUTCMinutes();
}

/** The weekday in India: "Wednesday". */
export function weekdayName(at: Date): string {
  return new Intl.DateTimeFormat('en-IN', { weekday: 'long', timeZone: 'Asia/Kolkata' }).format(at);
}

/** The hours a day line shows: a working day, longer where something stands outside it. */
export function dayFrame(minutes: readonly number[]): {
  from: number;
  to: number;
  hours: number[];
} {
  const from = Math.max(0, Math.min(9 * 60, ...minutes.map((m) => Math.floor(m / 60) * 60)));
  const to = Math.min(
    DAY_MINUTES,
    Math.max(19 * 60, ...minutes.map((m) => (Math.floor(m / 60) + 1) * 60)),
  );
  const step = to - from > 12 * 60 ? 180 : 120;
  const hours: number[] = [];
  for (let at = from; at <= to; at += step) hours.push(at);
  return { from, to, hours };
}

/** The hours written along the line, without one the sign of the present minute would cover. */
export function hoursBeside(hours: readonly number[], now: number): number[] {
  return hours.filter((at) => Math.abs(at - now) >= 30);
}

/** A lane over every company that answered it: one a kind, or one a person for a team's. */
export function mergeLanes(lanes: readonly HomeLaneDto[]): HomeLaneDto[] {
  const merged = new Map<string, HomeLaneDto>();
  for (const lane of lanes) {
    const key = lane.person === null ? lane.lane : `${lane.lane}:${lane.person.id}`;
    const held = merged.get(key);
    merged.set(
      key,
      held === undefined
        ? lane
        : {
            ...held,
            marks: [...held.marks, ...lane.marks],
            more: held.more + lane.more,
            late: held.late + lane.late,
          },
    );
  }
  return [...merged.values()].filter((lane) => lane.marks.length > 0).map(shortened);
}

/** What is done goes first when there is no room, then what comes last. */
const KEEP: readonly HomeMarkDto['tone'][] = ['late', 'to_come', 'proposed', 'done'];

function shortened(lane: HomeLaneDto): HomeLaneDto {
  const marks = [...lane.marks]
    .sort((a, b) => KEEP.indexOf(a.tone) - KEEP.indexOf(b.tone) || byStart(a, b))
    .slice(0, HOME_LANE_MARKS_MAX);
  return {
    ...lane,
    marks: marks.sort(byStart),
    more: lane.more + lane.marks.length - marks.length,
  };
}

const byStart = (a: HomeMarkDto, b: HomeMarkDto) => Date.parse(a.startsAt) - Date.parse(b.startsAt);

/**
 * What to say of a visit that is neither done nor late: still to come, on at this hour, or over
 * with nobody having said that it was done.
 */
export function visitTone(
  visit: { startsAt: string; endsAt: string | null },
  now: Date,
): 'to_come' | 'on_now' | 'not_done' {
  if (Date.parse(visit.startsAt) > now.getTime()) return 'to_come';
  return visit.endsAt === null || Date.parse(visit.endsAt) > now.getTime() ? 'on_now' : 'not_done';
}

/** How many rows of marks a lane of the day takes, so that what waits stays in sight. */
const LANE_ROWS = 3;
/** How many the lanes of a store take together: they are four or five, each often with more. */
const STORE_ROWS = 7;
/** The kit's day line draws no mark narrower than this part of the line (`LEAST_WIDTH`). */
const LEAST_PART = 0.14;
/** Marks that hold for the whole day stand side by side in a row of their own. */
const ALL_DAY_SHOWN = 3;

/** A mark as the day line places it: in minutes of the day, or for the whole of it. */
interface PlacedMark {
  from?: number;
  to?: number;
  state: 'done' | 'next' | 'late';
}

/** How many rows the day line needs for these, each in the first where it covers no other. */
function rowsFor(marks: readonly PlacedMark[], day: { from: number; to: number }): number {
  const place = (at: number) => Math.min(Math.max((at - day.from) / (day.to - day.from), 0), 1);
  const ends: number[] = [];
  for (const { from, to } of marks
    .flatMap((m) => (m.from === undefined ? [] : [{ from: m.from, to: m.to ?? m.from }]))
    .sort((a, b) => a.from - b.from)) {
    const width = Math.max(place(to) - place(from), LEAST_PART);
    const left = Math.min(place(from), 1 - width);
    const free = ends.findIndex((end) => end <= left);
    ends[free === -1 ? ends.length : free] = left + width;
  }
  return ends.length + (marks.some((m) => m.from === undefined) ? 1 : 0);
}

/**
 * How many rows each lane of a store's day may take, so that what needs somebody begins on the
 * first screen of a computer too. A lane that can say "and n more" (`cuts`) gives up a row, the
 * tallest first, and of two as tall the one with nothing but what is done; each keeps one.
 */
export function rowsOfStore(
  lanes: readonly { items: readonly PlacedMark[]; cuts: boolean }[],
  day: { from: number; to: number },
): number[] {
  const rows = lanes.map(({ items, cuts }) => {
    const needed = rowsFor(items, day);
    return cuts ? Math.min(needed, LANE_ROWS) : needed;
  });
  const done = (i: number) => lanes[i]?.items.every((m) => m.state === 'done') === true;
  while (rows.reduce((sum, n) => sum + n, 0) > STORE_ROWS) {
    const [tallest] = rows
      .map((n, i) => ({ n, i }))
      .filter(({ n, i }) => n > 1 && lanes[i]?.cuts === true)
      .sort((a, b) => b.n - a.n || Number(done(b.i)) - Number(done(a.i)) || b.i - a.i);
    if (tallest === undefined) break;
    rows[tallest.i] = tallest.n - 1;
  }
  return rows;
}

/**
 * A lane's marks as far as its rows hold them, in their own order: what is late has its place
 * first, then what is to come, then what is done. `left` counts those there is no room for.
 */
export function inRows<M extends PlacedMark>(
  marks: readonly M[],
  day: { from: number; to: number },
  rows: number = LANE_ROWS,
): { shown: M[]; left: number } {
  const kept = new Set<M>();
  for (const state of ['late', 'next', 'done'] as const) {
    for (const mark of marks.filter((m) => m.state === state)) {
      const tried = [...kept, mark];
      const allDay = tried.filter((m) => m.from === undefined).length;
      if (allDay <= ALL_DAY_SHOWN && rowsFor(tried, day) <= rows) kept.add(mark);
    }
  }
  return { shown: marks.filter((m) => kept.has(m)), left: marks.length - kept.size };
}

/** How many callers a team's day names; every other caller's calls stand in the queues. */
const TEAM_LANES = 6;
/** How many rows of marks they take together, so that what needs the lead stays in sight. */
export const TEAM_ROWS = 8;
/** The day line draws no mark narrower than about this many minutes of a working day. */
export const MARK_MINUTES = 85;

/** A caller on a team lead's day line. */
export interface CallerLane {
  person: { id: string; name: string };
  /** All their late calls as one mark, from when the first began to wait, in minutes of today. */
  late: { from: number; person: WaitingPerson; only: HomeMarkDto | undefined } | undefined;
  /** Whom they call next. */
  next: HomeMarkDto[];
  /** The other calls still to come today. */
  more: number;
}

/**
 * A team's day in the room above what waits: the callers with the most late calls first, then
 * whose call comes next, each on one row of marks where they fit. `more` counts the callers with
 * calls today who have no room.
 */
export function callerLanes(
  merged: readonly HomeLaneDto[],
  people: readonly WaitingPerson[],
  now: Date,
): { lanes: CallerLane[]; more: number } {
  const minute = minutesToday(now.toISOString(), now) ?? 0;
  const callers: CallerLane[] = [];
  /** The rows of marks each takes on the line. */
  const rowsOf = new Map<CallerLane, number>();
  const add = (lane: HomeLaneDto | undefined, late: WaitingPerson | undefined) => {
    const id = lane?.person?.id ?? late?.id;
    if (id === undefined || id === null) return;
    const first = lane?.marks.find((m) => m.tone === 'late');
    // What began to wait before today stands from the morning on.
    const from =
      late === undefined ? minute : (minutesToday(late.at, now) ?? Math.min(9 * 60, minute));
    const coming = (lane?.marks ?? []).filter((m) => m.tone === 'to_come');
    const next: HomeMarkDto[] = [];
    let end = late === undefined ? 0 : Math.max(minute, from + MARK_MINUTES);
    let rows = 1;
    for (const mark of coming.slice(0, HOME_TEAM_NEXT_MAX)) {
      const start = minutesToday(mark.startsAt, now) ?? minute;
      // The very next call always shows; the one after it where it fits beside the others.
      if (start < end && next.length > 0) break;
      if (start < end) rows = 2;
      next.push(mark);
      end = start + MARK_MINUTES;
    }
    const caller: CallerLane = {
      person: { id, name: lane?.person?.name ?? late?.name ?? '' },
      late:
        late === undefined
          ? undefined
          : { from, person: late, only: late.count === 1 && late.first === 0 ? first : undefined },
      next,
      more: lane === undefined ? 0 : lane.marks.length + lane.more - lane.late - next.length,
    };
    callers.push(caller);
    rowsOf.set(caller, rows);
  };
  for (const lane of merged) {
    if (lane.person === null) continue;
    const { id, name } = lane.person;
    const known = people.find((p) => p.id === id);
    // Where what waits could not be read, the late calls of today are known all the same.
    const [first] = lane.marks;
    const today =
      lane.late === 0 || first === undefined
        ? undefined
        : { id, name, count: lane.late, first: 0, at: first.startsAt, entityIds: [lane.entityId] };
    add(lane, known ?? today);
  }
  const placed = new Set(callers.map((c) => c.person.id));
  for (const p of people) if (p.id !== null && !placed.has(p.id)) add(undefined, p);

  const nextOf = (c: CallerLane) => Date.parse(c.next[0]?.startsAt ?? '') || Infinity;
  callers.sort(
    (a, b) =>
      (b.late?.person.count ?? 0) - (a.late?.person.count ?? 0) ||
      (a.late === undefined ? nextOf(a) - nextOf(b) : 0) ||
      a.person.name.localeCompare(b.person.name, 'en-IN'),
  );
  let rows = 0;
  const shown = callers
    .slice(0, TEAM_LANES)
    .filter((c) => (rows += rowsOf.get(c) ?? 1) <= TEAM_ROWS);
  return {
    lanes: shown,
    more: callers.length - shown.length,
  };
}

/** The next of several companies' next records; null when none has one. */
export function firstOf<T extends Pick<HomeWaitingRowDto, 'at'>>(rows: readonly T[]): T | null {
  return [...rows].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0] ?? null;
}

/** A step of Converting with the lead it is about. */
export type HomeStep = NextActionDto & { lead: ConvertingLeadDto };

/**
 * What Converting asks for next over the companies' boards, with the lead of each step: the leads
 * of them all under the rules and in the order Converting itself has (`nextBestActions()`), so a
 * call that is late stands first whichever company it is of.
 */
export function stepsOf(
  boards: readonly Pick<ConvertingBoardDto, 'leads' | 'truncated'>[],
  now: Date,
): {
  steps: HomeStep[];
  cut: boolean;
} {
  const all = boards.flatMap((b) => b.leads);
  const leads = new Map(all.map((l) => [l.opportunityId, l]));
  return {
    steps: nextBestActions(all, now).flatMap((step) => {
      const lead = leads.get(step.opportunityId);
      return lead === undefined ? [] : [{ ...step, lead }];
    }),
    // Converting reads so many leads and no more, so there may be more steps than it answered.
    cut: boards.some((b) => b.truncated),
  };
}

/** A figure beside the one before it: how far apart and whether that is good. */
export interface Beside {
  sense: 'better' | 'worse' | 'same';
  went?: 'up' | 'down';
  by: number;
}

/** More is better for every figure Home compares. */
export function beside(now: number, before: number): Beside {
  if (now === before) return { sense: 'same', by: 0 };
  return now > before
    ? { sense: 'better', went: 'up', by: now - before }
    : { sense: 'worse', went: 'down', by: before - now };
}

export interface WeekFigures {
  ordersConfirmed: { now: number; before: number } | null;
  firstCalls: { inTime: number; of: number; beforeInTime: number } | null;
  /** Whether a first-call limit is set in one company at least; null when nobody was asked. */
  limitSet: boolean | null;
  visitsDone: { now: number; before: number } | null;
  dispatchesDelivered: { now: number; before: number } | null;
}

/** This week beside last over the companies; a figure no company answered stays out. */
export function addWeeks(weeks: readonly HomeWeekDto[]): WeekFigures {
  const count = (key: 'ordersConfirmed' | 'visitsDone' | 'dispatchesDelivered') => {
    const own = weeks.flatMap((w) => w[key] ?? []);
    return own.length === 0
      ? null
      : {
          now: own.reduce((n, w) => n + w.thisWeek, 0),
          before: own.reduce((n, w) => n + w.lastWeek, 0),
        };
  };
  const calls = weeks.flatMap((w) => w.firstCallsInTime ?? []);
  const due = calls.reduce((n, w) => n + w.thisWeek.of, 0);
  const limits = weeks.flatMap((w) => w.firstCallLimitSet ?? []);
  return {
    ordersConfirmed: count('ordersConfirmed'),
    // A share of nothing says nothing: no first call was due this week yet.
    firstCalls:
      due === 0
        ? null
        : {
            inTime: calls.reduce((n, w) => n + w.thisWeek.inTime, 0),
            of: due,
            beforeInTime: calls.reduce((n, w) => n + w.lastWeek.inTime, 0),
          },
    limitSet: limits.length === 0 ? null : limits.some(Boolean),
    visitsDone: count('visitsDone'),
    dispatchesDelivered: count('dispatchesDelivered'),
  };
}

const PEOPLE = [
  'total',
  'atWork',
  'goneHome',
  'onLeave',
  'dayOff',
  'startsLater',
  'noShift',
] as const;

export type PeopleFigures = Record<(typeof PEOPLE)[number] | 'notIn', number>;

export function addPeople(people: readonly HomePeopleDto[]): PeopleFigures {
  const sum = Object.fromEntries(
    PEOPLE.map((key) => [key, people.reduce((n, p) => n + p[key], 0)]),
  ) as Record<(typeof PEOPLE)[number], number>;
  return { ...sum, notIn: people.reduce((n, p) => n + p.notIn.count, 0) };
}

export const addMoney = (amounts: readonly string[]) =>
  moneyFromPaise(amounts.reduce((sum, a) => sum + toPaise(a), 0n));

export interface OrdersMonth {
  /** The day of the month the figures go up to. */
  today: number;
  value: { now: string; before: string };
  orders: { now: number; before: number };
  /** Rupees added up day by day: this month to today, and the whole of last month. */
  nowByDay: string[];
  beforeByDay: string[];
}

/** Orders confirmed this month beside last over the companies; undefined when none answered. */
export function addOrders(months: readonly HomeOrdersByDayDto[]): OrdersMonth | undefined {
  const [first] = months;
  if (first === undefined) return undefined;
  const byDay = (key: 'thisMonthDays' | 'lastMonthDays', days: number) => {
    let sum = 0n;
    return Array.from({ length: days }, (_, i) => {
      for (const day of months.flatMap((m) => m[key])) {
        if (day.day === i + 1) sum += toPaise(day.value);
      }
      return moneyFromPaise(sum);
    });
  };
  const [y = 0, m = 1] = first.lastMonth.split('-').map(Number);
  const lastMonthLength = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const sum = (when: 'thisMonth' | 'lastMonth') => ({
    value: addMoney(months.map((o) => o.toDate[when].value)),
    orders: months.reduce((n, o) => n + o.toDate[when].orders, 0),
  });
  const now = sum('thisMonth');
  const before = sum('lastMonth');
  return {
    today: first.today,
    value: { now: now.value, before: before.value },
    orders: { now: now.orders, before: before.orders },
    nowByDay: byDay('thisMonthDays', first.today),
    beforeByDay: byDay('lastMonthDays', lastMonthLength),
  };
}

export interface PastDueFigures {
  amount: string;
  customers: number;
  buckets: {
    id: 'first' | 'second' | 'third' | 'beyond';
    from: number;
    to?: number;
    amount: string;
  }[];
}

/**
 * Money past its date over the companies, by age at the ageing view's own limits. A customer of
 * two companies owes in each, and the list shows them under each, so they count once a company.
 */
export function addPastDue(dues: readonly HomePastDueDto[]): PastDueFigures | undefined {
  const [first] = dues;
  if (first === undefined) return undefined;
  const [b1, b2, b3] = first.bucketDays;
  const of = (id: 'first' | 'second' | 'third' | 'beyond') =>
    addMoney(dues.map((d) => d.buckets[id]));
  return {
    amount: addMoney(dues.map((d) => d.amount)),
    customers: dues.reduce((n, d) => n + d.count, 0),
    buckets: [
      { id: 'first', from: 1, to: b1, amount: of('first') },
      { id: 'second', from: b1 + 1, to: b2, amount: of('second') },
      { id: 'third', from: b2 + 1, to: b3, amount: of('third') },
      { id: 'beyond', from: b3, amount: of('beyond') },
    ],
  };
}

/** An amount in words short enough for a line of text: no paise where there are none. */
export function shortRupees(formatted: string): string {
  return formatted.replace(/\.00$/, '');
}

/**
 * Open leads by stage over the pipelines and companies: a stage of the same name counts once, in
 * the order the pipelines have them.
 */
export function addStages(
  pipelines: readonly PipelineStagesDto[],
): { name: string; leads: number }[] {
  const stages = new Map<string, { name: string; leads: number; position: number }>();
  for (const s of pipelines.flatMap((p) => p.stages)) {
    const held = stages.get(s.stageName);
    stages.set(s.stageName, {
      name: s.stageName,
      leads: (held?.leads ?? 0) + s.leads,
      position: Math.min(held?.position ?? s.position, s.position),
    });
  }
  return [...stages.values()]
    .sort((a, b) => a.position - b.position)
    .map(({ name, leads }) => ({ name, leads }));
}
