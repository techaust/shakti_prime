import {
  DomainError,
  StaffRoleKeySchema,
  ThemeSchema,
  UserDto,
  UserStatusSchema,
} from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { asc, eq, sql } from 'drizzle-orm';
import { istCalendarDate } from '../../numbering/financial-year';

/** Whether every company of the person is in the request, by the definer the commands ask too. */
export const canChangeAccess = sql<boolean>`app.user_roles_outside_request(${schema.users.id}) = '{}'`;

/** Which of these people a company in use has on its staff list today (`app.people_on_staff()`). */
export async function peopleOnStaff(
  tx: RequestTx,
  userIds: readonly string[],
  now: Date = new Date(),
): Promise<ReadonlySet<string>> {
  if (userIds.length === 0) return new Set();
  const rows = (await tx.execute(
    sql`select p as id
          from app.people_on_staff(string_to_array(${userIds.join(',')}, ',')::uuid[],
                                   ${istCalendarDate(now)}::date) p`,
  )) as unknown as { id: string }[];
  return new Set(rows.map((r) => r.id));
}

/** The people of these rows who have left: closed for it, and on no staff list since. */
export async function peopleGone(
  tx: RequestTx,
  users: readonly { id: string; status: string }[],
  now: Date = new Date(),
): Promise<ReadonlySet<string>> {
  const closed = users.filter((u) => u.status === 'offboarded').map((u) => u.id);
  const back = await peopleOnStaff(tx, closed, now);
  return new Set(closed.filter((id) => !back.has(id)));
}

/** Reads a user with their entity roles as the admin DTO. Answers `not_found` outside visibility. */
export async function loadUserDto(tx: RequestTx, userId: string): Promise<UserDto> {
  const u = schema.users;
  const [found] = await tx
    .select({ user: u, canChangeAccess })
    .from(u)
    .where(eq(u.id, userId))
    .limit(1);
  if (!found) {
    throw new DomainError('not_found', `user ${userId} is not visible`, { reason: 'user_missing' });
  }
  const { user } = found;
  const uer = schema.userEntityRoles;
  const rows = await tx
    .select({ entityId: uer.entityId, roleKey: schema.roles.key, teamId: uer.teamId })
    .from(uer)
    .innerJoin(schema.roles, eq(schema.roles.id, uer.roleId))
    .where(eq(uer.userId, userId))
    .orderBy(asc(uer.entityId));
  return UserDto.parse({
    id: user.id,
    email: user.email,
    displayName: user.name,
    phone: user.phone,
    status: UserStatusSchema.parse(user.status),
    left: (await peopleGone(tx, [user])).has(user.id),
    theme: ThemeSchema.parse(user.theme),
    twoFactorEnabled: user.twoFactorEnabled,
    lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
    entityRoles: rows.map((r) => ({
      entityId: r.entityId,
      roleKey: StaffRoleKeySchema.parse(r.roleKey),
      teamId: r.teamId,
    })),
    canChangeAccess: found.canChangeAccess,
    updatedAt: user.updatedAt.toISOString(),
  });
}
