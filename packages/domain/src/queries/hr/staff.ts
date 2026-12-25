import {
  DomainError,
  hasGrant,
  ListStaffInput,
  PersonFiguresDto,
  ReadPersonFiguresInput,
  STAFF_MISSING,
  StaffPageDto,
  type AttendancePresence,
  type StaffMissing,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import { attendancePresence, attendanceTotals, workingDaysIn } from '../../hr/attendance-day';
import { attendancePerson, loadAttendanceDays } from '../../hr/attendance-load';
import { peopleOf } from '../../hr/attendance-people';
import { istCalendarDate } from '../../numbering/financial-year';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { containsPattern } from '../search-text';
import { monthSpan } from './attendance';
import { newestIncentives } from './incentives';

/**
 * Staff (docs/runs/phase7/vs-people.md point 18): the people the caller reads, in the request's
 * companies, and what one person's page shows beside their record. Row security decides whose
 * record is read. What a record lacks is for HR and the Executive, who settle it; where a person is
 * today for whoever reads attendance; their incentives for a reader of their statement. A figure
 * its reader may not have is left out of the answer, never nought.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const settlesStaff = (ctx: Ctx) => hasGrant(ctx.principal.permissions, 'hr.employee.write', 'all');

/**
 * What the record of `e` lacks. An Executive of its company needs no manager. Leave is given by a
 * grant or by a correction upwards; days given back are the person's own.
 */
const LACKS: Record<StaffMissing, SQL> = {
  shift: sql`e.shift_id is null`,
  manager: sql`e.manager_id is null
               and not exists (select 1 from user_entity_roles u join roles r on r.id = u.role_id
                                where u.user_id = e.user_id and u.entity_id = e.entity_id
                                  and r.key = 'executive')`,
  leave: sql`not exists (select 1 from leave_balances b
                          where b.employee_id = e.id and b.kind in ('grant', 'adjust')
                            and b.days > 0)`,
};

/** The names of what is lacking as an array, in STAFF_MISSING's order. */
const lackingArray = sql`array_remove(array[${sql.join(
  STAFF_MISSING.map((m) => sql`case when ${LACKS[m]} then ${m}::text end`),
  sql`, `,
)}], null)`;

const NameCursor = z.object({ name: z.string(), id: z.uuid() }).strict();

interface StaffRow {
  id: string;
  entityId: number;
  name: string;
  sortName: string;
  office: string | null;
  managerName: string | null;
  shiftName: string | null;
  joinedOn: string;
  leftOn: string | null;
  signsIn: boolean;
  missing: StaffMissing[] | null;
}

interface StaffCounts {
  here: number;
  left: number;
  any: number | null;
  shift: number | null;
  manager: number | null;
  leave: number | null;
}

/** The SQL of a page of Staff with its counts, one pass over the people found for both. */
function staffPageSql(ctx: Ctx, input: z.output<typeof ListStaffInput>): SQL {
  const settles = settlesStaff(ctx);
  const search = input.q === undefined ? sql`true` : sql`e.name ilike ${containsPattern(input.q)}`;
  const inView: Record<typeof input.view, SQL> = {
    here: sql`f.active`,
    left: sql`not f.active`,
    missing:
      input.lacks === undefined
        ? sql`cardinality(f.missing) > 0`
        : sql`${input.lacks} = any (f.missing)`,
  };
  const c = input.cursor === undefined ? undefined : decodeCursor(NameCursor, input.cursor);
  const after = c === undefined ? sql`` : sql`and (f.sort_name, f.id) > (${c.name}, ${c.id}::uuid)`;
  const count = (where: SQL) =>
    settles ? sql`count(*) filter (where ${where})::int` : sql`null::int`;
  // The caller's own row names its manager through the definer: that record is not theirs to read.
  return sql`
    with found as (
      select e.id, e.entity_id, e.name, lower(e.name) as sort_name, e.office, e.manager_id,
             e.user_id, e.shift_id, e.joined_on, e.left_on, app.on_staff(e.left_on) as active,
             ${settles ? sql`case when app.on_staff(e.left_on) then ${lackingArray} end` : sql`null::text[]`}
               as missing
        from employees e
       where ${search}
         and ${input.entityId === undefined ? sql`true` : sql`e.entity_id = ${input.entityId}`}),
    page as (
      select f.* from found f
       where ${inView[input.view]} ${after}
       order by f.sort_name, f.id
       limit ${input.limit + 1}),
    shown as (
      select p.sort_name, p.id, jsonb_build_object(
               'id', p.id, 'entityId', p.entity_id, 'name', p.name, 'sortName', p.sort_name,
               'office', p.office, 'shiftName', s.name,
               'joinedOn', p.joined_on, 'leftOn', p.left_on, 'signsIn', p.user_id is not null,
               'managerName', coalesce(m.name, case when p.user_id = app.user_id()
                                                    then app.hr_own_manager_name(p.id) end),
               'missing', to_jsonb(p.missing)) as row
        from page p
        left join employees m on m.id = p.manager_id
        left join shifts s on s.id = p.shift_id)
    select jsonb_build_object(
             'here', count(*) filter (where f.active), 'left', count(*) filter (where not f.active),
             'any', ${count(sql`cardinality(f.missing) > 0`)},
             ${sql.join(
               STAFF_MISSING.map((m) => sql`${m}::text, ${count(sql`${m} = any (f.missing)`)}`),
               sql`, `,
             )}) as counts,
           (select coalesce(jsonb_agg(x.row order by x.sort_name, x.id), '[]'::jsonb)
              from shown x) as rows
      from found f`;
}

/**
 * Staff's three tabs: something missing, working here, left; by name, with each tab's count under
 * the search. The counts and the page are of one moment. `at` is the clock.
 */
export async function listStaff(
  ctx: Ctx,
  rawInput: unknown,
  at: Date = new Date(),
): Promise<StaffPageDto> {
  const input = parseQueryInput(ListStaffInput, rawInput, 'hr.staff.list');
  if (input.entityId !== undefined && !ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'company outside the request scope', {
      reason: 'config_company_scope',
    });
  }
  if (input.view === 'missing') checkPermission(ctx.principal, 'hr.employee.write', 'all');
  const [found] = (await ctx.tx.execute(staffPageSql(ctx, input))) as unknown as {
    counts: StaffCounts;
    rows: StaffRow[];
  }[];
  if (found === undefined) throw new DomainError('internal', 'the staff was not read');
  const page = found.rows.slice(0, input.limit);
  const today = await presenceToday(ctx, page, at);
  const last = page.at(-1);
  const { here, left, any, shift, manager, leave } = found.counts;
  return StaffPageDto.parse({
    counts: {
      here,
      left,
      ...(any === null ? {} : { missing: { any, shift, manager, leave } }),
    },
    rows: page.map(({ missing, ...row }) => {
      const presence = today.get(row.id);
      return {
        id: row.id,
        entityId: row.entityId,
        name: row.name,
        office: row.office,
        managerName: row.managerName,
        shiftName: row.shiftName,
        joinedOn: row.joinedOn,
        leftOn: row.leftOn,
        signsIn: row.signsIn,
        ...(missing === null ? {} : { missing }),
        ...(presence === undefined ? {} : { today: presence }),
      };
    }),
    nextCursor:
      found.rows.length > input.limit && last !== undefined
        ? encodeCursor({ name: last.sortName, id: last.id })
        : null,
  });
}

/**
 * Where these people are today in India, for a reader of attendance and only of the people that
 * grant covers: it is held apart from the right to read the record, and check-ins the caller may
 * not read would show as nobody having come in.
 */
async function presenceToday(
  ctx: Ctx,
  rows: readonly StaffRow[],
  at: Date,
): Promise<Map<string, AttendancePresence>> {
  if (!hasGrant(ctx.principal.permissions, 'hr.attendance.read', 'team')) return new Map();
  const date = istCalendarDate(at);
  const covered = await peopleOf(
    ctx.tx,
    rows.map((r) => r.id),
  );
  const { days } = await loadAttendanceDays(ctx.tx, [...covered.values()], date, date, at);
  return new Map(
    [...days].flatMap(([id, [day]]) => {
      const presence = day === undefined ? null : attendancePresence(day);
      return presence === null ? [] : [[id, presence] as const];
    }),
  );
}

/**
 * What one person's page shows beside `getEmployee`: what the record lacks, the month at work (this
 * month in India unless another is named) and the newest closed month's incentives, each only for
 * who may read it. A person the caller does not read is not there.
 */
export async function readPersonFigures(
  ctx: Ctx,
  rawInput: unknown,
  at: Date = new Date(),
): Promise<PersonFiguresDto> {
  const input = parseQueryInput(ReadPersonFiguresInput, rawInput, 'hr.staff.figures');
  const grants = ctx.principal.permissions;
  const [person] = (await ctx.tx.execute(sql`
    select e.entity_id as "entityId", e.user_id as "userId",
           case when app.on_staff(e.left_on) then to_jsonb(${lackingArray}) end as missing
      from employees e
     where e.id = ${input.employeeId}::uuid`)) as unknown as {
    entityId: number;
    userId: string | null;
    missing: StaffMissing[] | null;
  }[];
  if (person === undefined) {
    throw new DomainError('not_found', `employee ${input.employeeId} is not readable`, {
      reason: 'employee_missing',
    });
  }
  const own = person.userId === ctx.principal.id;
  const month = input.month ?? istCalendarDate(at).slice(0, 7);
  // Answers only a person the caller's attendance grant covers, or the caller themselves.
  const atWork = await attendancePerson(ctx.tx, input.employeeId);
  const { from, to } = monthSpan(month);
  const days =
    atWork === undefined
      ? undefined
      : (await loadAttendanceDays(ctx.tx, [atWork], from, to, at)).days.get(atWork.id);
  const readsStatement =
    hasGrant(grants, 'hr.incentive.manage', 'all') ||
    hasGrant(grants, 'hr.incentive.read', 'all') ||
    (own && hasGrant(grants, 'hr.incentive.read', 'own'));
  return PersonFiguresDto.parse({
    ...(settlesStaff(ctx) && person.missing !== null ? { missing: person.missing } : {}),
    ...(days === undefined
      ? {}
      : { attendance: { month, totals: attendanceTotals(days), ...workingDaysIn(days) } }),
    ...(readsStatement
      ? {
          incentives:
            person.userId === null
              ? null
              : await newestIncentives(ctx.tx, person.entityId, person.userId),
        }
      : {}),
  });
}
