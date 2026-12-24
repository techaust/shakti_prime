import type { CheckInReviewDecision, AttendanceEventType } from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { and, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import {
  attendanceDayWindow,
  classifyAttendanceDay,
  type AttendanceDay,
  type AttendanceShift,
  type DayCheckIn,
  type DayRegularisation,
} from './attendance-day';
import { holidaysBetween } from './calendar';
import { datesBetween } from './leave-days';
import { clockTime } from './rows';

// HR2: what `classifyAttendanceDay()` needs about a set of people over a span of days, read under
// the caller's own permissions: their check-ins with the decisions on them, the approved requests,
// the holidays of their company and the group, their approved leave (through
// app.attendance_leave_days(), which a Project Manager may call) and their shifts. Shared by the
// regularisation request and the attendance queries, so a day is decided the same way everywhere.

/** The most people app.attendance_leave_days() answers in one call. */
export const LEAVE_DAYS_BLOCK = 500;

/** One person's facts for the attendance commands and queries; never a phone number. */
export interface AttendancePerson {
  id: string;
  entityId: number;
  userId: string | null;
  managerId: string | null;
  shiftId: string | null;
  joinedOn: string;
  leftOn: string | null;
  active: boolean;
}

/** A person the caller's attendance grant covers (app.attendance_person()), or undefined. */
export async function attendancePerson(
  tx: RequestTx,
  employeeId: string,
): Promise<AttendancePerson | undefined> {
  const rows = (await tx.execute(sql`
    select id, entity_id, user_id, manager_id, shift_id, joined_on::text as joined_on,
           left_on::text as left_on, active
      from app.attendance_person(${employeeId}::uuid)`)) as unknown as {
    id: string;
    entity_id: number;
    user_id: string | null;
    manager_id: string | null;
    shift_id: string | null;
    joined_on: string;
    left_on: string | null;
    active: boolean;
  }[];
  const row = rows[0];
  return row === undefined
    ? undefined
    : {
        id: row.id,
        entityId: row.entity_id,
        userId: row.user_id,
        managerId: row.manager_id,
        shiftId: row.shift_id,
        joinedOn: row.joined_on,
        leftOn: row.left_on,
        active: row.active,
      };
}

/** The shifts of these ids, as the classifier takes them. */
export async function attendanceShifts(
  tx: RequestTx,
  shiftIds: readonly string[],
): Promise<Map<string, AttendanceShift>> {
  if (shiftIds.length === 0) return new Map();
  const s = schema.shifts;
  const rows = await tx
    .select({
      id: s.id,
      startTime: s.startTime,
      endTime: s.endTime,
      lunchMin: s.lunchMin,
      graceMin: s.graceMin,
      weeklyOffDays: s.weeklyOffDays,
    })
    .from(s)
    .where(inArray(s.id, [...new Set(shiftIds)]));
  return new Map(
    rows.map((r) => [
      r.id,
      {
        startTime: clockTime(r.startTime),
        endTime: clockTime(r.endTime),
        lunchMinutes: r.lunchMin,
        graceMinutes: r.graceMin,
        weeklyOffDays: r.weeklyOffDays,
      },
    ]),
  );
}

/** A check-in of the day, as the screens show it beside the day's status. */
export interface AttendanceCheckIn extends DayCheckIn {
  employeeId: string;
  attendanceSiteId: string | null;
  projectId: string | null;
  distanceM: number | null;
}

/** An approved request of the day. */
export interface AttendanceRegularisation extends DayRegularisation {
  employeeId: string;
  onDate: string;
}

/**
 * The days within the span between leaving and being taken back on the staff list, as
 * `<employee>/<day>` (app.attendance_away_days(), for the people the caller's grant covers).
 */
export async function awayDays(
  tx: RequestTx,
  ids: readonly string[],
  fromDate: string,
  toDate: string,
): Promise<Set<string>> {
  const away = new Set<string>();
  for (let i = 0; i < ids.length; i += LEAVE_DAYS_BLOCK) {
    const block = ids.slice(i, i + LEAVE_DAYS_BLOCK);
    const rows = (await tx.execute(sql`
      select employee_id, from_date::text as from_date, to_date::text as to_date
        from app.attendance_away_days(string_to_array(${block.join(',')}, ',')::uuid[],
                                      ${fromDate}::date, ${toDate}::date)`)) as unknown as {
      employee_id: string;
      from_date: string;
      to_date: string;
    }[];
    for (const r of rows) {
      for (const d of datesBetween(r.from_date, r.to_date)) away.add(`${r.employee_id}/${d}`);
    }
  }
  return away;
}

export interface AttendanceSpan {
  /** Each person's days, first to last, classified. */
  days: Map<string, AttendanceDay[]>;
  checkIns: Map<string, AttendanceCheckIn>;
}

export interface LoadOptions {
  /**
   * A request as if approved, in place of the day's approved ones (the regularisation request
   * checks the day it would make).
   */
  proposed?: AttendanceRegularisation;
}

/**
 * Every day from `fromDate` to `toDate` of each person, classified. People of one company or
 * several, any number of them; each read is one statement over all of them, but leave, which is
 * read a block of `LEAVE_DAYS_BLOCK` people at a time.
 */
export async function loadAttendanceDays(
  tx: RequestTx,
  people: readonly Pick<AttendancePerson, 'id' | 'entityId' | 'shiftId' | 'joinedOn' | 'leftOn'>[],
  fromDate: string,
  toDate: string,
  now: Date,
  options: LoadOptions = {},
): Promise<AttendanceSpan> {
  const days = new Map<string, AttendanceDay[]>();
  const checkInsById = new Map<string, AttendanceCheckIn>();
  if (people.length === 0) return { days, checkIns: checkInsById };
  const ids = people.map((p) => p.id);
  const shifts = await attendanceShifts(
    tx,
    people.flatMap((p) => (p.shiftId === null ? [] : [p.shiftId])),
  );
  const shiftOf = (p: (typeof people)[number]) =>
    p.shiftId === null ? null : (shifts.get(p.shiftId) ?? null);
  // The span of time the days' windows cover, whatever each person's shift.
  let from = Number.POSITIVE_INFINITY;
  let to = Number.NEGATIVE_INFINITY;
  for (const p of people) {
    from = Math.min(from, attendanceDayWindow(fromDate, shiftOf(p)).start.getTime());
    to = Math.max(to, attendanceDayWindow(toDate, shiftOf(p)).end.getTime());
  }

  const ev = schema.attendanceEvents;
  const rv = schema.attendanceEventReviews;
  const eventRows = await tx
    .select({
      id: ev.id,
      employeeId: ev.employeeId,
      type: ev.type,
      occurredAt: ev.occurredAt,
      needsReview: ev.needsReview,
      withinGeofence: ev.withinGeofence,
      lat: ev.lat,
      attendanceSiteId: ev.attendanceSiteId,
      projectId: ev.projectId,
      distanceM: ev.distanceM,
      review: rv.decision,
    })
    .from(ev)
    .leftJoin(rv, eq(rv.eventId, ev.id))
    .where(
      and(
        inArray(ev.employeeId, ids),
        gte(ev.occurredAt, new Date(from)),
        lt(ev.occurredAt, new Date(to)),
      ),
    );
  const checkIns = new Map<string, AttendanceCheckIn[]>();
  for (const r of eventRows) {
    const c: AttendanceCheckIn = {
      id: r.id,
      employeeId: r.employeeId,
      type: r.type as AttendanceEventType,
      occurredAt: r.occurredAt,
      needsReview: r.needsReview,
      withinGeofence: r.withinGeofence,
      noPlace: r.lat === null,
      review: (r.review ?? null) as CheckInReviewDecision | null,
      attendanceSiteId: r.attendanceSiteId,
      projectId: r.projectId,
      distanceM: r.distanceM,
    };
    checkInsById.set(c.id, c);
    checkIns.set(c.employeeId, [...(checkIns.get(c.employeeId) ?? []), c]);
  }

  const rg = schema.regularisations;
  const approved = await tx
    .select({
      id: rg.id,
      employeeId: rg.employeeId,
      onDate: rg.onDate,
      checkInAt: rg.checkInAt,
      checkOutAt: rg.checkOutAt,
      decidedAt: rg.decidedAt,
    })
    .from(rg)
    .where(
      and(
        inArray(rg.employeeId, ids),
        eq(rg.state, 'approved'),
        sql`${rg.onDate} between ${fromDate} and ${toDate}`,
      ),
    );
  const regularisationsOf = new Map<string, AttendanceRegularisation[]>();
  for (const r of approved) {
    if (r.decidedAt === null) continue;
    const key = `${r.employeeId}/${r.onDate}`;
    regularisationsOf.set(key, [
      ...(regularisationsOf.get(key) ?? []),
      { ...r, decidedAt: r.decidedAt },
    ]);
  }
  if (options.proposed !== undefined) {
    const p = options.proposed;
    regularisationsOf.set(`${p.employeeId}/${p.onDate}`, [p]);
  }

  // app.attendance_leave_days() answers at most LEAVE_DAYS_BLOCK people a call (and nothing for
  // more), so a company's month for HR4's sheet is read a block at a time.
  const leaveDays = new Set<string>();
  for (let i = 0; i < ids.length; i += LEAVE_DAYS_BLOCK) {
    const block = ids.slice(i, i + LEAVE_DAYS_BLOCK);
    const leaveRows = (await tx.execute(sql`
      select employee_id, from_date::text as from_date, to_date::text as to_date
        from app.attendance_leave_days(string_to_array(${block.join(',')}, ',')::uuid[],
                                       ${fromDate}::date, ${toDate}::date)`)) as unknown as {
      employee_id: string;
      from_date: string;
      to_date: string;
    }[];
    for (const r of leaveRows) {
      for (const d of datesBetween(r.from_date, r.to_date)) leaveDays.add(`${r.employee_id}/${d}`);
    }
  }

  const away = await awayDays(tx, ids, fromDate, toDate);
  const holidaysOf = new Map<number, Set<string>>();
  for (const entityId of new Set(people.map((p) => p.entityId))) {
    holidaysOf.set(entityId, await holidaysBetween(tx, entityId, fromDate, toDate));
  }

  const dates = datesBetween(fromDate, toDate);
  for (const p of people) {
    const shift = shiftOf(p);
    const holidays = holidaysOf.get(p.entityId) ?? new Set<string>();
    const own = checkIns.get(p.id) ?? [];
    days.set(
      p.id,
      dates.map((date) =>
        classifyAttendanceDay({
          date,
          shift,
          joinedOn: p.joinedOn,
          leftOn: p.leftOn,
          away: away.has(`${p.id}/${date}`),
          holiday: holidays.has(date),
          onLeave: leaveDays.has(`${p.id}/${date}`),
          checkIns: own,
          regularisations: regularisationsOf.get(`${p.id}/${date}`) ?? [],
          now,
        }),
      ),
    );
  }
  return { days, checkIns: checkInsById };
}
