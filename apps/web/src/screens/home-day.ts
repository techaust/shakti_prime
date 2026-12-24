import type {
  HomeLaneDto,
  HomeMarkDto,
  HomeOrdersByDayDto,
  HomePastDueDto,
  HomePeopleDto,
  HomeWaitingRowDto,
  HomeWeekDto,
  PipelineStagesDto,
  TeamQueueDto,
} from '@shakti/contracts';
import { moneyFromPaise, toPaise } from '@shakti/domain';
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
          },
    );
  }
  return [...merged.values()].filter((lane) => lane.marks.length > 0).map(shortened);
}

/** How many marks a lane shows before it says how many more there are, as one company's own does. */
const LANE_MARKS = 12;
/** What is done goes first when there is no room, then what comes last. */
const KEEP: readonly HomeMarkDto['tone'][] = ['late', 'to_come', 'done'];

function shortened(lane: HomeLaneDto): HomeLaneDto {
  const marks = [...lane.marks]
    .sort((a, b) => KEEP.indexOf(a.tone) - KEEP.indexOf(b.tone) || byStart(a, b))
    .slice(0, LANE_MARKS);
  return {
    ...lane,
    marks: marks.sort(byStart),
    more: lane.more + lane.marks.length - marks.length,
  };
}

const byStart = (a: HomeMarkDto, b: HomeMarkDto) => Date.parse(a.startsAt) - Date.parse(b.startsAt);

/** The next of several companies' next records; null when none has one. */
export function firstOf<T extends Pick<HomeWaitingRowDto, 'at'>>(rows: readonly T[]): T | null {
  return [...rows].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0] ?? null;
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
  const limits = weeks.flatMap((w) => w.firstCallLimitSet ?? []);
  return {
    ordersConfirmed: count('ordersConfirmed'),
    firstCalls:
      calls.length === 0
        ? null
        : {
            inTime: calls.reduce((n, w) => n + w.thisWeek.inTime, 0),
            of: calls.reduce((n, w) => n + w.thisWeek.of, 0),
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

/** The callers with late calls, the most late first calls first, then the most due. */
export function callersWithCallsDue(queues: readonly TeamQueueDto[]): TeamQueueDto[] {
  return queues
    .filter((q) => q.late + q.due > 0)
    .sort(
      (a, b) =>
        b.late - a.late || b.due - a.due || a.callerName.localeCompare(b.callerName, 'en-IN'),
    );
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
