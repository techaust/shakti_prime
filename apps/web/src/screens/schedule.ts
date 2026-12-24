// J5's scheduling board (docs/03-roadmap-appendix/phase4.md §7.2): the board's days and hours,
// where a visit sits, and where a drop or a keyboard move takes it. Pure functions, so the board,
// its dialogs and their tests share them. Browser code: types only from the contracts.

import type {
  BoardSlotDto,
  ScheduleConflictDto,
  ScheduleSlotState,
  ScheduleView,
  SubsidyVisitStage,
} from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import type { Route } from 'next';
import { IST_OFFSET_MS, istDay } from './ist';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** The board's first and last hour columns in the day view, IST (the working day with an hour each side). */
export const DAY_VIEW_HOURS = { first: 8, last: 19 } as const;

/** How each state of a visit reads as a badge. */
export const SLOT_STATE_TONE: Record<ScheduleSlotState, StatusTone> = {
  proposed: 'warning',
  confirmed: 'accent',
  done: 'success',
  cancelled: 'neutral',
};

/** The board's tabs, in order: the key that names each in `schedule.tabs`. */
export const SCHEDULE_TABS = ['board', 'queue', 'away', 'crews'] as const;
export type ScheduleTab = (typeof SCHEDULE_TABS)[number];

export function scheduleTab(value: string | undefined): ScheduleTab {
  return (SCHEDULE_TABS as readonly string[]).includes(value ?? '')
    ? (value as ScheduleTab)
    : SCHEDULE_TABS[0];
}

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

/** Whether a value is a real calendar day `YYYY-MM-DD`. */
export function isDay(value: string | undefined): value is string {
  if (value === undefined || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const at = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(at) && new Date(at).toISOString().slice(0, 10) === value;
}

const DAY_IN_WORDS = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** A day in words with its date, "Monday, 2 June 2098", put together here so every browser reads alike. */
export function dayInWords(day: string): string {
  const parts = DAY_IN_WORDS.formatToParts(new Date(`${day}T00:00:00Z`));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';
  return `${part('weekday')}, ${part('day')} ${part('month')} ${part('year')}`;
}

/** The day `count` days after `day`. */
export function addDays(day: string, count: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY_MS).toISOString().slice(0, 10);
}

/** The Monday of the week a day is in: the week view starts there. */
export function weekStart(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, -((weekday + 6) % 7));
}

/** The days a board shows: one, or the seven of its week. */
export function boardDays(day: string, range: 'day' | 'week'): string[] {
  if (range === 'day') return [day];
  const first = weekStart(day);
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}

/** An instant from a day and a time typed in IST (`HH:MM`). */
export function istInstant(day: string, time: string): Date {
  return new Date(Date.parse(`${day}T${time}:00Z`) - IST_OFFSET_MS);
}

/** The time of day in IST of an instant, `HH:MM`. */
export function istTime(at: Date | string): string {
  return new Date(new Date(at).getTime() + IST_OFFSET_MS).toISOString().slice(11, 16);
}

/**
 * The last minute of a time away, for people to read: one that ends at midnight in India, as an
 * approved leave does, ended at 23:59 the day before.
 */
export function lastMinuteAway(endsAt: string): string {
  return istTime(endsAt) === '00:00' ? new Date(Date.parse(endsAt) - 60_000).toISOString() : endsAt;
}

/** The hour in IST an instant falls in. */
export function istHour(at: Date | string): number {
  return new Date(new Date(at).getTime() + IST_OFFSET_MS).getUTCHours();
}

/** The board's columns: its days for a week, its hours for a day. */
export function boardColumns(day: string, range: 'day' | 'week'): string[] {
  if (range === 'week') return boardDays(day, 'week');
  return Array.from(
    { length: DAY_VIEW_HOURS.last - DAY_VIEW_HOURS.first + 1 },
    (_, i) => `${day}T${pad(DAY_VIEW_HOURS.first + i)}`,
  );
}

/**
 * The column a visit sits in: its start's day in the week view, its start's hour in the day view
 * (before the first hour in the first, after the last in the last). A visit that started the day
 * before sits in the day view's first column.
 */
export function slotColumn(startsAt: string, day: string, range: 'day' | 'week'): string {
  if (range === 'week') return istDay(new Date(startsAt));
  if (istDay(new Date(startsAt)) < day) return `${day}T${pad(DAY_VIEW_HOURS.first)}`;
  const hour = Math.min(Math.max(istHour(startsAt), DAY_VIEW_HOURS.first), DAY_VIEW_HOURS.last);
  return `${day}T${pad(hour)}`;
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * How a visit belongs to a row of the board: `own` in its engineer's row or its crew's row, where
 * it is dragged; `member` in the row of an engineer who is in its crew (the engineer view), shown
 * there read only so a member's day never looks free; otherwise not at all.
 */
export function slotInRow(
  slot: Pick<BoardSlotDto, 'engineerId' | 'crewId'>,
  row: { id: string; kind: ScheduleView },
  crewMembers: ReadonlyMap<string, readonly string[]> = new Map(),
): 'own' | 'member' | undefined {
  if (row.kind === 'crew') return slot.crewId === row.id ? 'own' : undefined;
  if (slot.engineerId === row.id) return 'own';
  if (slot.crewId !== null && (crewMembers.get(slot.crewId) ?? []).includes(row.id)) {
    return 'member';
  }
  return undefined;
}

/** A visit's new place: who does it, when it starts and ends. */
export interface SlotMove {
  engineerId: string | null;
  crewId: string | null;
  startsAt: string;
  endsAt: string;
}

/**
 * Where dropping a visit on a cell takes it: the cell's engineer or crew, and in the week view
 * the cell's day at the same time of day, in the day view the cell's hour at the same minute;
 * the visit keeps its length.
 */
export function moveToCell(
  slot: Pick<BoardSlotDto, 'startsAt' | 'endsAt'>,
  row: { id: string; kind: ScheduleView },
  column: string,
  range: 'day' | 'week',
): SlotMove {
  const length = Date.parse(slot.endsAt) - Date.parse(slot.startsAt);
  const time = istTime(slot.startsAt);
  const start =
    range === 'week'
      ? istInstant(column, time)
      : istInstant(column.slice(0, 10), `${column.slice(11, 13)}:${time.slice(3, 5)}`);
  return {
    engineerId: row.kind === 'engineer' ? row.id : null,
    crewId: row.kind === 'crew' ? row.id : null,
    startsAt: start.toISOString(),
    endsAt: new Date(start.getTime() + length).toISOString(),
  };
}

/*
 * The day drawn by the hour (docs/runs/phase7/vs-visits.md, points 4 to 7): a column per engineer or
 * crew, minutes downward. A moment is said here in minutes from midnight in India of the day shown.
 */

const DAY_MIN = 1440;
/** The steps a visit is dragged in, in minutes. */
export const DROP_STEP_MIN = 15;
/** The hours a day always shows, `last` the hour it ends at. */
export const DAY_SHOWN = { first: 8, last: 18 } as const;

type Times = Pick<BoardSlotDto, 'startsAt' | 'endsAt'>;

/** The part of a time that lies in the day, in minutes from its midnight; undefined when none does. */
export function minutesInDay(time: Times, day: string): { from: number; to: number } | undefined {
  const midnight = istInstant(day, '00:00').getTime();
  const minute = (at: string) =>
    Math.min(Math.max((Date.parse(at) - midnight) / MINUTE_MS, 0), DAY_MIN);
  const [from, to] = [minute(time.startsAt), minute(time.endsAt)];
  return to > from ? { from, to } : undefined;
}

/** The whole hours a day shows: `DAY_SHOWN`, wider when a visit lies outside it. */
export function hoursShown(visits: readonly Times[], day: string): { first: number; last: number } {
  let { first, last }: { first: number; last: number } = DAY_SHOWN;
  for (const visit of visits) {
    const at = minutesInDay(visit, day);
    if (at === undefined) continue;
    first = Math.min(first, Math.floor(at.from / 60));
    last = Math.max(last, Math.ceil(at.to / 60));
  }
  return { first, last };
}

/** A visit in a column of the day: where it stands, and beside how many others. */
export interface PlacedVisit<T> {
  visit: T;
  /** `member` is a crew's visit in the column of one of its people, where it is not moved. */
  how: 'own' | 'member';
  from: number;
  to: number;
  /** Which of the `lanes` side by side, from 0. */
  lane: number;
  lanes: number;
}

/**
 * The visits of one column of the day, in order. Visits at the same time stand side by side: those
 * that run into one another share the width, each in the first lane that is free. One that ends when
 * the next starts takes the whole width.
 */
export function dayColumn<T extends Times & Pick<BoardSlotDto, 'id' | 'engineerId' | 'crewId'>>(
  visits: readonly T[],
  row: { id: string; kind: ScheduleView },
  day: string,
  crewMembers: ReadonlyMap<string, readonly string[]> = new Map(),
): PlacedVisit<T>[] {
  const placed: PlacedVisit<T>[] = [];
  for (const visit of visits) {
    const how = slotInRow(visit, row, crewMembers);
    const at = minutesInDay(visit, day);
    if (how !== undefined && at !== undefined)
      placed.push({ visit, how, ...at, lane: 0, lanes: 1 });
  }
  placed.sort((a, b) => a.from - b.from || b.to - a.to || (a.visit.id < b.visit.id ? -1 : 1));
  let together: PlacedVisit<T>[] = [];
  /** When each lane of the visits together is free again. */
  let free: number[] = [];
  const close = () => {
    for (const one of together) one.lanes = free.length;
    together = [];
    free = [];
  };
  for (const one of placed) {
    if (free.every((until) => until <= one.from)) close();
    const open = free.findIndex((until) => until <= one.from);
    one.lane = open === -1 ? free.length : open;
    free[one.lane] = one.to;
    together.push(one);
  }
  close();
  return placed;
}

/**
 * Where a visit dropped in a column of the day goes: its top edge at `minute`, taken to the nearest
 * quarter of an hour of that day, with its length kept.
 */
export function moveToMinute(
  slot: Times,
  row: { id: string; kind: ScheduleView },
  day: string,
  minute: number,
): SlotMove {
  const quarter = Math.round(minute / DROP_STEP_MIN) * DROP_STEP_MIN;
  const start =
    istInstant(day, '00:00').getTime() +
    Math.min(Math.max(quarter, 0), DAY_MIN - DROP_STEP_MIN) * MINUTE_MS;
  return {
    engineerId: row.kind === 'engineer' ? row.id : null,
    crewId: row.kind === 'crew' ? row.id : null,
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + Date.parse(slot.endsAt) - Date.parse(slot.startsAt)).toISOString(),
  };
}

/** The days the week shows: Monday to Saturday, and Sunday only when it holds a visit. */
export function weekDaysShown(day: string, visits: readonly Times[]): string[] {
  return boardDays(day, 'week').filter(
    (one, i) => i < 6 || visits.some((v) => minutesInDay(v, one) !== undefined),
  );
}

/** Whether a move changes nothing: the board then saves nothing. */
export function sameMove(
  slot: Pick<BoardSlotDto, 'engineerId' | 'crewId' | 'startsAt' | 'endsAt'>,
  move: SlotMove,
): boolean {
  return (
    slot.engineerId === move.engineerId &&
    slot.crewId === move.crewId &&
    Date.parse(slot.startsAt) === Date.parse(move.startsAt) &&
    Date.parse(slot.endsAt) === Date.parse(move.endsAt)
  );
}

/** A visit's length in minutes, as the forms offer it. */
export function lengthMinutes(startsAt: string, endsAt: string): number {
  return Math.round((Date.parse(endsAt) - Date.parse(startsAt)) / MINUTE_MS);
}

/** The visit lengths the forms offer, in minutes. */
export const VISIT_LENGTHS = [30, 60, 90, 120, 180, 240, 360, 480] as const;

/** A day's name in the board's header, `Mon 2 Dec`, read in IST from the day itself. */
export function dayLabel(day: string): { weekday: number; date: number; month: number } {
  const at = new Date(`${day}T00:00:00Z`);
  return { weekday: at.getUTCDay(), date: at.getUTCDate(), month: at.getUTCMonth() };
}

/** The map's points of a day: the visits that start that day and whose site has coordinates. */
export function dayPoints(slots: readonly BoardSlotDto[], day: string): BoardSlotDto[] {
  return slots.filter(
    (s) => istDay(new Date(s.startsAt)) === day && s.lat !== null && s.lng !== null,
  );
}

/**
 * The map's raster tile address from the environment (`SCHEDULE_MAP_TILE_URL`): an https address
 * with `{z}`, `{x}` and `{y}`, else undefined, and the board then offers no map.
 */
export function mapTileUrlFrom(
  env: Readonly<Record<string, string | undefined>>,
): string | undefined {
  const url = env.SCHEDULE_MAP_TILE_URL?.trim() ?? '';
  return /^https:\/\/[^\s]+\{z\}[^\s]*\{x\}[^\s]*\{y\}/.test(url) ? url : undefined;
}

/**
 * The tile address the page hands the board: only while the company's `schedule_map` flag is on
 * (F1's feature flags, off by default) and a tile address is set; the map is off otherwise.
 */
export function offeredMapTiles(flagOn: boolean, tileUrl: string | undefined): string | undefined {
  return flagOn ? tileUrl : undefined;
}

/** A visit as the visit form plans it: who, the day in IST, the start `HH:MM` and its length. */
export interface VisitPlan {
  who: string;
  day: string;
  start: string;
  length: number;
}

/** The form's choice of who goes, `e:<engineer>` or `c:<crew>`. */
export function whoOf(engineerId: string | null, crewId: string | null): string {
  return engineerId !== null ? `e:${engineerId}` : crewId !== null ? `c:${crewId}` : '';
}

/**
 * Where the visit form starts: an empty plan for a new visit, else the visit's own place, or the
 * place a drop asked for, with the clashes that drop's check named (a dropped clash is never lost
 * on its way to the form).
 */
export function startVisitPlan(
  at:
    | { engineerId: string | null; crewId: string | null; startsAt: string; endsAt: string }
    | undefined,
  today: string,
): VisitPlan {
  if (at === undefined) return { who: '', day: today, start: '09:30', length: 60 };
  return {
    who: whoOf(at.engineerId, at.crewId),
    day: istDay(new Date(at.startsAt)),
    start: istTime(at.startsAt),
    length: lengthMinutes(at.startsAt, at.endsAt),
  };
}

/** What a filled plan asks of the commands: who, and the start and end as instants. */
export function visitOf(plan: VisitPlan): SlotMove {
  const start = istInstant(plan.day, plan.start);
  return {
    engineerId: plan.who.startsWith('e:') ? plan.who.slice(2) : null,
    crewId: plan.who.startsWith('c:') ? plan.who.slice(2) : null,
    startsAt: start.toISOString(),
    endsAt: new Date(start.getTime() + plan.length * 60_000).toISOString(),
  };
}

/** What a plan still lacks before it is checked, if anything. */
export function planProblem(plan: VisitPlan): 'who' | 'day' | 'start' | undefined {
  if (plan.who === '') return 'who';
  if (plan.day === '') return 'day';
  if (!/^\d{2}:\d{2}$/.test(plan.start)) return 'start';
  return undefined;
}

/**
 * The form's next step on submit: check the plan's clashes first; with clashes named, save only
 * with a reason (ask for one when it is empty); with none, save.
 */
export function visitStep(
  clashes: readonly unknown[] | undefined,
  reason: string,
): 'check' | 'askReason' | 'saveWithReason' {
  if (clashes === undefined || clashes.length === 0) return 'check';
  return reason === '' ? 'askReason' : 'saveWithReason';
}

/** What the visit form books: a step or subsidy stage of a project (a new visit), or a visit to move. */
export type VisitTarget =
  | {
      mode: 'propose';
      entityId: number;
      projectId: string;
      milestoneId: string | null;
      subsidyStage: SubsidyVisitStage | null;
      /** The project and step, as the dialog's title names them. */
      label: string;
    }
  | {
      mode: 'move';
      entityId: number;
      slot: {
        id: string;
        projectId: string;
        engineerId: string | null;
        crewId: string | null;
        startsAt: string;
        endsAt: string;
      };
      label: string;
      /** A drop's place, already checked, with the conflicts it found. */
      dropped?: SlotMove & { conflicts: ScheduleConflictDto[] };
    };

/** The form's first plan for a target: empty for a new visit, the drop's place or the visit's own. */
export function targetPlan(target: VisitTarget, today: string): VisitPlan {
  return startVisitPlan(
    target.mode === 'propose' ? undefined : (target.dropped ?? target.slot),
    today,
  );
}

/** The clashes the form opens with: a drop's, already named; none for anything else. */
export function targetClashes(target: VisitTarget): ScheduleConflictDto[] | undefined {
  return target.mode === 'move' ? target.dropped?.conflicts : undefined;
}

/** The check of a plan: the visit being moved by its id, a new one with none. */
export function checkInputOf(target: VisitTarget, visit: SlotMove) {
  return {
    entityId: target.entityId,
    slotId: target.mode === 'move' ? target.slot.id : null,
    projectId: target.mode === 'move' ? target.slot.projectId : target.projectId,
    ...visit,
  };
}

/** The command's input for a plan: a proposal for the step, or a move of the visit. */
export function saveInputOf(target: VisitTarget, visit: SlotMove, overrideReason: string | null) {
  return target.mode === 'propose'
    ? {
        entityId: target.entityId,
        projectId: target.projectId,
        milestoneId: target.milestoneId,
        subsidyStage: target.subsidyStage,
        ...visit,
        overrideReason,
      }
    : { entityId: target.entityId, slotId: target.slot.id, ...visit, overrideReason };
}
