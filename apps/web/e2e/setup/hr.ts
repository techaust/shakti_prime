// HR1's journey fixtures (`e2e/hr.spec.ts`), written by the seed on the host as the table owner:
// the tele-caller and the team lead on company 1's staff, the tele-caller reporting to the team
// lead, and so does a person with no sign-in, for whom HR asks; per project a leave type of company 1 whose balance for the tele-caller is topped up to
// the starting days, so each project's balance is its own; the snapshot company's staff, for the
// directory's picture; and, per project, the first day after its latest request, so a run never
// asks for a day an earlier run took. Every name, day and figure here is a test value for these
// journeys alone, never a leave rule.
import { newId } from '@shakti/contracts';
import { asMigrator } from '@shakti/db/testing';
import { HR_JOURNEY, PROJECTS, SNAPSHOT_COMPANY, type ProjectName } from '../support/users';

type Sql = Parameters<Parameters<typeof asMigrator>[0]>[0];

interface StaffSpec {
  entityId: number;
  userId: string | null;
  name: string;
  managerId: string | null;
  office: string | null;
  joinedOn: string;
}

/** A staff record, found by its sign-in (or its name, for staff with none) and kept as specified. */
async function ensureEmployee(m: Sql, spec: StaffSpec, by: string): Promise<string> {
  const [found] =
    spec.userId === null
      ? await m<{ id: string }[]>`
          select id from employees
           where entity_id = ${spec.entityId} and user_id is null and name = ${spec.name}`
      : await m<{ id: string }[]>`
          select id from employees where entity_id = ${spec.entityId} and user_id = ${spec.userId}`;
  if (found) {
    await m`update employees
               set name = ${spec.name}, manager_id = ${spec.managerId}, office = ${spec.office},
                   joined_on = ${spec.joinedOn}, active = true, left_on = null, updated_by = ${by}
             where id = ${found.id}`;
    return found.id;
  }
  const id = newId();
  await m`insert into employees (id, entity_id, user_id, name, manager_id, office, joined_on, created_by)
          values (${id}, ${spec.entityId}, ${spec.userId}, ${spec.name}, ${spec.managerId},
                  ${spec.office}, ${spec.joinedOn}, ${by})`;
  return id;
}

async function ensureLeaveType(m: Sql, name: string, by: string): Promise<string> {
  const [found] = await m<{ id: string }[]>`
    select id from leave_types where entity_id = ${HR_JOURNEY.entityId} and name = ${name}`;
  if (found) return found.id;
  const id = newId();
  await m`insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid, created_by)
          values (${id}, ${HR_JOURNEY.entityId}, ${name}, ${HR_JOURNEY.startingDays}, false, true, ${by})`;
  return id;
}

/** Leave refused long ago, whose words `e2e/who-sees-pay.spec.ts` looks for in every answer. */
async function ensureRefusedLeave(m: Sql, employee: string, by: string): Promise<void> {
  const { leaveDay, note, refusal } = HR_JOURNEY.noSignInOwn;
  const type = await ensureLeaveType(m, HR_JOURNEY.leaveTypes[PROJECTS[0]], by);
  const [found] = await m`select 1 from leave_requests
                           where employee_id = ${employee} and note = ${note}`;
  if (found !== undefined) return;
  await m.begin(async (tx) => {
    // Written as decided: a request goes in as one that waits.
    await tx`set local session_replication_role = replica`;
    await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date,
               to_date, days, state, note, requested_by, decided_by, decided_at, decision_note)
             values (${newId()}, ${HR_JOURNEY.entityId}, ${employee}, ${type}, ${leaveDay},
                     ${leaveDay}, 1, 'rejected', ${note}, ${by}, ${by}, now(), ${refusal})`;
  });
}

/** The day after `iso`, as `YYYY-MM-DD`. */
function dayAfter(iso: string): string {
  const next = new Date(`${iso}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

/**
 * The first day a project's journey may ask for: each project asks in a decade of its own, so the
 * latest request of its own type is the latest of its decade.
 */
async function freeDay(
  m: Sql,
  employee: string,
  leaveType: string,
  project: ProjectName,
): Promise<string> {
  const [latest] = await m<{ day: string | null }[]>`
    select max(to_date)::text as day from leave_requests
     where employee_id = ${employee} and leave_type_id = ${leaveType}`;
  return latest?.day === null || latest?.day === undefined
    ? HR_JOURNEY.firstLeaveDays[project]
    : dayAfter(latest.day);
}

/** Makes the HR fixtures and answers, per project, the first leave day its journey may ask for. */
export async function ensureHrJourneys(ids: {
  executive: string;
  teleCaller: string;
  teamLead: string;
  snapshotLead: string;
  snapshotTracker: string;
}): Promise<{
  leaveDays: Record<ProjectName, string>;
  noSignInLeaveDays: Record<ProjectName, string>;
  noSignInId: string;
}> {
  // Each write is idempotent, so a seed stopped halfway is completed by the next.
  return asMigrator(async (m) => {
    const by = ids.executive;
    const lead = await ensureEmployee(
      m,
      {
        ...HR_JOURNEY.lead,
        entityId: HR_JOURNEY.entityId,
        userId: ids.teamLead,
        managerId: null,
      },
      by,
    );
    const asker = await ensureEmployee(
      m,
      {
        ...HR_JOURNEY.asker,
        entityId: HR_JOURNEY.entityId,
        userId: ids.teleCaller,
        managerId: lead,
      },
      by,
    );

    const noSignIn = await ensureEmployee(
      m,
      {
        ...HR_JOURNEY.noSignIn,
        entityId: HR_JOURNEY.entityId,
        userId: null,
        managerId: lead,
      },
      by,
    );

    await m`update employees set phone = ${HR_JOURNEY.noSignInOwn.phone} where id = ${noSignIn}`;

    const leaveDays = {} as Record<ProjectName, string>;
    const noSignInLeaveDays = {} as Record<ProjectName, string>;
    for (const project of PROJECTS) {
      const typeId = await ensureLeaveType(m, HR_JOURNEY.leaveTypes[project], by);
      const [held] = await m<{ days: string }[]>`
          select coalesce(sum(days), 0)::text as days from leave_balances
           where employee_id = ${asker} and leave_type_id = ${typeId}`;
      const short = HR_JOURNEY.startingDays - Number(held?.days ?? '0');
      if (short > 0) {
        await m`insert into leave_balances
                     (id, entity_id, employee_id, leave_type_id, kind, days, reason, created_by)
                   values (${newId()}, ${HR_JOURNEY.entityId}, ${asker}, ${typeId}, 'grant',
                           ${short}, ${HR_JOURNEY.grantReason}, ${by})`;
      }
      leaveDays[project] = await freeDay(m, asker, typeId, project);
      noSignInLeaveDays[project] = await freeDay(m, noSignIn, typeId, project);
    }

    await ensureRefusedLeave(m, noSignIn, by);

    const snapshot = SNAPSHOT_COMPANY.entityId;
    const snapLead = await ensureEmployee(
      m,
      {
        ...HR_JOURNEY.snapshot.lead,
        entityId: snapshot,
        userId: ids.snapshotLead,
        managerId: null,
      },
      by,
    );
    await ensureEmployee(
      m,
      {
        ...HR_JOURNEY.snapshot.caller,
        entityId: snapshot,
        userId: ids.snapshotTracker,
        managerId: snapLead,
      },
      by,
    );
    await ensureEmployee(
      m,
      { ...HR_JOURNEY.snapshot.helper, entityId: snapshot, userId: null, managerId: snapLead },
      by,
    );
    return { leaveDays, noSignInLeaveDays, noSignInId: noSignIn };
  });
}
