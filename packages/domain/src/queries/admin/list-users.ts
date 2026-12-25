import {
  CountUsersInput,
  DomainError,
  ListSessionsInput,
  ListUsersInput,
  PersonDto,
  PersonRowDto,
  ReadUserInput,
  SESSION_ABSOLUTE_SECONDS,
  SessionListDto,
  StaffRoleKeySchema,
  ThemeSchema,
  UserCountsDto,
  UserPageDto,
  UserStatusSchema,
  type PeopleView,
  type PersonNeed,
  type UserSort,
  type UserStatus,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, desc, eq, exists, ilike, inArray, or, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import {
  afterCursor,
  keysetOrder,
  nextCursor,
  orderTerms,
  sortText,
  type SortKeys,
} from '../keyset-sort';
import { listLeftSignIns, listNightClosed } from '../hr/leaving';
import { parseQueryInput } from '../parse-input';
import { containsPattern } from '../search-text';
import {
  openLeadsOf,
  personFactColumns,
  personNeeds,
  toPersonFacts,
  type PersonFacts,
} from './person-needs';
import { assertPersonInRequest, personMissing } from './person-in-request';
import { canChangeAccess, loadUserDto, peopleGone } from './user-dto';

type AdminContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * The columns People sorts by (`USER_SORT_COLUMNS`). The staff list is a few hundred rows,
 * which Postgres sorts at once without an index of its own.
 */
const USER_SORT_KEYS: SortKeys<UserSort['column']> = {
  name: { expr: schema.users.name, type: 'text', nullable: false },
  email: { expr: schema.users.email, type: 'text', nullable: false },
  authenticator: { expr: schema.users.twoFactorEnabled, type: 'boolean', nullable: false },
  lastSignIn: { expr: schema.users.lastLoginAt, type: 'timestamptz', nullable: true },
};

type PeopleFilter = Pick<z.infer<typeof ListUsersInput>, 'q' | 'entityId' | 'roleKey'>;

/** The views of one status alone; who has left is known only from the staff lists too. */
const STATUS_OF_VIEW: Partial<Record<PeopleView, UserStatus>> = {
  working: 'active',
  invited: 'invited',
};

/**
 * Who Admin › People is about: staff who hold a role in a company of the request, narrowed by the
 * filter. A company and a role together mean that role in that company.
 */
function peopleFilter(ctx: AdminContext, filter: PeopleFilter): SQL | undefined {
  const { q, entityId, roleKey } = filter;
  if (entityId !== undefined && !ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
  const u = schema.users;
  const uer = schema.userEntityRoles;
  const r = schema.roles;
  const pattern = q === undefined ? undefined : containsPattern(q);
  return and(
    exists(
      ctx.tx
        .select({ one: uer.id })
        .from(uer)
        .innerJoin(r, eq(r.id, uer.roleId))
        .where(
          and(
            eq(uer.userId, u.id),
            inArray(uer.entityId, entityId === undefined ? [...ctx.entityIds] : [entityId]),
            roleKey === undefined ? undefined : eq(r.key, roleKey),
          ),
        ),
    ),
    pattern === undefined ? undefined : or(ilike(u.name, pattern), ilike(u.email, pattern)),
  );
}

/** The query that reads everyone a filter leaves, unexecuted, so the plan can be read. */
export function peopleFactsQuery(ctx: AdminContext, filter: PeopleFilter) {
  return ctx.tx.select(personFactColumns).from(schema.users).where(peopleFilter(ctx, filter));
}

async function peopleFacts(ctx: AdminContext, filter: PeopleFilter): Promise<PersonFacts[]> {
  return (await peopleFactsQuery(ctx, filter)).map(toPersonFacts);
}

/**
 * Each view's people by their id: whoever left, whoever else has a closed sign-in, and whoever
 * needs something. Somebody whose sign-in was closed because they left and whom a staff list has
 * back counts as suspended, as their row says (`UserDto.left`).
 */
function idsOfView(
  view: PeopleView,
  people: readonly PersonFacts[],
  gone: ReadonlySet<string>,
  needs: ReadonlyMap<string, unknown>,
): string[] {
  const shown: Record<PeopleView, (p: PersonFacts) => boolean> = {
    needs_you: (p) => needs.has(p.id),
    working: (p) => p.status === 'active',
    invited: (p) => p.status === 'invited',
    suspended: (p) => p.status === 'suspended' || (p.status === 'offboarded' && !gone.has(p.id)),
    left: (p) => gone.has(p.id),
    all: () => true,
  };
  return people.filter(shown[view]).map((p) => p.id);
}

/** The query that reads one page of the list, unexecuted, so the plan can be read. */
export function peoplePageQuery(
  ctx: AdminContext,
  input: z.infer<typeof ListUsersInput>,
  only: readonly string[] | undefined,
) {
  const u = schema.users;
  const order = keysetOrder(USER_SORT_KEYS, u.id, input.sort, {
    column: 'name',
    direction: 'asc',
  });
  const status = STATUS_OF_VIEW[input.view];
  return ctx.tx
    .select({ user: u, sortValue: sortText(order), canChangeAccess })
    .from(u)
    .where(
      and(
        peopleFilter(ctx, input),
        status === undefined ? undefined : eq(u.status, status),
        only === undefined ? undefined : inArray(u.id, [...only]),
        input.userId === undefined ? undefined : eq(u.id, input.userId),
        afterCursor(order, input.cursor),
      ),
    )
    .orderBy(...orderTerms(order))
    .limit(input.limit + 1);
}

/**
 * Admin › People (`admin.users.write` at group scope, the permission every admin command needs):
 * staff who hold a role in a company of the request, in the view and by the filter asked for, by
 * name unless `sort` asks for another column, a page at a time, each with what they need of an
 * administrator (`personNeeds()`). RLS lets only user administrators read other people's rows;
 * this check refuses the rest first.
 */
export async function listUsers(
  ctx: AdminContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<UserPageDto> {
  const input = parseQueryInput(ListUsersInput, rawInput, 'admin.users.list');
  checkPermission(ctx.principal, 'admin.users.write', 'all');
  const uer = schema.userEntityRoles;
  const order = keysetOrder(USER_SORT_KEYS, schema.users.id, input.sort, {
    column: 'name',
    direction: 'asc',
  });

  // Who needs something, and who has left, is known only once everyone's facts are: read first.
  const { people: left } = await listLeftSignIns(ctx, now);
  let everyone: Map<string, PersonNeed[]> | undefined;
  let only: string[] | undefined;
  if (input.view === 'needs_you' || input.view === 'left' || input.view === 'suspended') {
    const people = await peopleFacts(ctx, input);
    if (input.view === 'needs_you') everyone = await personNeeds(ctx, people, left, now);
    only = idsOfView(
      input.view,
      people,
      await peopleGone(ctx.tx, people, now),
      everyone ?? new Map(),
    );
    if (only.length === 0) return { items: [], nextCursor: null };
  }
  const rows = await peoplePageQuery(ctx, input, only);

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
  const needs =
    everyone ??
    (await personNeeds(
      ctx,
      page.map((r) => toPersonFacts(r.user)),
      left,
      now,
    ));
  const gone = await peopleGone(
    ctx.tx,
    page.map((r) => r.user),
    now,
  );
  const last = page.at(-1);
  return UserPageDto.parse({
    items: page.map(({ user, canChangeAccess }) =>
      PersonRowDto.parse({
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
        needs: needs.get(user.id) ?? [],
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
 * How many people each view of Admin › People holds under the same filter (`admin.users.write` at
 * group scope), for its tabs: read from the same rows and by the same rule as the list. The staff
 * are a few hundred, so they are counted here in one pass. With them come the people that *Needs
 * you* names above its list, by the two reads that Home names them by, so that the number on the
 * tab and the names under it are one read.
 */
export async function countUsers(
  ctx: AdminContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<UserCountsDto> {
  const input = parseQueryInput(CountUsersInput, rawInput, 'admin.users.counts');
  checkPermission(ctx.principal, 'admin.users.write', 'all');
  const people = await peopleFacts(ctx, input);
  const gone = await peopleGone(ctx.tx, people, now);
  const left = await listLeftSignIns(ctx, now);
  const closed = await listNightClosed(ctx, now);
  const needs = await personNeeds(ctx, people, left.people, now);
  const filtered = Object.values(input).some((value) => value !== undefined);
  const among = new Set(people.map((p) => p.id));
  // Under no filter all are named: a staff record can outlive the person's last role here.
  const named = (p: { userId: string }) => !filtered || among.has(p.userId);
  const leftSignIns = { ...left, people: left.people.filter(named) };
  const nightClosed = closed.filter(named);
  const inView = (view: PeopleView) => idsOfView(view, people, gone, needs).length;
  return UserCountsDto.parse({
    needsYou: new Set([
      ...needs.keys(),
      ...leftSignIns.people.map((p) => p.userId),
      ...nightClosed.map((p) => p.userId),
    ]).size,
    leftSignIns,
    nightClosed,
    working: inView('working'),
    invited: inView('invited'),
    suspended: inView('suspended'),
    left: inView('left'),
    all: inView('all'),
  });
}

/**
 * One person's own page (`admin.users.write` at group scope): the person, what they need and their
 * open leads. A person with no role in the request's companies is not found, as one who does not
 * exist; one who also works in a company outside the request is answered with the roles in it and
 * `canChangeAccess` false, by the rule the page's commands refuse them by (`assertUserInScope()`).
 */
export async function readUser(
  ctx: AdminContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<PersonDto> {
  const { userId } = parseQueryInput(ReadUserInput, rawInput, 'admin.user.read');
  checkPermission(ctx.principal, 'admin.users.write', 'all');
  await assertPersonInRequest(ctx, userId);
  const [row] = await ctx.tx
    .select(personFactColumns)
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);
  if (row === undefined) throw personMissing(userId);
  const left = await listLeftSignIns(ctx, now);
  const needs = await personNeeds(ctx, [toPersonFacts(row)], left.people, now);
  const leads = await openLeadsOf(ctx, [userId]);
  return PersonDto.parse({
    user: await loadUserDto(ctx.tx, userId),
    needs: needs.get(userId) ?? [],
    leftSignIn: left.people.find((p) => p.userId === userId) ?? null,
    openLeads: leads === null ? null : (leads.get(userId) ?? []),
  });
}

/**
 * One person's sign-ins, newest first, for Admin › People, so an Executive can end one
 * (`admin.session.revoke`). The token column is never selected; `app_user` has no grant on it.
 * A sign-in ends 12 hours after it began whatever its use (SR1-M1), so its end is the earlier of
 * the idle limit and that; one past it that no request has ended yet reads as ended by it.
 * Somebody with no role in the request's companies is not found, as on their page (`readUser()`).
 */
export async function listUserSessions(
  ctx: AdminContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<SessionListDto> {
  const input = parseQueryInput(ListSessionsInput, rawInput, 'admin.sessions.list');
  checkPermission(ctx.principal, 'admin.users.write', 'all');
  await assertPersonInRequest(ctx, input.userId);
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
