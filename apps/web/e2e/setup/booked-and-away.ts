// The journey of booking somebody who is away (`e2e/booked-and-away.spec.ts`), written by the seed
// on the host as the table owner, afresh each run: per journey project, in company 2, a project that
// waits for a visit, and two Field Engineers on the staff, with no leave, no visit and no last day
// left of an earlier run. Fixed ids for the projects, so a run replaces the last.
import { newId } from '@shakti/contracts';
import { asMigrator, tierId } from '@shakti/db/testing';
import { AWAY_JOURNEY } from '../booked-and-away-fixtures';
import { PROJECTS, type ProjectName } from '../support/users';

const P = '01990000-0000-7000-8000-0000e4a0';
const id = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;
const ACCOUNT = id(0x0001);
const SITE = id(0x0002);
const LINK = id(0x0003);
const STEPS = ['survey', 'dispatch', 'install', 'commission', 'handover'];

export async function ensureBookedAndAway(people: {
  executive: string;
  planner: string;
  engineers: Record<ProjectName, string>;
  others: Record<ProjectName, string>;
}): Promise<void> {
  const e = AWAY_JOURNEY.entityId;
  const by = people.executive;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const like = `${P}%`;
      const mine = [...Object.values(people.engineers), ...Object.values(people.others)];
      const projects = tx`select id from projects where id::text like ${like}`;
      const staff = tx`select id from employees where entity_id = ${e} and user_id = any (${mine})`;
      // Leave decided and a last day given are kept by their own guards; this is the fixture's.
      await tx`set local session_replication_role = replica`;
      await tx`delete from notifications where subject_type = 'project' and subject_id in (${projects})`;
      await tx`delete from schedule_slots where project_id in (${projects})`;
      await tx`delete from unavailability where person_id = any (${mine})`;
      await tx`delete from leave_balances where employee_id in (${staff})`;
      await tx`delete from leave_requests where employee_id in (${staff})`;
      await tx`delete from project_assignments where project_id in (${projects})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from projects where id::text like ${like}`;
      await tx`delete from sales_orders where id::text like ${like}`;
      await tx`set local session_replication_role = origin`;

      const [kind] = await tx`select 1 from leave_types
                               where entity_id = ${e} and name = ${AWAY_JOURNEY.leaveType}`;
      if (kind === undefined) {
        await tx`insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid, created_by)
          values (${newId()}, ${e}, ${AWAY_JOURNEY.leaveType}, 5, false, true, ${by})`;
      }
      const names = [
        ...Object.entries(AWAY_JOURNEY.engineers).map(
          ([key, { name }]) => [people.engineers[key as ProjectName], name] as const,
        ),
        ...Object.entries(AWAY_JOURNEY.others).map(
          ([key, { name }]) => [people.others[key as ProjectName], name] as const,
        ),
      ];
      await tx`update users set status = 'active' where id = any (${mine})`;
      for (const [userId, name] of names) {
        const [found] = await tx`select id from employees
                                  where entity_id = ${e} and user_id = ${userId}`;
        if (found === undefined) {
          await tx`insert into employees (id, entity_id, user_id, name, joined_on, created_by)
            values (${newId()}, ${e}, ${userId}, ${name}, '2024-04-01', ${by})`;
        } else {
          await tx`update employees set active = true, left_on = null, updated_by = ${by}
                    where id = ${found.id as string}`;
        }
      }

      await tx`insert into accounts (id, type, name, created_by)
        values (${ACCOUNT}, 'farm', ${AWAY_JOURNEY.customer}, ${by}) on conflict (id) do nothing`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${LINK}, ${ACCOUNT}, ${e}, ${by}, ${by}) on conflict (id) do nothing`;
      await tx`insert into customer_sites (id, account_id, type, village, district, created_by)
        values (${SITE}, ${ACCOUNT}, 'borewell', ${AWAY_JOURNEY.village}, 'Jaipur', ${by})
        on conflict (id) do nothing`;
      for (const [i, project] of PROJECTS.entries()) {
        const n = 0x0101 + i * 0x10;
        const projectId = AWAY_JOURNEY.projectId[project];
        if (projectId !== id(n + 0x0100)) throw new Error(`the project's id moved: ${project}`);
        const projectNo = `JRN/PRJ/2044-45/000${String(i + 1)}`;
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                   tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                   tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
          values (${id(n)}, ${e}, ${projectNo.replace('/PRJ/', '/SO/')}, '2044-45', ${ACCOUNT}, 'farm',
                  ${SITE}, ${tierId('retail')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0,
                  now(), ${by}, ${by})`;
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                   segment, scheme, flow, owner_id, created_by)
          values (${projectId}, ${e}, ${projectNo}, '2044-45', ${id(n)}, ${ACCOUNT}, ${SITE},
                  'farmer_pumps', 'none', 'standard', ${people.planner}, ${people.planner})`;
        for (const [position, key] of STEPS.entries()) {
          await tx`insert into project_milestones (id, entity_id, project_id, position, key)
            values (${id(n + 0x0200 + position * 0x0400)}, ${e}, ${projectId}, ${position + 1}, ${key})`;
        }
      }
    }),
  );
}
