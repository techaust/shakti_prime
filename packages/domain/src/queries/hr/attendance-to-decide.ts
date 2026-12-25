import {
  AttendanceDecisionDto,
  AttendanceDecisionKindSchema,
  AttendanceToDecidePageDto,
  DomainError,
  hasGrant,
  IdSchema,
  ListAttendanceToDecideInput,
  ReadAttendanceDecisionInput,
  type AttendanceDayFiguresDto,
  type AttendanceDecisionKind,
  type AttendanceToDecideDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import { CHECK_IN_CLOCK_AHEAD_MS } from '../../commands/hr/attendance';
import { standingTimes, type AttendanceDay } from '../../hr/attendance-day';
import { loadAttendanceDays } from '../../hr/attendance-load';
import {
  assertCompany,
  ownRecords,
  peopleOf,
  siteNames,
  wholeRoster,
} from '../../hr/attendance-people';
import { checkInReviewCause } from '../../hr/geofence';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';

/**
 * Attendance › To decide (docs/runs/phase7/vs-people.md point 16): the check-ins to look at and the
 * requests to correct a day in one queue, and one of them alone. Only what the caller may decide,
 * by the rule of `hr.attendance.review` and `hr.regularisation.approve`: HR and the Executive for
 * anyone, anyone else only for the people they manage; never their own day, nor a request they
 * asked for themselves.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** An instant as text, to the microsecond, so a page starts exactly after the last one shown. */
const instant = (column: SQL) =>
  sql`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
const indiaDay = (column: SQL) => sql`(${column} at time zone 'Asia/Kolkata')::date`;

function requireDecider(ctx: Ctx, entityId: number): void {
  checkPermission(ctx.principal, 'hr.attendance.read', 'team');
  assertCompany(ctx, entityId);
}

const uuids = (ids: readonly string[]) => sql`${`{${ids.join(',')}}`}::uuid[]`;

/** Whether the caller decides for anyone on the staff, or only for the people they manage. */
const decidesForAnyone = (ctx: Ctx) =>
  hasGrant(ctx.principal.permissions, 'hr.attendance.manage', 'all');

/** The condition that the caller decides for the person of one row, by its employee's column. */
async function deciderRule(ctx: Ctx): Promise<(employeeId: SQL) => SQL> {
  const own = uuids((await ownRecords(ctx)).map((o) => o.id));
  return (employeeId) =>
    decidesForAnyone(ctx)
      ? sql`${employeeId} <> all (${own})`
      : sql`${employeeId} <> all (${own}) and app.attendance_manages(${employeeId})`;
}

/**
 * The same condition for a whole queue: the people managed are asked for once each, never once for
 * each check-in a company ever had to look at.
 */
async function queueRule(ctx: Ctx, entityId: number): Promise<(employeeId: SQL) => SQL> {
  const rule = await deciderRule(ctx);
  if (decidesForAnyone(ctx)) return rule;
  const roster = await wholeRoster(ctx.tx, entityId, null);
  const managed = (await ctx.tx.execute(sql`
    select p.id from unnest(${uuids(roster.map((p) => p.id))}) p(id)
     where ${rule(sql`p.id`)}`)) as unknown as { id: string }[];
  return (employeeId) => sql`${employeeId} = any (${uuids(managed.map((m) => m.id))})`;
}

/** Where a page ended: the day, then check-ins by time before corrections, then the row's id. */
const QueueCursor = z
  .object({
    day: z.iso.date(),
    kind: AttendanceDecisionKindSchema,
    at: z.iso.datetime({ precision: 6 }).nullable(),
    id: IdSchema,
  })
  .strict()
  .refine((c) => (c.kind === 'check_in') === (c.at !== null));

interface QueueRow {
  kind: AttendanceDecisionKind;
  day: string;
  /** The check-in's time to the microsecond; null for a correction. */
  at: string | null;
  id: string;
  employee_id: string;
  type: string | null;
  placed: boolean | null;
  distance_m: number | null;
  within_geofence: boolean | null;
  clock_ahead: boolean | null;
  no_job_site: boolean | null;
  attendance_site_id: string | null;
  at_site: boolean | null;
  accuracy_m: number | null;
  selfie_file_id: string | null;
  check_in_at: string | null;
  check_out_at: string | null;
  reason: string | null;
  requested_at: string | null;
}

/** The columns of a check-in (`ev`) and of a correction (`r`), in one order for the union. */
const checkInColumns = sql`
  'check_in'::text as kind, 0 as place, ${indiaDay(sql`ev.occurred_at`)} as day,
  ev.occurred_at as at, ev.id, ev.employee_id, ev.type, ev.lat is not null as placed,
  ev.distance_m, ev.within_geofence,
  ev.occurred_at > ev.created_at + ${`${String(CHECK_IN_CLOCK_AHEAD_MS)} milliseconds`}::interval
    as clock_ahead,
  ev.project_id is not null and ev.customer_site_id is null as no_job_site,
  ev.attendance_site_id, ev.project_id is not null as at_site, ev.accuracy_m, ev.selfie_file_id,
  null::timestamptz as check_in_at, null::timestamptz as check_out_at, null::text as reason,
  null::timestamptz as requested_at`;
const correctionColumns = sql`
  'correction'::text as kind, 1 as place, r.on_date as day, null::timestamptz as at, r.id,
  r.employee_id, null::text as type, null::boolean as placed, null::int as distance_m,
  null::boolean as within_geofence, null::boolean as clock_ahead, null::boolean as no_job_site,
  null::uuid as attendance_site_id, null::boolean as at_site, null::int as accuracy_m,
  null::uuid as selfie_file_id, r.check_in_at, r.check_out_at, r.reason,
  r.created_at as requested_at`;
const queueRowJson = sql`jsonb_build_object(
  'kind', q.kind, 'day', q.day, 'at', ${instant(sql`q.at`)}, 'id', q.id,
  'employee_id', q.employee_id, 'type', q.type, 'placed', q.placed, 'distance_m', q.distance_m,
  'within_geofence', q.within_geofence, 'clock_ahead', q.clock_ahead,
  'no_job_site', q.no_job_site,
  'attendance_site_id', q.attendance_site_id, 'at_site', q.at_site, 'accuracy_m', q.accuracy_m,
  'selfie_file_id', q.selfie_file_id, 'check_in_at', q.check_in_at,
  'check_out_at', q.check_out_at, 'reason', q.reason, 'requested_at', q.requested_at)`;

const iso = (value: string | null): string | null =>
  value === null ? null : new Date(value).toISOString();

type Accepted = Extract<AttendanceToDecideDto, { kind: 'correction' }>['accepted'];
const dayKey = (row: { employee_id: string; day: string }) => `${row.employee_id}/${row.day}`;

/** The times already accepted for the days of these corrections, by person and day. */
async function acceptedTimes(
  tx: Ctx['tx'],
  rows: readonly QueueRow[],
): Promise<ReadonlyMap<string, Accepted>> {
  const corrections = rows.filter((row) => row.kind === 'correction');
  if (corrections.length === 0) return new Map();
  const r = schema.regularisations;
  const approved = await tx
    .select({
      id: r.id,
      employeeId: r.employeeId,
      onDate: r.onDate,
      checkInAt: r.checkInAt,
      checkOutAt: r.checkOutAt,
      decidedAt: r.decidedAt,
    })
    .from(r)
    .where(
      and(
        inArray(r.employeeId, [...new Set(corrections.map((row) => row.employee_id))]),
        inArray(r.onDate, [...new Set(corrections.map((row) => row.day))]),
        eq(r.state, 'approved'),
      ),
    );
  return new Map(
    corrections.map((row) => {
      const stands = standingTimes(
        approved.flatMap((a) =>
          a.decidedAt !== null && a.employeeId === row.employee_id && a.onDate === row.day
            ? [{ ...a, decidedAt: a.decidedAt }]
            : [],
        ),
      );
      return [
        dayKey(row),
        stands === null
          ? null
          : {
              checkInAt: stands.checkInAt?.toISOString() ?? null,
              checkOutAt: stands.checkOutAt?.toISOString() ?? null,
            },
      ];
    }),
  );
}

function toDecideDto(
  row: QueueRow,
  employeeName: string,
  places: ReadonlyMap<string, string>,
  accepted: ReadonlyMap<string, Accepted>,
): AttendanceToDecideDto {
  const person = { id: row.id, employeeId: row.employee_id, employeeName, day: row.day };
  if (row.kind === 'correction') {
    return {
      kind: 'correction',
      ...person,
      checkInAt: iso(row.check_in_at),
      checkOutAt: iso(row.check_out_at),
      reason: row.reason ?? '',
      requestedAt: iso(row.requested_at) ?? '',
      accepted: accepted.get(dayKey(row)) ?? null,
    };
  }
  return {
    kind: 'check_in',
    ...person,
    type: row.type as Extract<AttendanceToDecideDto, { kind: 'check_in' }>['type'],
    occurredAt: iso(row.at) ?? '',
    cause: checkInReviewCause({
      placed: row.placed === true,
      noJobSite: row.no_job_site === true,
      distanceM: row.distance_m,
      withinGeofence: row.within_geofence === true,
      // At an office nothing but the fix marks one inside the radius for review.
      precise:
        row.at_site === true &&
        row.accuracy_m !== null &&
        row.accuracy_m <= WORKSHOP_DEFAULTS.attendance.geofenceMetres,
      clockAhead: row.clock_ahead === true,
    }),
    placeName:
      row.attendance_site_id === null ? null : (places.get(row.attendance_site_id) ?? null),
    atSite: row.at_site === true,
    distanceM: row.distance_m,
  };
}

/** The SQL of a page of the queue with its counts, one pass over what waits for both. */
async function queueSql(ctx: Ctx, entityId: number, limit: number, cursor?: string): Promise<SQL> {
  const c = cursor === undefined ? undefined : decodeCursor(QueueCursor, cursor);
  const decides = await queueRule(ctx, entityId);
  // A correction has no time of its own: it comes after its day's check-ins, by its id.
  const place = sql`q.day, q.place, coalesce(q.at, 'epoch'::timestamptz), q.id`;
  const after =
    c === undefined
      ? sql``
      : sql`where (${place}) > (${c.day}::date, ${c.kind === 'check_in' ? 0 : 1}::int,
                    coalesce(${c.at}::timestamptz, 'epoch'::timestamptz), ${c.id}::uuid)`;
  return sql`
    with check_ins as materialized (
      select ${checkInColumns} from attendance_events ev
       where ev.entity_id = ${entityId} and ev.needs_review and ${decides(sql`ev.employee_id`)}
         and not exists (select 1 from attendance_event_reviews rv where rv.event_id = ev.id)),
    corrections as materialized (
      select ${correctionColumns} from regularisations r
       where r.entity_id = ${entityId} and r.state = 'requested'
         and r.requested_by <> ${ctx.principal.id}::uuid and ${decides(sql`r.employee_id`)}),
    page as (
      select q.* from (select * from check_ins union all select * from corrections) q
       ${after} order by ${place} limit ${limit + 1})
    select (select count(*)::int from check_ins) as "checkIns",
           (select count(*)::int from corrections) as corrections,
           (select coalesce(jsonb_agg(${queueRowJson} order by ${place}), '[]'::jsonb)
              from page q) as rows`;
}

/**
 * One company's queue, the oldest day first; of a day, the check-ins by their time, then the
 * corrections. The counts and the page are of one moment. The order never changes, so a row
 * decided between two pages moves no other: each is shown once.
 */
export async function listAttendanceToDecide(
  ctx: Ctx,
  rawInput: unknown,
): Promise<AttendanceToDecidePageDto> {
  const input = parseQueryInput(
    ListAttendanceToDecideInput,
    rawInput,
    'hr.attendance.to_decide.list',
  );
  requireDecider(ctx, input.entityId);
  const [found] = (await ctx.tx.execute(
    await queueSql(ctx, input.entityId, input.limit, input.cursor),
  )) as unknown as { checkIns: number; corrections: number; rows: QueueRow[] }[];
  if (found === undefined) throw new DomainError('internal', 'the queue was not read');
  const page = found.rows.slice(0, input.limit);
  const people = await peopleOf(
    ctx.tx,
    page.map((r) => r.employee_id),
  );
  const places = await siteNames(
    ctx.tx,
    page.map((r) => r.attendance_site_id),
  );
  const accepted = await acceptedTimes(ctx.tx, page);
  const last = page.at(-1);
  return AttendanceToDecidePageDto.parse({
    counts: { checkIns: found.checkIns, corrections: found.corrections },
    rows: page.map((r) => toDecideDto(r, people.get(r.employee_id)?.name ?? '', places, accepted)),
    nextCursor:
      found.rows.length > input.limit && last !== undefined
        ? encodeCursor({ day: last.day, kind: last.kind, at: last.at, id: last.id })
        : null,
  });
}

/** What is not there to decide: missing, another company's, or not the caller's to decide. */
function missing(kind: AttendanceDecisionKind, id: string): never {
  throw new DomainError('not_found', `${kind} ${id} is not the caller's to decide`, {
    reason: kind === 'check_in' ? 'check_in_missing' : 'regularisation_missing',
  });
}

function figures(day: AttendanceDay | undefined): AttendanceDayFiguresDto {
  if (day === undefined) throw new DomainError('internal', 'the day was not classified');
  return {
    status: day.status,
    marks: day.marks,
    firstInAt: day.firstInAt?.toISOString() ?? null,
    lastOutAt: day.lastOutAt?.toISOString() ?? null,
    minutesWorked: day.minutesWorked,
  };
}

/**
 * One of the queue, alone: a check-in with how far from its place is allowed, and its photo for HR
 * and the Executive; or a correction with the day as it is and as it would be, both by the one
 * function that decides a day. One already decided is refused as the command refuses it.
 */
export async function readAttendanceDecision(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<AttendanceDecisionDto> {
  const input = parseQueryInput(
    ReadAttendanceDecisionInput,
    rawInput,
    'hr.attendance.to_decide.read',
  );
  requireDecider(ctx, input.entityId);
  const isCheckIn = input.kind === 'check_in';
  const decides = await deciderRule(ctx);
  const [found] = (await ctx.tx.execute(
    isCheckIn
      ? sql`
          select ${queueRowJson} as row, q.decided, s.radius_m
            from (select ${checkInColumns},
                         exists (select 1 from attendance_event_reviews rv
                                  where rv.event_id = ev.id) as decided
                    from attendance_events ev
                   where ev.id = ${input.id}::uuid and ev.entity_id = ${input.entityId}
                     and ev.needs_review and ${decides(sql`ev.employee_id`)}) q
            left join attendance_sites s on s.id = q.attendance_site_id`
      : sql`
          select ${queueRowJson} as row, q.decided, null::int as radius_m
            from (select ${correctionColumns}, r.state <> 'requested' as decided
                    from regularisations r
                   where r.id = ${input.id}::uuid and r.entity_id = ${input.entityId}
                     and r.requested_by <> ${ctx.principal.id}::uuid
                     and ${decides(sql`r.employee_id`)}) q`,
  )) as unknown as { row: QueueRow; decided: boolean; radius_m: number | null }[];
  if (found === undefined) return missing(input.kind, input.id);
  const { row } = found;
  if (found.decided) {
    throw new DomainError('conflict', `${input.kind} ${input.id} is already decided`, {
      reason: isCheckIn ? 'check_in_reviewed' : 'regularisation_transition_not_allowed',
    });
  }
  const person = (await peopleOf(ctx.tx, [row.employee_id])).get(row.employee_id);
  if (person === undefined) return missing(input.kind, input.id);
  const shown = toDecideDto(
    row,
    person.name,
    await siteNames(ctx.tx, [row.attendance_site_id]),
    await acceptedTimes(ctx.tx, [row]),
  );
  if (shown.kind === 'check_in') {
    return AttendanceDecisionDto.parse({
      ...shown,
      // A visit's site has no radius of its own; it is measured against the one for every site.
      allowedM:
        shown.distanceM === null
          ? null
          : shown.atSite
            ? WORKSHOP_DEFAULTS.attendance.geofenceMetres
            : found.radius_m,
      accuracyM: row.accuracy_m,
      ...(hasGrant(ctx.principal.permissions, 'hr.attendance.manage', 'all') &&
      row.selfie_file_id !== null
        ? { selfieFileId: row.selfie_file_id }
        : {}),
    });
  }
  const day = async (proposed: boolean) =>
    (
      await loadAttendanceDays(
        ctx.tx,
        [person],
        shown.day,
        shown.day,
        now,
        proposed
          ? {
              proposed: {
                id: shown.id,
                employeeId: person.id,
                onDate: shown.day,
                checkInAt: shown.checkInAt === null ? null : new Date(shown.checkInAt),
                checkOutAt: shown.checkOutAt === null ? null : new Date(shown.checkOutAt),
                decidedAt: now,
              },
            }
          : {},
      )
    ).days.get(person.id)?.[0];
  return AttendanceDecisionDto.parse({
    ...shown,
    before: figures(await day(false)),
    after: figures(await day(true)),
  });
}
