import {
  HOME_AWAY_NAMES,
  HomeAttendanceToDecideDto,
  HomeLeaveAskedDto,
  HomeNotInInput,
  HomePersonRoleDto,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { approvedAway, othersAway } from '../../hr/leave-away';
import { listAttendanceToDecide } from '../hr/attendance-to-decide';
import { parseQueryInput } from '../parse-input';
import { homeLeaveToDecide } from './answers';
import { areaPage, areaWaiting } from './area-list';
import { byId, oneCompany, type HomeCtx } from './waiting';

// HR's part of the homes of the work (docs/runs/phase7/vs-home-work.md, point 18): each person who
// waits for an answer. The day's people are `homePeople()`. Why somebody is or will be away, the
// kind of leave and its note, is never read here, only that they are away.

/**
 * The leave to decide with what an approver weighs beside each request shown: the days it takes,
 * what the person has left of it, and who else of the company is away then, of those whose leave the
 * reader reads (row security: HR everyone's, a team lead their people's).
 */
export async function homeLeaveAsked(
  ctx: HomeCtx,
  rawInput: unknown = {},
): Promise<HomeLeaveAskedDto> {
  const waiting = await homeLeaveToDecide(ctx, rawInput);
  const asked = waiting.rows.flatMap(({ id, from, to }) =>
    from === null || to === null ? [] : [{ id, from, to }],
  );
  const facts = await byId<{ id: string; employee_id: string; days: string; left: string }>(
    ctx,
    asked.map((r) => r.id),
    (list) => sql`
      select r.id, r.employee_id, r.days::text as days,
             (select coalesce(sum(b.days), 0) from leave_balances b
               where b.employee_id = r.employee_id and b.leave_type_id = r.leave_type_id)::text
               as left
        from leave_requests r where r.id = any(${list})`,
  );
  // Calendar dates written `YYYY-MM-DD` sort as text.
  const first = asked.map((r) => r.from).sort()[0];
  const last = asked
    .map((r) => r.to)
    .sort()
    .at(-1);
  const away =
    first === undefined || last === undefined
      ? []
      : await approvedAway(ctx.tx, [waiting.entityId], first, last);
  return HomeLeaveAskedDto.parse({
    waiting,
    beside: asked.flatMap((r) => {
      const fact = facts.get(r.id);
      if (fact === undefined) return [];
      const others = othersAway(
        {
          entityId: waiting.entityId,
          employeeId: fact.employee_id,
          fromDate: r.from,
          toDate: r.to,
        },
        away,
      );
      return [
        {
          id: r.id,
          days: Number(fact.days),
          left: Number(fact.left),
          away: { count: others.length, names: others.slice(0, HOME_AWAY_NAMES) },
        },
      ];
    }),
  });
}

/**
 * The check-ins to look at and the days to correct that are the reader's to decide, the oldest day
 * first: one queue with one count, as Attendance › To decide has it. Why somebody asks for a
 * correction stands on its own page.
 */
export async function homeAttendanceToDecide(
  ctx: HomeCtx,
  rawInput: unknown = {},
): Promise<HomeAttendanceToDecideDto> {
  const page = areaPage(rawInput, 'home.attendance_to_decide');
  const entityId = oneCompany(ctx);
  const { counts, rows, nextCursor } = await listAttendanceToDecide(ctx, { entityId, ...page });
  return HomeAttendanceToDecideDto.parse({
    ...areaWaiting('attendance_to_decide', entityId, {
      count: counts.checkIns + counts.corrections,
      rows: rows.map((r) => ({
        id: r.id,
        at: r.kind === 'check_in' ? r.occurredAt : r.requestedAt,
        name: r.employeeName,
        from: r.day,
        to: r.day,
        decision: r.kind,
      })),
      next: nextCursor,
    }),
    ...counts,
  });
}

/**
 * The role each of these people holds in the company (`hr.attendance.read` for it), for the table
 * of who is not in yet. A person on the staff who does not sign in is not in the answer; one who
 * signs in and has no role in this company, as a person of another company has, answers null.
 */
export async function homeRolesOf(ctx: HomeCtx, rawInput: unknown): Promise<HomePersonRoleDto[]> {
  const { employeeIds } = parseQueryInput(HomeNotInInput, rawInput, 'home.roles_of');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'hr.attendance.read', 'entity');
  const rows = await byId<{ id: string; role_key: string | null }>(
    ctx,
    [...new Set(employeeIds)],
    (list) => sql`
      select e.id, r.key as role_key
        from employees e
        left join user_entity_roles u on u.user_id = e.user_id and u.entity_id = e.entity_id
        left join roles r on r.id = u.role_id
       where e.entity_id = ${entityId} and e.user_id is not null and e.id = any(${list})`,
  );
  return [...rows.values()].map((r) =>
    HomePersonRoleDto.parse({ employeeId: r.id, roleKey: r.role_key }),
  );
}
