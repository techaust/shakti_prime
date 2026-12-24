// What other screens need of the visit schedule: its addresses and the time of a visit. Apart from
// `schedule.ts`, so a page that only leads there does not carry the board's own reckoning. Browser
// code: types only.

import type { Route } from 'next';
import { IST_OFFSET_MS, istDay } from './ist';
import type { ScheduleTab } from './schedule';

/** Whose rows the board shows: one engineer's (`e:` and their id) or the crews'; else every engineer's. */
export type ScheduleWho = `e:${string}` | 'crews';

/** What the schedule shows, as its address says it. */
export interface ScheduleAddress {
  entityId: number;
  tab: ScheduleTab;
  day: string;
  who?: ScheduleWho | undefined;
  /** The map of the day is open. */
  map?: boolean | undefined;
}

/** The address of a view of the schedule. */
export function scheduleHref({ entityId, tab, day, who, map }: ScheduleAddress): Route {
  const q = new URLSearchParams({ company: String(entityId), tab });
  if (tab === 'day' || tab === 'week') {
    q.set('day', day);
    if (who !== undefined) q.set('who', who);
    if (map === true) q.set('map', '1');
  }
  return `/projects/schedule?${q.toString()}` as Route;
}

/** A place on the board as an address carries it: who goes, and when it starts, in India's time. */
export interface VisitPlace {
  /** `e:` or `c:` and the id of the engineer or the crew. */
  who: string;
  /** `2026-12-23T14:00`. */
  at: string;
}

/** An address with the values that are named. */
export function addressOf(
  path: string,
  params: Readonly<Record<string, string | undefined>>,
): Route {
  const q = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) if (value !== undefined) q.set(name, value);
  const query = q.size === 0 ? '' : `?${q.toString()}`;
  return `${path}${query}` as Route;
}

/** Book a visit: for a project when one is named, at a place when one was dropped on. */
export function bookVisitHref(entityId: number, projectId?: string, place?: VisitPlace): Route {
  return addressOf('/projects/schedule/new', {
    company: String(entityId),
    project: projectId,
    who: place?.who,
    at: place?.at,
  });
}

/** One visit's own page. */
export function visitHref(entityId: number, slotId: string): Route {
  return `/projects/schedule/${String(entityId)}/${slotId}` as Route;
}

/** The day a visit is on, on the board of its company. */
export function visitDayHref(entityId: number, startsAt: string): Route {
  return scheduleHref({ entityId, tab: 'day', day: istDay(new Date(startsAt)) });
}

/** The time of day in IST of an instant, `HH:MM`. */
export function istTime(at: Date | string): string {
  return new Date(new Date(at).getTime() + IST_OFFSET_MS).toISOString().slice(11, 16);
}
