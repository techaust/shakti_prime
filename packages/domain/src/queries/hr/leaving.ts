import {
  EmployeeSignInDto,
  EmployeeSignInInput,
  LEFT_SIGN_INS_LIMIT,
  LeftSignInsDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { eq, isNotNull, sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { leftSignInsDay } from '../../hr/leaving';
import { parseQueryInput } from '../parse-input';
import { canChangeAccess } from '../admin/user-dto';

type QueryContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

interface LeftRow {
  user_id: string;
  name: string;
  on_staff_elsewhere: boolean;
  last_executive: boolean;
  can_change_access: boolean;
  roles: { entityId: number; roleKey: string }[];
  companies: { entityId: number | null; employeeId: string; leftOn: string }[];
}

/** The list as SQL, exported so its plan is explained on the very statement the screens run. */
export function leftSignInsSql(day: string, limit: number): SQL {
  const u = schema.users;
  return sql`
    select ${u.id} as user_id, ${u.name} as name, l.on_staff_elsewhere, l.last_executive, l.companies,
           ${canChangeAccess} as can_change_access,
           (select coalesce(jsonb_agg(jsonb_build_object('entityId', r.entity_id, 'roleKey', ro.key)
                                      order by r.entity_id), '[]'::jsonb)
              from user_entity_roles r
              join roles ro on ro.id = r.role_id
             where r.user_id = ${u.id}) as roles
      from (select user_id, bool_or(on_staff_elsewhere) as on_staff_elsewhere,
                   bool_or(last_executive) as last_executive,
                   min(left_on) as first_day,
                   jsonb_agg(jsonb_build_object('entityId', entity_id, 'employeeId', employee_id,
                                                'leftOn', left_on)
                             order by left_on, entity_id) as companies
              from app.left_sign_ins(${day}::date)
             group by user_id) l
      join ${u} on ${u.id} = l.user_id
     order by l.first_day, lower(${u.name}), ${u.id}
     limit ${limit}`;
}

/**
 * The people who left a company of the request and can still sign in (`admin.users.write` at group
 * scope, as whoever may close a sign-in): what waits for the Executives on Home and Team members,
 * the longest gone first. Whoever is on no staff list any more has left, whatever roles they still
 * hold, and stays here until the sign-in is closed; whoever another company still has on its staff
 * list stays until their role in the company they left is taken away. Read from the staff lists and
 * the sign-ins as they stand, so a person goes from it whatever closed it, or when they are back on
 * the staff list, and comes back to it if their sign-in is opened again.
 */
export async function listLeftSignIns(
  ctx: QueryContext,
  now: Date = new Date(),
): Promise<LeftSignInsDto> {
  checkPermission(ctx.principal, 'admin.users.write', 'all');
  const rows = (await ctx.tx.execute(
    leftSignInsSql(leftSignInsDay(now), LEFT_SIGN_INS_LIMIT + 1),
  )) as unknown as LeftRow[];
  return LeftSignInsDto.parse({
    people: rows.slice(0, LEFT_SIGN_INS_LIMIT).map((r) => ({
      userId: r.user_id,
      name: r.name,
      companies: r.companies,
      onStaffElsewhere: r.on_staff_elsewhere,
      roles: r.roles,
      lastExecutive: r.last_executive,
      canChangeAccess: r.can_change_access,
    })),
    more: rows.length > LEFT_SIGN_INS_LIMIT,
  });
}

/**
 * Whether a person on the staff list can still sign in once they are marked as left, which HR's
 * question before *Mark as left* says (`hr.employee.write`, as the command). A person HR may not
 * read, or with no open sign-in, answers no; `linked` says whether the record names a sign-in at all.
 */
export async function readEmployeeSignIn(
  ctx: QueryContext,
  rawInput: unknown,
): Promise<EmployeeSignInDto> {
  const input = parseQueryInput(EmployeeSignInInput, rawInput, 'hr.employee.sign_in');
  checkPermission(ctx.principal, 'hr.employee.write', 'all');
  const [row] = await ctx.tx
    .select({
      linked: isNotNull(schema.employees.userId),
      canSignIn: sql<boolean>`app.employee_can_sign_in(${schema.employees.id})`,
    })
    .from(schema.employees)
    .where(eq(schema.employees.id, input.id))
    .limit(1);
  return EmployeeSignInDto.parse({
    linked: row?.linked ?? false,
    canSignIn: row?.canSignIn ?? false,
  });
}
