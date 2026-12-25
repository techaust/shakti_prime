import {
  EmployeeLeavingDto,
  EmployeeLeavingInput,
  hasGrant,
  LEFT_SIGN_INS_LIMIT,
  LeftSignInsDto,
  NightClosedDto,
  PersonStandingDto,
  PersonStandingInput,
  DomainError,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { checkPermission } from '../../command/run-command';
import { leftSignInsDay, leftSignInsRecordedBefore, nightClosedSince } from '../../hr/leaving';
import { parseQueryInput } from '../parse-input';
import { canChangeAccess } from '../admin/user-dto';

type QueryContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

interface LeftRow {
  user_id: string;
  name: string;
  on_staff_elsewhere: boolean;
  taken_off: boolean;
  can_change_access: boolean;
  companies: {
    entityId: number;
    roleKey: string;
    employeeId: string | null;
    leftOn: string | null;
  }[];
}

/** The list as SQL, exported so its plan is explained on the very statement the screens run. */
export function leftSignInsSql(day: string, recordedBefore: string | null, limit: number): SQL {
  const u = schema.users;
  return sql`
    select ${u.id} as user_id, ${u.name} as name, l.on_staff_elsewhere, l.taken_off, l.companies,
           ${canChangeAccess} as can_change_access
      from (select w.user_id, bool_or(w.on_staff_elsewhere) as on_staff_elsewhere,
                   bool_and(w.taken_off) as taken_off, min(w.left_on) as first_day,
                   jsonb_agg(jsonb_build_object('entityId', w.entity_id, 'roleKey', ro.key,
                                                'employeeId', w.employee_id, 'leftOn', w.left_on)
                             order by w.left_on nulls last, w.entity_id) as companies
              from app.left_sign_ins(${day}::date, ${recordedBefore}::timestamptz) w
              join user_entity_roles r on r.user_id = w.user_id and r.entity_id = w.entity_id
              join roles ro on ro.id = r.role_id
             group by w.user_id) l
      join ${u} on ${u.id} = l.user_id
     order by l.first_day nulls last, lower(${u.name}), ${u.id}
     limit ${limit}`;
}

/**
 * The people who left and can still sign in to a company of the request (`admin.users.write` at
 * group scope, as whoever may close a sign-in): what waits for the Executives on Home and in
 * People, the longest gone first, each with the roles they still hold and where. Read from the
 * staff lists and the sign-ins as they stand, so a person goes from it whatever closed their
 * sign-in or took their roles away, or when they are back on the staff list, and comes back to it
 * if their sign-in is opened again.
 */
export async function listLeftSignIns(
  ctx: QueryContext,
  now: Date = new Date(),
): Promise<LeftSignInsDto> {
  checkPermission(ctx.principal, 'admin.users.write', 'all');
  const rows = (await ctx.tx.execute(
    leftSignInsSql(leftSignInsDay(now), leftSignInsRecordedBefore(now), LEFT_SIGN_INS_LIMIT + 1),
  )) as unknown as LeftRow[];
  return LeftSignInsDto.parse({
    people: rows.slice(0, LEFT_SIGN_INS_LIMIT).map((r) => ({
      userId: r.user_id,
      name: r.name,
      companies: r.companies,
      onStaffElsewhere: r.on_staff_elsewhere,
      takenOff: r.taken_off,
      canChangeAccess: r.can_change_access,
    })),
    more: rows.length > LEFT_SIGN_INS_LIMIT,
  });
}

/**
 * What HR's question before *Mark as left* says of the person's sign-in (`hr.employee.write`, as the
 * command): none linked, closed, or open, and whether there is an Executive to close it. A person
 * HR may not read is answered as one who is not there.
 */
export async function readEmployeeLeaving(
  ctx: QueryContext,
  rawInput: unknown,
): Promise<EmployeeLeavingDto> {
  const input = parseQueryInput(EmployeeLeavingInput, rawInput, 'hr.employee.leaving');
  checkPermission(ctx.principal, 'hr.employee.write', 'all');
  const [row] = (await ctx.tx.execute(
    sql`select sign_in as "signIn", someone_told as "someoneTold"
          from app.employee_leaving(${input.id}::uuid)`,
  )) as unknown as { signIn: string; someoneTold: boolean }[];
  if (row === undefined) {
    throw new DomainError('not_found', `employee ${input.id} is not readable`, {
      reason: 'employee_missing',
    });
  }
  return EmployeeLeavingDto.parse({ signIn: row.signIn, someoneTold: row.someoneTold });
}

/** The two rights that let a reader see who left: the Executives' and HR's. */
function checkLeavingReader(ctx: QueryContext): void {
  if (!hasGrant(ctx.principal.permissions, 'hr.employee.write', 'all')) {
    checkPermission(ctx.principal, 'admin.users.write', 'all');
  }
}

/**
 * Whose sign-in the night closed because they left, for the Executives and HR, so a slip on the
 * staff list is seen before the person rings (`app.night_closed_sign_ins()`): for seven days, or
 * until the person is back on a list and can sign in again. Empty while the Executives are only told.
 */
export async function listNightClosed(
  ctx: QueryContext,
  now: Date = new Date(),
): Promise<NightClosedDto[]> {
  checkLeavingReader(ctx);
  const rows = (await ctx.tx.execute(
    sql`select entity_id as "entityId", user_id as "userId", name, employee_id as "employeeId",
               back_on_staff as "backOnStaff", still_closed as "stillClosed"
          from app.night_closed_sign_ins(${nightClosedSince(now)}::timestamptz)`,
  )) as unknown as Record<string, unknown>[];
  return rows.map((r) => NightClosedDto.parse({ ...r }));
}

/**
 * What still stands in a person's name in the companies of the request, for whoever lets them go
 * (HR or an Executive): each part read by the reader's own rights, and null where those do not show
 * all of it, so a smaller number never passes for the whole.
 */
export async function readPersonStanding(
  ctx: QueryContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<PersonStandingDto> {
  const { userId } = parseQueryInput(PersonStandingInput, rawInput, 'hr.person.standing');
  checkLeavingReader(ctx);
  const may = (key: Parameters<typeof hasGrant>[1], scope: Parameters<typeof hasGrant>[2]) =>
    hasGrant(ctx.principal.permissions, key, scope);
  const entities = [...ctx.entityIds];

  const count = async (table: PgTable, entityId: SQL, where: SQL | undefined) =>
    ctx.tx
      .select({ entityId: sql<number>`${entityId}`, count: sql<number>`count(*)::int` })
      .from(table)
      .where(where)
      .groupBy(entityId)
      .orderBy(entityId);

  const o = schema.opportunities;
  const s = schema.scheduleSlots;
  const m = schema.crewMembers;
  const e = schema.employees;
  /** Asked by somebody who works under the person, by the manager on their staff record. */
  const underThem = (employeeId: SQL, entityId: SQL) => sql`exists (
    select 1 from ${e} asked
      join ${e} boss on boss.id = asked.manager_id and boss.entity_id = asked.entity_id
     where asked.id = ${employeeId} and asked.entity_id = ${entityId}
       and boss.user_id = ${userId}::uuid)`;
  const l = schema.leaveRequests;
  const g = schema.regularisations;
  const c = schema.expenseClaims;
  const p = schema.projects;
  const pa = schema.projectAssignments;
  const w = schema.whatsappThreads;

  return PersonStandingDto.parse({
    openLeads: may('crm.lead.read', 'entity')
      ? await count(
          o,
          sql`${o.entityId}`,
          and(
            inArray(o.entityId, entities),
            eq(o.ownerId, userId),
            inArray(o.state, ['open', 'nurture']),
            isNull(o.archivedAt),
          ),
        )
      : null,
    visits: may('projects.read', 'entity')
      ? await count(
          s,
          sql`${s.entityId}`,
          and(
            inArray(s.entityId, entities),
            inArray(s.state, ['proposed', 'confirmed']),
            sql`${s.startsAt} > ${now.toISOString()}::timestamptz`,
            or(
              eq(s.engineerId, userId),
              inArray(
                s.crewId,
                ctx.tx.select({ id: m.crewId }).from(m).where(eq(m.personId, userId)),
              ),
            ),
          ),
        )
      : null,
    projects: may('projects.read', 'entity')
      ? await count(
          p,
          sql`${p.entityId}`,
          and(
            inArray(p.entityId, entities),
            eq(p.state, 'active'),
            or(
              eq(p.ownerId, userId),
              inArray(
                p.id,
                ctx.tx.select({ id: pa.projectId }).from(pa).where(eq(pa.personId, userId)),
              ),
            ),
          ),
        )
      : null,
    // A chat is read with its customer, so both rights are needed.
    chats:
      may('messaging.send', 'entity') && may('crm.account.read', 'entity')
        ? await count(
            w,
            sql`${w.entityId}`,
            and(inArray(w.entityId, entities), eq(w.assigneeId, userId), eq(w.needsReply, true)),
          )
        : null,
    leaveToDecide:
      may('hr.employee.write', 'all') || may('hr.leave.approve', 'entity')
        ? await count(
            l,
            sql`${l.entityId}`,
            and(
              inArray(l.entityId, entities),
              eq(l.state, 'requested'),
              underThem(sql`${l.employeeId}`, sql`${l.entityId}`),
            ),
          )
        : null,
    correctionsToDecide: may('hr.attendance.manage', 'all')
      ? await count(
          g,
          sql`${g.entityId}`,
          and(
            inArray(g.entityId, entities),
            eq(g.state, 'requested'),
            underThem(sql`${g.employeeId}`, sql`${g.entityId}`),
          ),
        )
      : null,
    // The staff records show whom a claim's person works under, so both rights are needed.
    claimsToDecide:
      may('finance.expense.approve', 'entity') && may('hr.employee.write', 'all')
        ? await count(
            c,
            sql`${c.entityId}`,
            and(
              inArray(c.entityId, entities),
              eq(c.state, 'submitted'),
              underThem(sql`${c.employeeId}`, sql`${c.entityId}`),
            ),
          )
        : null,
    teams: may('admin.users.write', 'all')
      ? ((await ctx.tx.execute(ledAloneSql(userId, entities))) as unknown as object[]).map((r) => ({
          ...r,
        }))
      : null,
  });
}

/** The live teams the person leads where nobody else who can sign in leads them. */
function ledAloneSql(userId: string, entityIds: readonly number[]): SQL {
  return sql`
    select t.id as "teamId", r.entity_id as "entityId", t.name
      from user_entity_roles r
      join roles ro on ro.id = r.role_id and ro.key = 'sales_team_lead'
      join teams t on t.id = r.team_id and t.archived_at is null
     where r.user_id = ${userId}::uuid
       and r.entity_id = any (${`{${entityIds.join(',')}}`}::int[])
       and not exists (select 1
                         from user_entity_roles x
                         join roles xr on xr.id = x.role_id and xr.key = 'sales_team_lead'
                         join users u on u.id = x.user_id and u.status = 'active'
                        where x.team_id = t.id and x.user_id <> r.user_id)
     order by r.entity_id, lower(t.name), t.id`;
}
