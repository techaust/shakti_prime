import {
  ListSessionsInput,
  ListUsersInput,
  SESSION_ABSOLUTE_SECONDS,
  SessionListDto,
  StaffRoleKeySchema,
  ThemeSchema,
  UserDto,
  UserPageDto,
  UserStatusSchema,
  type UserSort,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, desc, eq, exists, inArray } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import {
  afterCursor,
  keysetOrder,
  nextCursor,
  orderTerms,
  sortText,
  type SortKeys,
} from '../keyset-sort';
import { parseQueryInput } from '../parse-input';
import { canChangeAccess, peopleGone } from './user-dto';

type AdminContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * The columns Team members sorts by (`USER_SORT_COLUMNS`). The staff list is a few hundred rows,
 * which Postgres sorts at once without an index of its own.
 */
const USER_SORT_KEYS: SortKeys<UserSort['column']> = {
  name: { expr: schema.users.name, type: 'text', nullable: false },
  email: { expr: schema.users.email, type: 'text', nullable: false },
  authenticator: { expr: schema.users.twoFactorEnabled, type: 'boolean', nullable: false },
  lastSignIn: { expr: schema.users.lastLoginAt, type: 'timestamptz', nullable: true },
};

/**
 * Admin › Team members (`admin.users.write` at group scope, the permission every admin command
 * needs): staff who hold a role in a company of the request, by name unless `sort` asks for
 * another column, a page at a time. RLS lets only user administrators read other people's rows;
 * this check refuses the rest first.
 */
export async function listUsers(ctx: AdminContext, rawInput: unknown): Promise<UserPageDto> {
  const input = parseQueryInput(ListUsersInput, rawInput, 'admin.users.list');
  checkPermission(ctx.principal, 'admin.users.write', 'all');
  const u = schema.users;
  const uer = schema.userEntityRoles;
  const order = keysetOrder(USER_SORT_KEYS, u.id, input.sort, {
    column: 'name',
    direction: 'asc',
  });

  const rows = await ctx.tx
    .select({ user: u, sortValue: sortText(order), canChangeAccess })
    .from(u)
    .where(
      and(
        exists(
          ctx.tx
            .select({ one: uer.id })
            .from(uer)
            .where(and(eq(uer.userId, u.id), inArray(uer.entityId, [...ctx.entityIds]))),
        ),
        input.userId === undefined ? undefined : eq(u.id, input.userId),
        afterCursor(order, input.cursor),
      ),
    )
    .orderBy(...orderTerms(order))
    .limit(input.limit + 1);

  const page = rows.slice(0, input.limit);
  const roles =
    page.length === 0
      ? []
      : await ctx.tx
          .select({
            userId: uer.userId,
            entityId: uer.entityId,
            roleKey: schema.roles.key,
            teamId: uer.teamId,
          })
          .from(uer)
          .innerJoin(schema.roles, eq(schema.roles.id, uer.roleId))
          .where(
            inArray(
              uer.userId,
              page.map((r) => r.user.id),
            ),
          )
          .orderBy(asc(uer.entityId));
  const last = page.at(-1);
  const gone = await peopleGone(
    ctx.tx,
    page.map((r) => r.user),
  );
  return UserPageDto.parse({
    items: page.map(({ user, canChangeAccess }) =>
      UserDto.parse({
        id: user.id,
        email: user.email,
        displayName: user.name,
        phone: user.phone,
        status: UserStatusSchema.parse(user.status),
        left: gone.has(user.id),
        theme: ThemeSchema.parse(user.theme),
        twoFactorEnabled: user.twoFactorEnabled,
        lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
        entityRoles: roles
          .filter((r) => r.userId === user.id)
          .map((r) => ({
            entityId: r.entityId,
            roleKey: StaffRoleKeySchema.parse(r.roleKey),
            teamId: r.teamId,
          })),
        canChangeAccess,
        updatedAt: user.updatedAt.toISOString(),
      }),
    ),
    nextCursor: nextCursor(
      order,
      rows.length > input.limit,
      last === undefined ? undefined : { value: last.sortValue, id: last.user.id },
    ),
  });
}

/**
 * One person's sign-ins, newest first, for Admin › Team members, so an Executive can end one
 * (`admin.session.revoke`). The token column is never selected; `app_user` has no grant on it.
 * A sign-in ends 12 hours after it began whatever its use (SR1-M1), so its end is the earlier of
 * the idle limit and that; one past it that no request has ended yet reads as ended by it.
 */
export async function listUserSessions(
  ctx: AdminContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<SessionListDto> {
  const input = parseQueryInput(ListSessionsInput, rawInput, 'admin.sessions.list');
  checkPermission(ctx.principal, 'admin.users.write', 'all');
  const s = schema.sessions;
  const rows = await ctx.tx
    .select({
      id: s.id,
      userId: s.userId,
      ipAddress: s.ipAddress,
      userAgent: s.userAgent,
      createdAt: s.createdAt,
      lastSeenAt: s.lastSeenAt,
      expiresAt: s.expiresAt,
      revokedAt: s.revokedAt,
      revokedReason: s.revokedReason,
    })
    .from(s)
    .where(eq(s.userId, input.userId))
    .orderBy(desc(s.createdAt), desc(s.id))
    .limit(50);
  return SessionListDto.parse(
    rows.map((r) => {
      const absoluteEnd = new Date(r.createdAt.getTime() + SESSION_ABSOLUTE_SECONDS * 1000);
      const endsAbsolute = absoluteEnd.getTime() < r.expiresAt.getTime();
      return {
        ...r,
        createdAt: r.createdAt.toISOString(),
        lastSeenAt: r.lastSeenAt?.toISOString() ?? null,
        expiresAt: (endsAbsolute ? absoluteEnd : r.expiresAt).toISOString(),
        revokedAt: r.revokedAt?.toISOString() ?? null,
        revokedReason:
          r.revokedReason ??
          (endsAbsolute && absoluteEnd.getTime() <= now.getTime() ? 'absolute_expiry' : null),
      };
    }),
  );
}
