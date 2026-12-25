// J5's scheduling board (docs/03-roadmap-appendix/phase4.md §7.2): the board's days and hours,
// where a visit sits, and where a drop or a keyboard move takes it. Pure functions, so the board,
// its dialogs and their tests share them. Browser code: types only from the contracts.

import type {
  BoardSlotDto,
  PlannedSlotAsRead,
  ProjectState,
  BoardAwayDto,
  ScheduleConflictDto,
  ScheduleSlotState,
  ScheduleView,
  SeenClash,
} from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import type { Route } from 'next';
import { addressOf } from './address';
import { IST_OFFSET_MS, istDay } from './ist';
import {
  istTime,
  visitHref,
  type ScheduleAddress,
  type ScheduleWho,
  type VisitPlace,
} from './visit-links';

export {
  bookVisitHref,
  istTime,
  scheduleHref,
  visitDayHref,
  visitHref,
  type ScheduleAddress,
  type ScheduleWho,
  type VisitPlace,
} from './visit-links';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** How each state of a visit reads as a badge. */
export const SLOT_STATE_TONE: Record<ScheduleSlotState, StatusTone> = {
  proposed: 'warning',
  confirmed: 'info',
  done: 'neutral',
  cancelled: 'neutral',
};

/** The views of the schedule, in order: the key that names each in `schedule.tabs`. */
export const SCHEDULE_TABS = ['day', 'week', 'away', 'crews'] as const;
export type ScheduleTab = (typeof SCHEDULE_TABS)[number];

type Query = Readonly<Record<string, string | string[] | undefined>>;

const text = (value: string | string[] | undefined): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const ID = new RegExp(`^${UUID}$`, 'i');

/** Whether a value has the form of a record's id. */
export const isId = (value: string | undefined): value is string =>
  value !== undefined && ID.test(value);

function whoShown(query: Query): ScheduleWho | undefined {
  const who = text(query.who);
  if (who === 'crews' || text(query.view) === 'crew') return 'crews';
  return who?.startsWith('e:') === true && isId(who.slice(2)) ? `e:${who.slice(2)}` : undefined;
}

/**
 * What an address asks the schedule for; a value it does not know asks for nothing. The addresses
 * the page had before still open the right thing: `tab=board` with its `range` and `view`, and a
 * company and a day alone.
 */
export function scheduleAddress(query: Query, today: string): Omit<ScheduleAddress, 'entityId'> {
  const day = text(query.day);
  const asked = text(query.tab);
  const tab =
    asked === 'board'
      ? text(query.range) === 'day'
        ? 'day'
        : 'week'
      : (SCHEDULE_TABS.find((one) => one === asked) ?? 'day');
  return {
    tab,
    day: isDay(day) ? day : today,
    who: whoShown(query),
    map: text(query.map) === '1',
  };
}

const PLACE_WHO = new RegExp(`^[ec]:${UUID}$`, 'i');

/** The place in an address, when it names a whole one. */
export function placeOf(query: Query): VisitPlace | undefined {
  const [who, at] = [text(query.who), text(query.at)];
  if (who === undefined || !PLACE_WHO.test(who)) return undefined;
  if (at === undefined || !isDay(at.slice(0, 10))) return undefined;
  return /^T([01]\d|2[0-3]):[0-5]\d$/.test(at.slice(10)) ? { who, at } : undefined;
}

/** A move on the board as a place an address carries. */
export function placeOfMove(
  move: Pick<SlotMove, 'engineerId' | 'crewId' | 'startsAt'>,
): VisitPlace {
  return {
    who: whoOf(move.engineerId, move.crewId),
    at: `${istDay(new Date(move.startsAt))}T${istTime(move.startsAt)}`,
  };
}

/** The form that moves a visit, at the place it was dropped on or offered. */
export function moveVisitHref(entityId: number, slotId: string, place?: VisitPlace): Route {
  return addressOf(`${visitHref(entityId, slotId)}/move`, { ...place });
}

export function recordAwayHref(entityId: number): Route {
  return addressOf('/projects/schedule/away/new', { company: String(entityId) });
}

/** A crew's form; a new one's when none is named. */
export function crewHref(entityId: number, crewId?: string): Route {
  return addressOf(`/projects/schedule/crews/${crewId ?? 'new'}`, { company: String(entityId) });
}

/** Whether a value is a real calendar day `YYYY-MM-DD`. */
export function isDay(value: string | undefined): value is string {
  if (value === undefined || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const at = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(at) && new Date(at).toISOString().slice(0, 10) === value;
}

const WEEKDAY = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' });

/** "Wednesday", the day of the week of a calendar day. */
export function weekdayOf(day: string): string {
  return WEEKDAY.format(new Date(`${day}T00:00:00Z`));
}

/** "23-12", a day of the week shown. */
export function dayOfMonth(day: string): string {
  return `${day.slice(8, 10)}-${day.slice(5, 7)}`;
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

/**
 * The last minute of a time away, for people to read: one that ends at midnight in India, as an
 * approved leave does, ended at 23:59 the day before.
 */
export function lastMinuteAway(endsAt: string): string {
  return istTime(endsAt) === '00:00' ? new Date(Date.parse(endsAt) - 60_000).toISOString() : endsAt;
}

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

/** What a scheduler may still do with a visit; the commands decide again on every press. */
export function visitActs(
  visit: Pick<BoardSlotDto, 'state' | 'startsAt'>,
  projectState: ProjectState,
  now: Date,
): { confirm: boolean; move: boolean; done: boolean; cancel: boolean } {
  const open = visit.state === 'proposed' || visit.state === 'confirmed';
  const started = Date.parse(visit.startsAt) <= now.getTime();
  const active = projectState === 'active';
  return {
    confirm: visit.state === 'proposed' && !started && active,
    move: open && active,
    done: visit.state === 'confirmed' && started,
    cancel: open,
  };
}

/** Where a visit dropped on a day of the week goes: that day at the same time, with its length kept. */
export function moveToDay(
  slot: Pick<BoardSlotDto, 'startsAt' | 'endsAt'>,
  row: { id: string; kind: ScheduleView },
  day: string,
): SlotMove {
  const start = istInstant(day, istTime(slot.startsAt)).getTime();
  return {
    engineerId: row.kind === 'engineer' ? row.id : null,
    crewId: row.kind === 'crew' ? row.id : null,
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + Date.parse(slot.endsAt) - Date.parse(slot.startsAt)).toISOString(),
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

/** The plan a place gives a form: who, the day and the start, for as long as the visit takes. */
export function planAt({ who, at }: VisitPlace, length = 60): VisitPlan {
  return { who, day: at.slice(0, 10), start: at.slice(11), length };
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
 * Whether something stands in a visit's way. Leave only asked for does not: it is told, and the visit
 * is saved without a reason once it was.
 */
export const isClash = ({ kind }: Pick<ScheduleConflictDto, 'kind'>): boolean =>
  kind !== 'asked_away';

/** A stretch away among others; leave asked for is given no id. */
export const awayKey = ({ id, personId, startsAt }: BoardAwayDto): string =>
  id ?? `${personId}:${startsAt}`;

/** One clash by what a person was shown of it. */
const clashKey = (c: SeenClash): string =>
  [c.kind, c.personId, c.slotId, c.unavailabilityKind, c.neededMin, c.gapMin].join('|');

/**
 * The clashes a form shows, each once, sent with the reason given for them: a save that finds any
 * other names it and asks again.
 */
export function seenClashesIn(shown: readonly ScheduleConflictDto[]): SeenClash[] {
  const seen = new Map(
    shown.map((c): [string, SeenClash] => [
      clashKey(c),
      {
        kind: c.kind,
        personId: c.personId,
        slotId: c.slotId,
        unavailabilityKind: c.unavailabilityKind,
        neededMin: c.neededMin,
        gapMin: c.gapMin,
      },
    ]),
  );
  return [...seen.values()];
}

/** The clashes that were not among those shown before; none when nothing was shown. */
export function newClashes(
  now: readonly ScheduleConflictDto[],
  before: readonly ScheduleConflictDto[],
): ScheduleConflictDto[] {
  if (before.length === 0) return [];
  const known = new Set(before.map(clashKey));
  return now.filter((c) => !known.has(clashKey(c)));
}

/** What a page showed of a visit whoever moves or cancels it: whether it is booked, when and who. */
export const plannedAsRead = ({
  startsAt,
  endsAt,
  engineerId,
  crewId,
  state,
}: PlannedSlotAsRead): PlannedSlotAsRead => ({ startsAt, endsAt, engineerId, crewId, state });

/** When a visit ends, with the day too when that is not the day it starts. */
export function endWords({ startsAt, endsAt }: Times): string {
  const day = istDay(new Date(endsAt));
  return day === istDay(new Date(startsAt))
    ? istTime(endsAt)
    : `${dayOfMonth(day)} ${istTime(endsAt)}`;
}

/** Why no new visit is given to them: a person who left or cannot sign in yet, or a crew archived. */
export type AssigneeGone = 'left' | 'no_sign_in' | 'archived';

/** A visit's own person or crew, or the one it was dropped on. */
export interface OwnAssignee {
  /** `e:` or `c:` and an id. */
  who: string;
  name: string;
  gone?: AssigneeGone | undefined;
}

/**
 * Who may be chosen for a visit: the engineers and the crews, and the visit's own person or crew
 * whatever they are, so that the form never shows somebody else in their place. One who can go on
 * no new visit stands there marked.
 */
export function withOwn(
  offered: Pick<Assignees, 'engineers' | 'crews'>,
  own: readonly OwnAssignee[],
): Assignees {
  const engineers = [...offered.engineers];
  const crews = [...offered.crews];
  for (const { who, name, gone } of own) {
    const list = who.startsWith('c:') ? crews : engineers;
    const id = who.slice(2);
    if (!list.some((one) => one.id === id)) list.push({ id, name, ...(gone && { gone }) });
  }
  return { engineers, crews };
}

/** Who may make a visit: the company's engineers and its crews. */
export interface Assignees {
  engineers: readonly Assignee[];
  crews: readonly Assignee[];
}

export interface Assignee {
  id: string;
  name: string;
  gone?: AssigneeGone | undefined;
}
