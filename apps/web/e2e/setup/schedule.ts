// J5's scheduling journey fixtures (`e2e/schedule.spec.ts`), written by the seed on the host as
// the table owner, afresh each run: per journey project, in company 1, a project with its five
// standard steps open and no visit (it waits for one), and a project with a visit booked for
// the Field Engineer on the journey's day from 10:00 to 11:00 IST. The visits a journey made on
// these projects and the Field Engineer's time away are removed first. Fixed ids, so a run
// replaces the last. Every name here is a test value for these journeys alone.
import { asMigrator, tierId } from '@shakti/db/testing';
import { PROJECTS, SCHEDULE_JOURNEY } from '../support/users';

const P = '01990000-0000-7000-8000-0000e2e5';
const id = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;
const ACCOUNT = id(0x0001);
const SITE = id(0x0002);
const LINK = id(0x0003);
/** Before every other journey's projects, so these stand first among those that wait for a visit. */
const SEEDED_AT = '2026-03-02T04:30:00Z';
const STEPS = ['survey', 'dispatch', 'install', 'commission', 'handover'];

/** Makes the scheduling fixtures again. */
export async function ensureScheduleJourneys(people: {
  executive: string;
  projectManager: string;
  fieldEngineer: string;
}): Promise<void> {
  const e = SCHEDULE_JOURNEY.entityId;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const like = `${P}%`;
      const projects = tx`select id from projects where id::text like ${like}`;
      await tx`delete from schedule_slots where project_id in (${projects})`;
      await tx`delete from unavailability where person_id = ${people.fieldEngineer}`;
      await tx`delete from project_assignments where project_id in (${projects})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from projects where id::text like ${like}`;
      await tx`delete from sales_orders where id::text like ${like}`;
      await tx`insert into accounts (id, type, name, created_by)
        values (${ACCOUNT}, 'farm', ${SCHEDULE_JOURNEY.customer}, ${people.executive})
        on conflict (id) do nothing`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${LINK}, ${ACCOUNT}, ${e}, ${people.executive}, ${people.executive})
        on conflict (id) do nothing`;
      await tx`insert into customer_sites (id, account_id, type, village, district, created_by)
        values (${SITE}, ${ACCOUNT}, 'borewell', ${SCHEDULE_JOURNEY.village}, 'Jaipur', ${people.executive})
        on conflict (id) do nothing`;
      for (const [i, project] of PROJECTS.entries()) {
        for (const [k, projectNo] of [
          [0, SCHEDULE_JOURNEY.waiting[project]],
          [1, SCHEDULE_JOURNEY.booked[project]],
        ] as const) {
          const n = 0x0100 + i * 0x10 + k;
          const order = id(n);
          const projectId = id(n + 0x0100);
          await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                     tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                     tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
            values (${order}, ${e}, ${projectNo.replace('/PRJ/', '/SO/')}, '2098-99', ${ACCOUNT}, 'farm',
                    ${SITE}, ${tierId('retail')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0,
                    now(), ${people.executive}, ${people.executive})`;
          await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                     segment, scheme, flow, owner_id, created_by, created_at, state_changed_at,
                     updated_at)
            values (${projectId}, ${e}, ${projectNo}, '2098-99', ${order}, ${ACCOUNT}, ${SITE},
                    'farmer_pumps', 'none', 'standard', ${people.projectManager}, ${people.projectManager},
                    ${SEEDED_AT}, ${SEEDED_AT}, ${SEEDED_AT})`;
          for (const [position, key] of STEPS.entries()) {
            await tx`insert into project_milestones (id, entity_id, project_id, position, key)
              values (${id(n + 0x0200 + position * 0x0400)}, ${e}, ${projectId}, ${position + 1}, ${key})`;
          }
          if (k === 1) {
            const day = SCHEDULE_JOURNEY.day[project];
            // On the project, as booking the visit puts them.
            await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
              values (${id(n + 0x0380)}, ${e}, ${projectId}, ${people.fieldEngineer}, ${people.projectManager})`;
            await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id,
                       starts_at, ends_at, state, confirmed_at, confirmed_by, proposed_by, created_by)
              values (${id(n + 0x0300)}, ${e}, ${projectId}, ${id(n + 0x0200)}, ${people.fieldEngineer},
                      ${`${day}T10:00:00+05:30`}, ${`${day}T11:00:00+05:30`}, 'confirmed', now(),
                      ${people.projectManager}, ${people.projectManager}, ${people.projectManager})`;
          }
        }
      }
    }),
  );
}
