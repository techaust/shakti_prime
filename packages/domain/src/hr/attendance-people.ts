import { DomainError } from '@shakti/contracts';
import { schema, type RequestContext, type RequestTx } from '@shakti/db';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { AttendancePerson } from './attendance-load';
import { onStaffSql } from './on-staff';

// Who the attendance queries are about: the caller's own staff records, the people their
// attendance grant covers (the definers `app.attendance_roster()` and `app.attendance_people()`,
// which never answer a phone), and the names of the offices.

type PeopleContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** A company of the request. */
export function assertCompany(ctx: PeopleContext, entityId: number): void {
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'company outside the request scope', {
      reason: 'config_company_scope',
    });
  }
}

/** The caller's own staff records in the request's companies. */
export async function ownRecords(ctx: PeopleContext): Promise<AttendancePerson[]> {
  const e = schema.employees;
  const rows = await ctx.tx
    .select({
      id: e.id,
      entityId: e.entityId,
      userId: e.userId,
      managerId: e.managerId,
      shiftId: e.shiftId,
      joinedOn: e.joinedOn,
      leftOn: e.leftOn,
      active: onStaffSql(e.leftOn),
    })
    .from(e)
    .where(and(eq(e.userId, ctx.principal.id), inArray(e.entityId, [...ctx.entityIds])))
    .orderBy(asc(e.entityId));
  return rows;
}

export interface RosterRow {
  id: string;
  name: string;
  shiftId: string | null;
  joinedOn: string;
  leftOn: string | null;
}

/** A page of the roster after a name cursor, one more than the page to know whether more wait. */
export async function rosterPage(
  tx: RequestTx,
  entityId: number,
  after: { name: string; id: string } | null,
  staffFrom: string | null,
  limit: number,
): Promise<RosterRow[]> {
  const rows = (await tx.execute(sql`
    select id, name, shift_id, joined_on::text as joined_on, left_on::text as left_on
      from app.attendance_roster(${entityId}::smallint, ${after?.name ?? null}::text,
                                 ${after?.id ?? null}::uuid, ${limit}::int,
                                 ${staffFrom}::date)`)) as unknown as {
    id: string;
    name: string;
    shift_id: string | null;
    joined_on: string;
    left_on: string | null;
  }[];
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    shiftId: r.shift_id,
    joinedOn: r.joined_on,
    leftOn: r.left_on,
  }));
}

/** The most people app.attendance_roster() answers in one call. */
const ROSTER_BLOCK = 200;

/** Everyone of a company's roster, by name; with a day, only those on the staff on it or after. */
export async function wholeRoster(
  tx: RequestTx,
  entityId: number,
  staffFrom: string | null,
): Promise<RosterRow[]> {
  const all: RosterRow[] = [];
  for (;;) {
    const block = await rosterPage(tx, entityId, all.at(-1) ?? null, staffFrom, ROSTER_BLOCK);
    all.push(...block);
    if (block.length < ROSTER_BLOCK) return all;
  }
}

/** Facts and names of the people of a list, those the caller's grant covers. */
export async function peopleOf(
  tx: RequestTx,
  ids: readonly string[],
): Promise<Map<string, AttendancePerson & { name: string }>> {
  if (ids.length === 0) return new Map();
  const rows = (await tx.execute(sql`
    select id, entity_id, name, user_id, manager_id, shift_id, joined_on::text as joined_on,
           left_on::text as left_on, active
      from app.attendance_people(string_to_array(${[...new Set(ids)].join(',')}, ',')::uuid[])`)) as unknown as {
    id: string;
    entity_id: number;
    name: string;
    user_id: string | null;
    manager_id: string | null;
    shift_id: string | null;
    joined_on: string;
    left_on: string | null;
    active: boolean;
  }[];
  return new Map(
    rows.map((r) => [
      r.id,
      {
        id: r.id,
        entityId: r.entity_id,
        name: r.name,
        userId: r.user_id,
        managerId: r.manager_id,
        shiftId: r.shift_id,
        joinedOn: r.joined_on,
        leftOn: r.left_on,
        active: r.active,
      },
    ]),
  );
}

/** The names of a company's offices and hubs, by id. */
export async function siteNames(
  tx: RequestTx,
  ids: readonly (string | null)[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  if (wanted.length === 0) return new Map();
  const s = schema.attendanceSites;
  const rows = await tx.select({ id: s.id, name: s.name }).from(s).where(inArray(s.id, wanted));
  return new Map(rows.map((r) => [r.id, r.name]));
}
