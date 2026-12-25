// What other screens need of the visit schedule: the addresses of its board and queue, and the time
// of a visit. Apart from `schedule.ts`, so a page that only leads there does not carry the board's
// own reckoning. Browser code: types only from the contracts.

import type { ScheduleView } from '@shakti/contracts';
import type { Route } from 'next';
import { IST_OFFSET_MS, istDay } from './ist';
import type { ScheduleTab } from './schedule';

/** What the board shows, as the address carries it. */
export interface BoardState {
  entityId: number;
  tab: ScheduleTab;
  day: string;
  range: 'day' | 'week';
  view: ScheduleView;
}

/** The address of the board in a state. */
export function scheduleHref(state: BoardState): Route {
  const q = new URLSearchParams({
    company: String(state.entityId),
    tab: state.tab,
    day: state.day,
    range: state.range,
    view: state.view,
  });
  return `/projects/schedule?${q.toString()}` as Route;
}

/** The queue of a project's company with Book a visit open for the project, from its page. */
export function bookVisitHref(entityId: number, projectId: string): Route {
  const q = new URLSearchParams({ company: String(entityId), tab: 'queue', project: projectId });
  return `/projects/schedule?${q.toString()}` as Route;
}

/** The day a visit is on, on the board of its company. */
export function visitDayHref(entityId: number, startsAt: string): Route {
  return scheduleHref({
    entityId,
    tab: 'board',
    day: istDay(new Date(startsAt)),
    range: 'day',
    view: 'engineer',
  });
}

/** The time of day in IST of an instant, `HH:MM`. */
export function istTime(at: Date | string): string {
  return new Date(new Date(at).getTime() + IST_OFFSET_MS).toISOString().slice(11, 16);
}
