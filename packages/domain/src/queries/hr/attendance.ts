import {
  ATTENDANCE_PAGE_SIZE,
  DomainError,
  hasGrant,
  ListAttendanceSitesInput,
  ListCheckInsToReviewInput,
  ListRegularisationsInput,
  ReadMyAttendanceMonthInput,
  ReadTeamAttendanceDayInput,
  ReadTeamAttendanceMonthInput,
  type AttendanceDayDto,
  type AttendanceEventType,
  type AttendanceSiteKind,
  type AttendanceSiteListDto,
  type AttendanceTotalsDto,
  type CheckInsToReviewDto,
  type MyAttendanceMonthDto,
  type RegularisationListDto,
  type RegularisationState,
  type TeamAttendanceDayDto,
  type TeamAttendanceMonthDto,
} from '@shakti/contracts';
import { schema, type RequestContext, type RequestTx } from '@shakti/db';
import { and, asc, desc, eq, gt, inArray, lt, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { attendanceTotals, type AttendanceDay } from '../../hr/attendance-day';
import {
  loadAttendanceDays,
  type AttendanceCheckIn,
  type AttendancePerson,
} from '../../hr/attendance-load';
import { istCalendarDate } from '../../numbering/financial-year';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';

/**
 * HR2's reads (docs/03-roadmap-appendix/phase5.md §7.4): My attendance, Team attendance (a day and
 * a month), the check-ins waiting for review, the requests to correct a day, and HR › Offices.
 * Each runs under the viewer's own grants: row security decides every check-in and request read,
 * and the people come from the attendance definers (`app.attendance_roster()`,
 * `app.attendance_people()`), which answer only the people the caller's grant covers and never a
 * phone. Every day is decided by `classifyAttendanceDay()` through `loadAttendanceDays()`.
 */

type QueryContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const NameCursor = z.object({ name: z.string(), id: z.string() }).strict();
const TimeCursor = z.object({ at: z.string(), id: z.string() }).strict();
const DayCursor = z.object({ date: z.string(), id: z.string() }).strict();

/** The first and last day of a `YYYY-MM` month. */
export function monthSpan(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}

function assertCompany(ctx: QueryContext, entityId: number): void {
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'company outside the request scope', {
      reason: 'config_company_scope',
    });
  }
}

/** The caller's own staff records in the request's companies. */
async function ownRecords(ctx: QueryContext): Promise<AttendancePerson[]> {
  const e = schema.employees;
  const rows = await ctx.tx
    .select({
      id: e.id,
      entityId: e.entityId,
      userId: e.userId,
      managerId: e.managerId,
      shiftId: e.shiftId,
      joinedOn: e.joinedOn,
      leftOn: e.leftOn,
      active: e.active,
    })
    .from(e)
    .where(and(eq(e.userId, ctx.principal.id), inArray(e.entityId, [...ctx.entityIds])))
    .orderBy(asc(e.entityId));
  return rows;
}

interface RosterRow {
  id: string;
  name: string;
  shiftId: string | null;
  joinedOn: string;
  leftOn: string | null;
}

/** A page of the roster after a name cursor, one more than the page to know whether more wait. */
async function rosterPage(
  tx: RequestTx,
  entityId: number,
  cursor: string | null,
  staffFrom: string | null,
  limit: number,
): Promise<RosterRow[]> {
  const after = cursor === null ? null : decodeCursor(NameCursor, cursor);
  const rows = (await tx.execute(sql`
    select id, name, shift_id, joined_on::text as joined_on, left_on::text as left_on
      from app.attendance_roster(${entityId}::smallint, ${after?.name ?? null}::text,
                                 ${after?.id ?? null}::uuid, ${limit}::int,
                                 ${staffFrom}::date)`)) as unknown as {
    id: string;
    name: string;
    shift_id: string | null;
    joined_on: string;
    left_on: string | null;
  }[];
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    shiftId: r.shift_id,
    joinedOn: r.joined_on,
    leftOn: r.left_on,
  }));
}

/** Facts and names of the people of a list, those the caller's grant covers. */
async function peopleOf(
  tx: RequestTx,
  ids: readonly string[],
): Promise<Map<string, AttendancePerson & { name: string }>> {
  if (ids.length === 0) return new Map();
  const rows = (await tx.execute(sql`
    select id, entity_id, name, user_id, manager_id, shift_id, joined_on::text as joined_on,
           left_on::text as left_on, active
      from app.attendance_people(string_to_array(${[...new Set(ids)].join(',')}, ',')::uuid[])`)) as unknown as {
    id: string;
    entity_id: number;
    name: string;
    user_id: string | null;
    manager_id: string | null;
    shift_id: string | null;
    joined_on: string;
    left_on: string | null;
    active: boolean;
  }[];
  return new Map(
    rows.map((r) => [
      r.id,
      {
        id: r.id,
        entityId: r.entity_id,
        name: r.name,
        userId: r.user_id,
        managerId: r.manager_id,
        shiftId: r.shift_id,
        joinedOn: r.joined_on,
        leftOn: r.left_on,
        active: r.active,
      },
    ]),
  );
}

/**
 * For a reader at team scope only, the people they may read (their own record and the people
 * they manage): the lists ask for these first, so the planner serves them by person.
 */
async function teamOnly(ctx: QueryContext, entityId: number): Promise<string[] | undefined> {
  const grants = ctx.principal.permissions;
  if (
    hasGrant(grants, 'hr.attendance.manage', 'all') ||
    hasGrant(grants, 'hr.attendance.read', 'entity')
  ) {
    return undefined;
  }
  return (await rosterPage(ctx.tx, entityId, null, null, 200)).map((r) => r.id);
}

/** Whether the caller decides for the person: in their scope, never their own. */
function decides(
  ctx: QueryContext,
  own: readonly AttendancePerson[],
  person: Pick<AttendancePerson, 'userId' | 'managerId'> | undefined,
): boolean {
  if (person === undefined || person.userId === ctx.principal.id) return false;
  if (!hasGrant(ctx.principal.permissions, 'hr.attendance.read', 'team')) return false;
  return (
    hasGrant(ctx.principal.permissions, 'hr.attendance.manage', 'all') ||
    own.some((o) => o.active && o.id === person.managerId)
  );
}

/** The names of a company's offices and hubs, by id. */
async function siteNames(
  tx: RequestTx,
  ids: readonly (string | null)[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  if (wanted.length === 0) return new Map();
  const s = schema.attendanceSites;
  const rows = await tx.select({ id: s.id, name: s.name }).from(s).where(inArray(s.id, wanted));
  return new Map(rows.map((r) => [r.id, r.name]));
}

function toDayDto(
  day: AttendanceDay,
  checkIns: ReadonlyMap<string, AttendanceCheckIn>,
  names: ReadonlyMap<string, string>,
  waiting: string | null,
): AttendanceDayDto {
  return {
    date: day.date,
    status: day.status,
    marks: day.marks,
    firstInAt: day.firstInAt?.toISOString() ?? null,
    lastOutAt: day.lastOutAt?.toISOString() ?? null,
    minutesWorked: day.minutesWorked,
    checkIns: day.checkInIds.flatMap((id) => {
      const c = checkIns.get(id);
      return c === undefined
        ? []
        : [
            {
              id: c.id,
              type: c.type,
              occurredAt: c.occurredAt.toISOString(),
              needsReview: c.needsReview,
              review: c.review,
              withinGeofence: c.withinGeofence,
              distanceM: c.distanceM,
              placeName:
                c.attendanceSiteId === null ? null : (names.get(c.attendanceSiteId) ?? null),
              atSite: c.projectId !== null,
            },
          ];
    }),
    waitingRegularisationId: waiting,
  };
}

/** My attendance: one of the caller's own records over a month, day by day, with its totals. */
export async function readMyAttendanceMonth(
  ctx: QueryContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<MyAttendanceMonthDto> {
  const input = parseQueryInput(ReadMyAttendanceMonthInput, rawInput, 'hr.attendance.mine');
  const records = await ownRecords(ctx);
  const today = istCalendarDate(now);
  const person =
    input.employeeId === undefined ? records[0] : records.find((r) => r.id === input.employeeId);
  const base = {
    month: input.month,
    records: records.map((r) => ({ employeeId: r.id, entityId: r.entityId })),
    today,
  };
  if (person === undefined) {
    if (input.employeeId !== undefined) {
      throw new DomainError('not_found', `employee ${input.employeeId} is not the caller's`, {
        reason: 'employee_missing',
      });
    }
    return { ...base, employeeId: null, days: [], totals: null };
  }
  const { from, to } = monthSpan(input.month);
  const { days, checkIns } = await loadAttendanceDays(ctx.tx, [person], from, to, now);
  const own = days.get(person.id) ?? [];
  const r = schema.regularisations;
  const waiting = await ctx.tx
    .select({ id: r.id, onDate: r.onDate })
    .from(r)
    .where(
      and(
        eq(r.employeeId, person.id),
        eq(r.state, 'requested'),
        sql`${r.onDate} between ${from} and ${to}`,
      ),
    );
  const waitingOn = new Map(waiting.map((w) => [w.onDate, w.id]));
  const names = await siteNames(
    ctx.tx,
    [...checkIns.values()].map((c) => c.attendanceSiteId),
  );
  return {
    ...base,
    employeeId: person.id,
    days: own.map((d) => toDayDto(d, checkIns, names, waitingOn.get(d.date) ?? null)),
    totals: attendanceTotals(own),
  };
}

/** Team attendance on one day: a page of 50 people by name, each with the day's status. */
export async function readTeamAttendanceDay(
  ctx: QueryContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<TeamAttendanceDayDto> {
  const input = parseQueryInput(ReadTeamAttendanceDayInput, rawInput, 'hr.attendance.team_day');
  assertCompany(ctx, input.entityId);
  const page = await rosterPage(
    ctx.tx,
    input.entityId,
    input.cursor,
    input.date,
    ATTENDANCE_PAGE_SIZE + 1,
  );
  const people = page.slice(0, ATTENDANCE_PAGE_SIZE);
  const own = new Set((await ownRecords(ctx)).map((o) => o.id));
  const { days } = await loadAttendanceDays(
    ctx.tx,
    people.map((p) => ({ ...p, entityId: input.entityId })),
    input.date,
    input.date,
    now,
  );
  const last = people.at(-1);
  return {
    date: input.date,
    rows: people.flatMap((p) => {
      const d = days.get(p.id)?.[0];
      return d === undefined
        ? []
        : [
            {
              employeeId: p.id,
              name: p.name,
              isSelf: own.has(p.id),
              status: d.status,
              marks: d.marks,
              firstInAt: d.firstInAt?.toISOString() ?? null,
              lastOutAt: d.lastOutAt?.toISOString() ?? null,
              minutesWorked: d.minutesWorked,
            },
          ];
    }),
    nextCursor:
      page.length > ATTENDANCE_PAGE_SIZE && last !== undefined
        ? encodeCursor({ name: last.name, id: last.id })
        : null,
  };
}

/**
 * Each person's totals over a month, the one function HR4's monthly sheet for the CA calls: the
 * same days My attendance and Team attendance show, under the caller's own grants.
 */
export async function attendanceMonthTotals(
  tx: RequestTx,
  people: readonly Pick<AttendancePerson, 'id' | 'entityId' | 'shiftId' | 'joinedOn' | 'leftOn'>[],
  month: string,
  now: Date = new Date(),
): Promise<Map<string, AttendanceTotalsDto>> {
  const { from, to } = monthSpan(month);
  const { days } = await loadAttendanceDays(tx, people, from, to, now);
  return new Map(people.map((p) => [p.id, attendanceTotals(days.get(p.id) ?? [])]));
}

/** Team attendance over a month: a page of 50 people by name, each with the month's totals. */
export async function readTeamAttendanceMonth(
  ctx: QueryContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<TeamAttendanceMonthDto> {
  const input = parseQueryInput(ReadTeamAttendanceMonthInput, rawInput, 'hr.attendance.team_month');
  assertCompany(ctx, input.entityId);
  const { from } = monthSpan(input.month);
  const page = await rosterPage(
    ctx.tx,
    input.entityId,
    input.cursor,
    from,
    ATTENDANCE_PAGE_SIZE + 1,
  );
  const people = page.slice(0, ATTENDANCE_PAGE_SIZE);
  const own = new Set((await ownRecords(ctx)).map((o) => o.id));
  const totals = await attendanceMonthTotals(
    ctx.tx,
    people.map((p) => ({ ...p, entityId: input.entityId })),
    input.month,
    now,
  );
  const last = people.at(-1);
  return {
    month: input.month,
    rows: people.flatMap((p) => {
      const t = totals.get(p.id);
      return t === undefined
        ? []
        : [{ employeeId: p.id, name: p.name, isSelf: own.has(p.id), totals: t }];
    }),
    nextCursor:
      page.length > ATTENDANCE_PAGE_SIZE && last !== undefined
        ? encodeCursor({ name: last.name, id: last.id })
        : null,
  };
}

/**
 * The company's check-ins waiting for review, oldest first, with the office or site, the distance
 * and the time; the selfie only to HR and the Executive. The partial index on `needs_review`
 * serves the company's queue, an anti-join leaving out the decided ones.
 */
export async function listCheckInsToReview(
  ctx: QueryContext,
  rawInput: unknown,
): Promise<CheckInsToReviewDto> {
  const input = parseQueryInput(ListCheckInsToReviewInput, rawInput, 'hr.attendance.review_queue');
  assertCompany(ctx, input.entityId);
  const ev = schema.attendanceEvents;
  const rv = schema.attendanceEventReviews;
  const team = await teamOnly(ctx, input.entityId);
  if (team?.length === 0) return { rows: [], nextCursor: null };
  const after = input.cursor === null ? null : decodeCursor(TimeCursor, input.cursor);
  const rows = await ctx.tx
    .select({
      id: ev.id,
      employeeId: ev.employeeId,
      type: ev.type,
      occurredAt: ev.occurredAt,
      attendanceSiteId: ev.attendanceSiteId,
      projectId: ev.projectId,
      customerSiteId: ev.customerSiteId,
      distanceM: ev.distanceM,
      accuracyM: ev.accuracyM,
      selfieFileId: ev.selfieFileId,
    })
    .from(ev)
    .where(
      and(
        eq(ev.entityId, input.entityId),
        eq(ev.needsReview, true),
        sql`not exists (select 1 from ${rv} where ${rv.eventId} = ${ev.id})`,
        team === undefined ? undefined : inArray(ev.employeeId, team),
        after === null
          ? undefined
          : or(
              gt(ev.occurredAt, new Date(after.at)),
              and(eq(ev.occurredAt, new Date(after.at)), gt(ev.id, after.id)),
            ),
      ),
    )
    .orderBy(asc(ev.occurredAt), asc(ev.id))
    .limit(ATTENDANCE_PAGE_SIZE + 1);
  const shown = rows.slice(0, ATTENDANCE_PAGE_SIZE);
  const [people, names, own] = [
    await peopleOf(
      ctx.tx,
      shown.map((r) => r.employeeId),
    ),
    await siteNames(
      ctx.tx,
      shown.map((r) => r.attendanceSiteId),
    ),
    await ownRecords(ctx),
  ];
  const seesSelfie = hasGrant(ctx.principal.permissions, 'hr.attendance.manage', 'all');
  const last = shown.at(-1);
  return {
    rows: shown.map((r) => {
      const person = people.get(r.employeeId);
      return {
        id: r.id,
        employeeId: r.employeeId,
        employeeName: person?.name ?? '',
        type: r.type as AttendanceEventType,
        occurredAt: r.occurredAt.toISOString(),
        placeName: r.attendanceSiteId === null ? null : (names.get(r.attendanceSiteId) ?? null),
        atSite: r.projectId !== null,
        noJobSite: r.projectId !== null && r.customerSiteId === null,
        distanceM: r.distanceM,
        accuracyM: r.accuracyM,
        canDecide: decides(ctx, own, person),
        selfieFileId: seesSelfie ? r.selfieFileId : null,
      };
    }),
    nextCursor:
      rows.length > ATTENDANCE_PAGE_SIZE && last !== undefined
        ? encodeCursor({ at: last.occurredAt.toISOString(), id: last.id })
        : null,
  };
}

/**
 * Requests to correct a day: those waiting in a company, oldest day first, for a decider (each
 * marked whether the caller may decide it); or the caller's own, newest day first.
 */
export async function listRegularisations(
  ctx: QueryContext,
  rawInput: unknown,
): Promise<RegularisationListDto> {
  const input = parseQueryInput(ListRegularisationsInput, rawInput, 'hr.regularisations');
  const r = schema.regularisations;
  const own = await ownRecords(ctx);
  const after = input.cursor === null ? null : decodeCursor(DayCursor, input.cursor);
  let where: SQL | undefined;
  let order: SQL[];
  if (input.view === 'mine') {
    if (own.length === 0) return { rows: [], nextCursor: null };
    where = and(
      inArray(
        r.employeeId,
        own.map((o) => o.id),
      ),
      after === null
        ? undefined
        : or(lt(r.onDate, after.date), and(eq(r.onDate, after.date), lt(r.id, after.id))),
    );
    order = [desc(r.onDate), desc(r.id)];
  } else {
    const entityId = input.entityId ?? 0;
    assertCompany(ctx, entityId);
    const team = await teamOnly(ctx, entityId);
    if (team?.length === 0) return { rows: [], nextCursor: null };
    where = and(
      eq(r.entityId, entityId),
      eq(r.state, 'requested'),
      team === undefined ? undefined : inArray(r.employeeId, team),
      after === null
        ? undefined
        : or(gt(r.onDate, after.date), and(eq(r.onDate, after.date), gt(r.id, after.id))),
    );
    order = [asc(r.onDate), asc(r.id)];
  }
  const rows = await ctx.tx
    .select()
    .from(r)
    .where(where)
    .orderBy(...order)
    .limit(ATTENDANCE_PAGE_SIZE + 1);
  const shown = rows.slice(0, ATTENDANCE_PAGE_SIZE);
  const people = await peopleOf(
    ctx.tx,
    shown.map((x) => x.employeeId),
  );
  const last = shown.at(-1);
  return {
    rows: shown.map((x) => {
      const person = people.get(x.employeeId);
      const askedByMe = x.requestedBy === ctx.principal.id;
      return {
        id: x.id,
        entityId: x.entityId,
        employeeId: x.employeeId,
        onDate: x.onDate,
        checkInAt: x.checkInAt?.toISOString() ?? null,
        checkOutAt: x.checkOutAt?.toISOString() ?? null,
        reason: x.reason,
        state: x.state as RegularisationState,
        requestedAt: x.createdAt.toISOString(),
        decidedAt: x.decidedAt?.toISOString() ?? null,
        decisionNote: x.decisionNote,
        employeeName: person?.name ?? '',
        askedByMe,
        canDecide: x.state === 'requested' && !askedByMe && decides(ctx, own, person),
      };
    }),
    nextCursor:
      rows.length > ATTENDANCE_PAGE_SIZE && last !== undefined
        ? encodeCursor({ date: last.onDate, id: last.id })
        : null,
  };
}

/** HR › Offices: a company's offices and hubs, those in use first, by name. */
export async function listAttendanceSites(
  ctx: QueryContext,
  rawInput: unknown,
): Promise<AttendanceSiteListDto> {
  const input = parseQueryInput(ListAttendanceSitesInput, rawInput, 'hr.attendance.sites');
  assertCompany(ctx, input.entityId);
  const s = schema.attendanceSites;
  const rows = await ctx.tx
    .select()
    .from(s)
    .where(eq(s.entityId, input.entityId))
    .orderBy(sql`${s.archivedAt} is not null`, sql`lower(${s.name})`, asc(s.id));
  return {
    sites: rows.map((row) => ({
      id: row.id,
      entityId: row.entityId,
      name: row.name,
      kind: row.kind as AttendanceSiteKind,
      lat: Number(row.lat),
      lng: Number(row.lng),
      radiusM: row.radiusM,
      archivedAt: row.archivedAt?.toISOString() ?? null,
    })),
  };
}
