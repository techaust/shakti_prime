import {
  DomainError,
  StaffRoleKeySchema,
  ThemeSchema,
  UserDto,
  UserStatusSchema,
} from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { asc, eq, sql } from 'drizzle-orm';

/** Whether every company of the person is in the request, by the definer the commands ask too. */
export const canChangeAccess = sql<boolean>`app.user_roles_outside_request(${schema.users.id}) = '{}'`;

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
