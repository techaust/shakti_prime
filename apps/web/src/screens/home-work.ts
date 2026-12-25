import type {
  HomeMarkDto,
  HomePersonDto,
  HomeScheduledVisitDto,
  LowStockNeed,
} from '@shakti/contracts';
import { addMoney, MARK_MINUTES, minutesToday, TEAM_ROWS } from './home-day';
import type { HomeReach } from './home-waiting';

// The figures and lines of the homes of the work put together over the companies a person views
// (docs/runs/phase7/vs-home-work.md). Pure, so the page and its tests share them.

type Hours = Pick<HomeMarkDto, 'startsAt' | 'endsAt'>;

/** Whether a visit has begun: the page then says until when, and before it from when. */
export const isOn = (visit: Pick<Hours, 'startsAt'>, now: Date): boolean =>
  Date.parse(visit.startsAt) <= now.getTime();

/** Whether a visit's hours are over; one without an end has none to be over. */
export const isOver = (visit: Hours, now: Date): boolean =>
  visit.endsAt !== null && Date.parse(visit.endsAt) <= now.getTime();

/** The visit of today that comes next. */
export const comingVisit = (marks: readonly HomeMarkDto[], now: Date): HomeMarkDto | undefined =>
  marks.filter((m) => m.tone !== 'done' && !m.allDay && !isOn(m, now)).sort(byStart)[0];

/**
 * The visit an engineer's page opens on: the one of this hour, else the last one that began, while
 * nobody has marked it done, since a job often runs over; else the next still to come today. The one
 * that runs over is theirs until another begins or the day ends.
 */
export function currentVisit(marks: readonly HomeMarkDto[], now: Date): HomeMarkDto | undefined {
  const begun = marks.filter((m) => !m.allDay && isOn(m, now)).sort(byStart);
  const last = begun.at(-1);
  return (
    begun.find((m) => m.tone !== 'done' && !isOver(m, now)) ??
    (last === undefined || last.tone === 'done' ? comingVisit(marks, now) : last)
  );
}

/** A company's day of the schedule, as far as these functions read it. */
export interface DayOfVisits {
  entityId: number;
  lanes: readonly {
    person: HomePersonDto;
    visits: readonly HomeScheduledVisitDto[];
    away: readonly { startsAt: string; endsAt: string }[];
  }[];
}
export type VisitOf = HomeScheduledVisitDto & { entityId: number };

/** How many people a day of visits names, and how many marks each: the rest is on the schedule. */
export const PEOPLE_SHOWN = 6;
export const MARKS_SHOWN = 3;

export interface EngineerLane {
  person: HomePersonDto;
  /** The company of the first of their visits, whose schedule holds the rest. */
  entityId: number;
  visits: VisitOf[];
  away: { startsAt: string; endsAt: string }[];
  /** Visits the lane has no room for. */
  more: number;
}

const byStart = (a: { startsAt: string }, b: { startsAt: string }) =>
  Date.parse(a.startsAt) - Date.parse(b.startsAt);

/** Every person of the companies' days once, with all their visits of the day. */
function people(days: readonly DayOfVisits[]): EngineerLane[] {
  const found = new Map<string, EngineerLane>();
  for (const { entityId, lanes } of days) {
    for (const { person, visits, away } of lanes) {
      const held = found.get(person.id) ?? { person, entityId, visits: [], away: [], more: 0 };
      found.set(person.id, {
        ...held,
        entityId: held.visits.length === 0 ? entityId : held.entityId,
        visits: [...held.visits, ...visits.map((v) => ({ ...v, entityId }))],
        away: [...held.away, ...away],
      });
    }
  }
  return [...found.values()];
}

/** How many rows a person's marks take on the line: one where none stands over another. */
function rowsOf({ visits, away }: EngineerLane): number {
  const ends: number[] = [];
  for (const { startsAt, endsAt } of [...visits, ...away].sort(byStart)) {
    const from = Date.parse(startsAt);
    const free = ends.findIndex((end) => end <= from);
    ends[free === -1 ? ends.length : free] = Math.max(
      Date.parse(endsAt),
      from + MARK_MINUTES * 60_000,
    );
  }
  return ends.length;
}

/**
 * A lane for each person on a visit or away, in the room above what needs somebody: first whoever
 * has a clash, then whoever is on a visit, by the hour of the next one, then who is away. A lane
 * keeps its clashes and what is still to come, and leaves out what is done first. Together they
 * take no more rows than a team's day does, so that what needs somebody stays in sight.
 */
export function engineerLanes(
  days: readonly DayOfVisits[],
  now: Date,
): { lanes: EngineerLane[]; more: number } {
  const at = now.getTime();
  const weight = (v: VisitOf) =>
    v.clashes ? 0 : v.state !== 'done' && Date.parse(v.endsAt) > at ? 1 : 2;
  const all = people(days).map((lane): EngineerLane => {
    const kept = [...lane.visits]
      .sort((a, b) => weight(a) - weight(b) || byStart(a, b))
      .slice(0, MARKS_SHOWN)
      .sort(byStart);
    return { ...lane, visits: kept, more: lane.visits.length - kept.length };
  });
  const rank = (l: EngineerLane) =>
    l.visits.some((v) => v.clashes) ? 0 : l.visits.length > 0 ? 1 : 2;
  const next = (l: EngineerLane) =>
    Math.min(Infinity, ...l.visits.filter((v) => weight(v) < 2).map((v) => Date.parse(v.startsAt)));
  all.sort((a, b) => {
    const order = rank(a) - rank(b);
    if (order !== 0) return order;
    const [x, y] = [next(a), next(b)];
    return x === y ? a.person.name.localeCompare(b.person.name, 'en-IN') : x - y;
  });
  let rows = 0;
  const shown = all.slice(0, PEOPLE_SHOWN).filter((l) => (rows += rowsOf(l)) <= TEAM_ROWS);
  return { lanes: shown, more: all.length - shown.length };
}

/** One clash to look at: who it is about, and their visits that clash, or the one they miss. */
export interface Clash {
  id: string;
  names: string[];
  visits: VisitOf[];
  entityId: number;
}

/** A person's visits that clash, those that touch one another together, the first hour first. */
function runsOf(visits: readonly VisitOf[]): VisitOf[][] {
  const runs: VisitOf[][] = [];
  for (const visit of [...visits].sort(byStart)) {
    const touching = runs.filter((run) =>
      run.some((v) => v.clashesWith.includes(visit.id) || visit.clashesWith.includes(v.id)),
    );
    for (const run of touching) runs.splice(runs.indexOf(run), 1);
    runs.push([...touching.flat(), visit].sort(byStart));
  }
  return runs;
}

/**
 * The clashes of the day that are not over, each set of visits that touch once: a crew's two visits
 * are one clash of its people, not one for each of them, and one person's two pairs are two.
 */
export function clashesOf(days: readonly DayOfVisits[], now: Date): Clash[] {
  const found = new Map<string, Clash>();
  for (const { person, visits } of people(days)) {
    const own = visits.filter((v) => v.clashes && Date.parse(v.endsAt) > now.getTime());
    for (const run of runsOf(own)) {
      const [first] = run;
      if (first === undefined) continue;
      const id = run.map((v) => v.id).join('+');
      const held = found.get(id);
      found.set(id, {
        id,
        names: [...(held?.names ?? []), person.name],
        visits: run,
        entityId: first.entityId,
      });
    }
  }
  return [...found.values()].sort((a, b) =>
    byStart(a.visits[0] ?? { startsAt: '' }, b.visits[0] ?? { startsAt: '' }),
  );
}

/** The visits of one day over the companies, the first hour first, with everybody on each. */
export function visitsOf(days: readonly DayOfVisits[]): (VisitOf & { who: string[] })[] {
  const found = new Map<string, VisitOf & { who: string[] }>();
  for (const { person, visits } of people(days)) {
    for (const v of visits) {
      const held = found.get(v.id);
      found.set(v.id, { ...v, who: [...(held?.who ?? []), person.name] });
    }
  }
  return [...found.values()].sort(byStart);
}

/** A person's day at work so far, in minutes of today. */
export function atWorkToday(
  day: { firstInAt: string | null; lastOutAt: string | null } | undefined,
  now: Date,
): { from: number; to: number; out: boolean } | undefined {
  const from = day?.firstInAt == null ? undefined : minutesToday(day.firstInAt, now);
  if (from === undefined) return undefined;
  const left = day?.lastOutAt == null ? undefined : minutesToday(day.lastOutAt, now);
  const out = left !== undefined && left >= from;
  return {
    from,
    to: out ? left : Math.max(from, minutesToday(now.toISOString(), now) ?? from),
    out,
  };
}

/** Two sums of the same thing over the companies: how many, and what they come to. */
export function addSummed(parts: readonly { count: number; total: string }[]): {
  count: number;
  total: string;
} {
  return {
    count: parts.reduce((n, p) => n + p.count, 0),
    total: addMoney(parts.map((p) => p.total)),
  };
}

/**
 * The stages of several companies' lanes added up, in the order the first company has them; before
 * them all the projects whose steps nobody has started, which have no stage (`key` null).
 */
export function addLanes(
  companies: readonly {
    lanes: readonly { key: string | null; title: string | null; count: number }[];
  }[],
): { key: string | null; title: string | null; count: number }[] {
  const stages = new Map<
    string | null,
    { key: string | null; title: string | null; count: number }
  >();
  for (const { key, title, count } of companies.flatMap((c) => c.lanes)) {
    const held = stages.get(key);
    stages.set(key, { key, title: held?.title ?? title, count: (held?.count ?? 0) + count });
  }
  return [...stages.values()]
    .filter((s) => s.count > 0)
    .sort((a, b) => Number(b.key === null) - Number(a.key === null));
}

/**
 * The steps of several companies' month, one line for those that stand alike: the first of them
 * that can be done gives the line its button, and once it is done the next one does.
 */
export function alike<
  S extends { title: string; detail: string; company: string; action?: unknown },
>(steps: readonly S[]): { first: S; companies: string[] }[] {
  const lines = new Map<string, S[]>();
  for (const step of steps) {
    const key = `${step.title}/${step.detail}`;
    lines.set(key, [...(lines.get(key) ?? []), step]);
  }
  return [...lines.values()].flatMap((same) => {
    const first = same.find((s) => s.action !== undefined) ?? same[0];
    if (first === undefined) return [];
    const others = same.filter((s) => s !== first);
    return [{ first, companies: [first, ...others].map((s) => s.company) }];
  });
}

/** The needs of Stock's list of what runs low, the most pressing first (`LOW_STOCK_NEEDS`). */
const NEED_PLACE: Record<LowStockNeed, number> = {
  order_waiting: 0,
  nothing_ordered: 1,
  order_late: 2,
  order_drafted: 3,
  due_in: 4,
};

/** The order of that list, for the items of several companies: by need, and then by name. */
export const byNeed = (
  a: { need: LowStockNeed; itemName: string },
  b: { need: LowStockNeed; itemName: string },
): number =>
  NEED_PLACE[a.need] - NEED_PLACE[b.need] || a.itemName.localeCompare(b.itemName, 'en-IN');

/** How many days the month of `today` (`YYYY-MM-DD`) still has after it. */
export function daysToMonthEnd(today: string): number {
  const [year = 0, month = 1, day = 1] = today.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate() - day;
}

/**
 * The company the address of an area's list names for a part of Home: the part's one company, or
 * none where it is of every company viewed, which is what the list then holds. Undefined where the
 * list does not open for the person, or where no address of it shows just the part's companies.
 */
export function listCompany(
  parts: readonly { entityId: number }[],
  reach: Pick<HomeReach, 'opens' | 'viewed'>,
  screen: string,
): { company: string | undefined } | undefined {
  const [first, ...others] = parts;
  if (first === undefined || !parts.every((p) => reach.opens(p.entityId, screen))) return undefined;
  if (others.length === 0) return { company: String(first.entityId) };
  const whole = reach.viewed.every((id) => parts.some((p) => p.entityId === id));
  return whole ? { company: undefined } : undefined;
}
