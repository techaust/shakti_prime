// F5's journey fixtures (`e2e/field-notices.spec.ts`), written by the seed on the host as the table
// owner, afresh each run: per journey project, in company 1, a project with its five standard
// steps, the Field Engineer on it, and a visit proposed for them on the journey's day from 09:00
// to 10:00 IST, which the journey's Project Manager confirms. Fixed ids, so a run replaces the
// last, and the notices an earlier run filed for these projects go first (the notice is filed
// once per visit and time, so a run on the same database would otherwise find the last one). Every
// name here is a test value for this journey alone.
import { asMigrator, tierId } from '@shakti/db/testing';
import { FIELD_NOTICES_JOURNEY, PROJECTS } from '../support/users';

const P = '01990000-0000-7000-8000-0000e2f8';
const id = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;
const ACCOUNT = id(0x0001);
const SITE = id(0x0002);
const LINK = id(0x0003);
const STEPS = ['survey', 'dispatch', 'install', 'commission', 'handover'];

/** Makes the field notice fixtures again. */
export async function ensureFieldNoticeJourneys(people: {
  executive: string;
  projectManager: string;
  fieldEngineer: string;
}): Promise<void> {
  const e = FIELD_NOTICES_JOURNEY.entityId;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const like = `${P}%`;
      const projects = tx`select id from projects where id::text like ${like}`;
      await tx`delete from notifications where subject_type = 'project' and subject_id in (${projects})`;
      await tx`delete from schedule_slots where project_id in (${projects})`;
      await tx`delete from project_assignments where project_id in (${projects})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from projects where id::text like ${like}`;
      await tx`delete from sales_orders where id::text like ${like}`;
      await tx`insert into accounts (id, type, name, created_by)
        values (${ACCOUNT}, 'farm', ${FIELD_NOTICES_JOURNEY.customer}, ${people.executive})
        on conflict (id) do nothing`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${LINK}, ${ACCOUNT}, ${e}, ${people.executive}, ${people.executive})
        on conflict (id) do nothing`;
      await tx`insert into customer_sites (id, account_id, type, village, district, created_by)
        values (${SITE}, ${ACCOUNT}, 'borewell', ${FIELD_NOTICES_JOURNEY.village}, 'Jaipur', ${people.executive})
        on conflict (id) do nothing`;
      for (const [i, project] of PROJECTS.entries()) {
        const projectNo = FIELD_NOTICES_JOURNEY.projectNo[project];
        const n = 0x0101 + i * 0x10;
        const order = id(n);
        const projectId = FIELD_NOTICES_JOURNEY.projectId[project];
        if (projectId !== id(n + 0x0100))
          throw new Error(`the journey's project id moved: ${project}`);
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                   tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                   tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
          values (${order}, ${e}, ${projectNo.replace('/PRJ/', '/SO/')}, '2098-99', ${ACCOUNT}, 'farm',
                  ${SITE}, ${tierId('retail')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0,
                  now(), ${people.executive}, ${people.executive})`;
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                   segment, scheme, flow, owner_id, created_by)
          values (${projectId}, ${e}, ${projectNo}, '2098-99', ${order}, ${ACCOUNT}, ${SITE},
                  'farmer_pumps', 'none', 'standard', ${people.projectManager}, ${people.projectManager})`;
        for (const [position, key] of STEPS.entries()) {
          await tx`insert into project_milestones (id, entity_id, project_id, position, key)
            values (${id(n + 0x0200 + position * 0x0400)}, ${e}, ${projectId}, ${position + 1}, ${key})`;
        }
        await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
          values (${id(n + 0x0300)}, ${e}, ${projectId}, ${people.fieldEngineer}, ${people.projectManager})`;
        const day = FIELD_NOTICES_JOURNEY.day[project];
        await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id,
                   starts_at, ends_at, state, proposed_by, created_by)
          values (${id(n + 0x0380)}, ${e}, ${projectId}, ${id(n + 0x0200)}, ${people.fieldEngineer},
                  ${`${day}T09:00:00+05:30`}, ${`${day}T10:00:00+05:30`}, 'proposed',
                  ${people.projectManager}, ${people.projectManager})`;
      }
    }),
  );
}
