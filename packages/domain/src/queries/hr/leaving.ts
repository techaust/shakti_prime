import {
  EmployeeSignInDto,
  EmployeeSignInInput,
  LEFT_SIGN_INS_LIMIT,
  LeftSignInsDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { eq, sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { leftSignInsDay } from '../../hr/leaving';
import { parseQueryInput } from '../parse-input';
import { canChangeAccess } from '../admin/user-dto';

type QueryContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

interface LeftRow {
  user_id: string;
  name: string;
  on_staff_elsewhere: boolean;
  can_change_access: boolean;
  companies: { entityId: number; employeeId: string; leftOn: string }[];
}

/** The list as SQL, exported so its plan is explained on the very statement the screens run. */
export function leftSignInsSql(day: string, limit: number): SQL {
  const u = schema.users;
  return sql`
    select ${u.id} as user_id, ${u.name} as name, l.on_staff_elsewhere, l.companies,
           ${canChangeAccess} as can_change_access
      from (select user_id, bool_or(on_staff_elsewhere) as on_staff_elsewhere,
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
 * The people who left a company of the request and can still sign in and open its records
 * (`admin.users.write` at group scope, as whoever may close a sign-in): what waits for the
 * Executives on Home and Team members, the longest gone first. Read from the staff lists and the
 * sign-ins as they stand, so a person goes from it whatever closed their sign-in or took their role
 * in that company away, or when they are back on the staff list, and comes back to it if their
 * sign-in is opened again.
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
      canChangeAccess: r.can_change_access,
    })),
    more: rows.length > LEFT_SIGN_INS_LIMIT,
  });
}

/**
 * Whether a person on the staff list can sign in and open the company's records, which HR's
 * question before *Mark as left* says (`hr.employee.write`, as the command). A person HR may not
 * read, or with no sign-in, answers no.
 */
export async function readEmployeeSignIn(
  ctx: QueryContext,
  rawInput: unknown,
): Promise<EmployeeSignInDto> {
  const input = parseQueryInput(EmployeeSignInInput, rawInput, 'hr.employee.sign_in');
  checkPermission(ctx.principal, 'hr.employee.write', 'all');
  const [row] = await ctx.tx
    .select({ canSignIn: sql<boolean>`app.employee_can_sign_in(${schema.employees.id})` })
    .from(schema.employees)
    .where(eq(schema.employees.id, input.id))
    .limit(1);
  return EmployeeSignInDto.parse({ canSignIn: row?.canSignIn ?? false });
}
