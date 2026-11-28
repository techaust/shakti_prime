// J5's scheduling board (docs/03-roadmap-appendix/phase4.md §7.2): the board's days and hours,
// where a visit sits, and where a drop or a keyboard move takes it. Pure functions, so the board,
// its dialogs and their tests share them. Browser code: types only from the contracts.

import type { BoardSlotDto, ScheduleSlotState, ScheduleView } from '@shakti/contracts';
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

/** Whether a value is a real calendar day `YYYY-MM-DD`. */
export function isDay(value: string | undefined): value is string {
  if (value === undefined || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const at = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(at) && new Date(at).toISOString().slice(0, 10) === value;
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

/** The hour in IST an instant falls in. */
export function istHour(at: Date | string): number {
  return new Date(new Date(at).getTime() + IST_OFFSET_MS).getUTCHours();
}

/** The board's columns: its days for a week, its hours for a day. */
export function boardColumns(day: string, range: 'day' | 'week'): string[] {
  if (range === 'week') return boardDays(day, 'week');
  const hours: string[] = [];
  for (let h = DAY_VIEW_HOURS.first; h <= DAY_VIEW_HOURS.last; h += 1) {
    hours.push(`${day}T${String(h).padStart(2, '0')}`);
  }
  return hours;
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

/** Whether a visit's row on the board is this one: its engineer, its crew, or a crew it is in. */
export function slotInRow(
  slot: Pick<BoardSlotDto, 'engineerId' | 'crewId'>,
  row: { id: string; kind: ScheduleView },
): boolean {
  return row.kind === 'engineer' ? slot.engineerId === row.id : slot.crewId === row.id;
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
