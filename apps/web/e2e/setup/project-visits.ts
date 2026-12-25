// The fixtures of a PM Surya Ghar project's visit (`e2e/project-visits.spec.ts`), written by the seed
// on the host as the table owner, afresh each run: per journey project, in company 1, a confirmed
// rooftop order under PM Surya Ghar and its project at the survey, with no visit (it waits in the
// queue), and a crew of one person who is on no other visit; and a standard project of the same
// customer, who has no WhatsApp chat, with the crew's confirmed visit on a day of its own. The projects are dated in the past,
// so they come after every other journey's in the projects list. Fixed ids, so a run replaces the
// last; the guards are set aside only for these rows. Every name here is a test value.
import { asMigrator, tierId } from '@shakti/db/testing';
import { PROJECT_VISIT_JOURNEY, PROJECTS, type ProjectName } from '../support/users';

const P = '01990000-0000-7000-8000-0000e2a2';
const id = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;
const SEEDED_AT = '2026-04-01T04:30:00Z';
const STEPS = ['survey', 'dispatch', 'install', 'commission', 'handover'];

/** Makes the fixtures again. */
export async function ensureProjectVisitJourneys(people: {
  executive: string;
  projectManager: string;
  crewLeads: Record<ProjectName, string>;
}): Promise<void> {
  const e = PROJECT_VISIT_JOURNEY.entityId;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const like = `${P}%`;
      await tx`delete from notifications where subject_type = 'project' and subject_id::text like ${like}`;
      await tx`delete from schedule_slots where project_id::text like ${like}`;
      await tx`delete from project_milestones where project_id::text like ${like}`;
      await tx`delete from project_assignments where project_id::text like ${like}`;
      await tx`delete from subsidy_gates where project_id::text like ${like}`;
      await tx`delete from subsidy_applications where project_id::text like ${like}`;
      await tx`delete from projects where id::text like ${like}`;
      await tx`delete from sales_orders where id::text like ${like}`;
      await tx`delete from crew_members where crew_id::text like ${like}`;
      await tx`delete from crews where id::text like ${like}`;
      for (const [i, project] of PROJECTS.entries()) {
        const [account, site, order, crew] = [0x0010, 0x0020, 0x0030, 0x0050].map((n) => id(n + i));
        if (!account || !site || !order || !crew) throw new Error('no fixture ids');
        const projectId = PROJECT_VISIT_JOURNEY.projectIds[project];
        const projectNo = PROJECT_VISIT_JOURNEY.projectNo[project];
        const application = id(0x0200 + i);
        const lead = people.crewLeads[project];
        await tx`insert into accounts (id, type, name, created_by)
          values (${account}, 'household', ${PROJECT_VISIT_JOURNEY.customer}, ${people.executive})
          on conflict (id) do nothing`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${id(0x0040 + i)}, ${account}, ${e}, ${people.executive}, ${people.executive})
          on conflict (id) do nothing`;
        await tx`insert into customer_sites (id, account_id, type, village, district, created_by)
          values (${site}, ${account}, 'rooftop', ${PROJECT_VISIT_JOURNEY.village}, 'Jaipur',
                  ${people.executive})
          on conflict (id) do nothing`;
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                   tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                   tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
          values (${order}, ${e}, ${projectNo.replace('/PRJ/', '/SO/')}, '2098-99', ${account}, 'household',
                  ${site}, ${tierId('retail')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0,
                  ${SEEDED_AT}, ${people.executive}, ${people.executive})`;
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                   segment, scheme, flow, owner_id, created_by, created_at, updated_at)
          values (${projectId}, ${e}, ${projectNo}, '2098-99', ${order}, ${account}, ${site},
                  'residential_rooftop', 'pm_surya_ghar', 'surya_ghar', ${people.projectManager},
                  ${people.projectManager}, ${SEEDED_AT}, ${SEEDED_AT})`;
        await tx`insert into subsidy_applications (id, entity_id, project_id, state, state_changed_at,
                   created_by)
          values (${application}, ${e}, ${projectId}, 'survey', ${SEEDED_AT}, ${people.projectManager})`;
        for (const [k, gate] of ['portal_registration', 'feasibility', 'net_metering'].entries()) {
          await tx`insert into subsidy_gates (id, entity_id, application_id, project_id, gate, position, state)
            values (${id(0x0300 + i * 0x10 + k)}, ${e}, ${application}, ${projectId}, ${gate}, ${k + 1}, 'pending')`;
        }
        // Signed in before: whoever was only invited cannot go on a visit yet.
        await tx`update users set status = 'active' where id = ${lead}`;
        await tx`insert into crews (id, entity_id, name, lead_id, created_by)
          values (${crew}, ${e}, ${PROJECT_VISIT_JOURNEY.crews[project]}, ${lead}, ${people.projectManager})`;
        await tx`insert into crew_members (id, entity_id, crew_id, person_id, created_by)
          values (${id(0x0060 + i)}, ${e}, ${crew}, ${lead}, ${people.projectManager})`;
        const { noChat } = PROJECT_VISIT_JOURNEY;
        const second = { order: id(0x0070 + i), project: noChat.projectIds[project] };
        const secondNo = noChat.projectNo[project];
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                   tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                   tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
          values (${second.order}, ${e}, ${secondNo.replace('/PRJ/', '/SO/')}, '2098-99', ${account},
                  'household', ${site}, ${tierId('retail')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0,
                  0, 0, ${SEEDED_AT}, ${people.executive}, ${people.executive})`;
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                   segment, scheme, flow, owner_id, created_by, created_at, updated_at)
          values (${second.project}, ${e}, ${secondNo}, '2098-99', ${second.order}, ${account}, ${site},
                  'residential_rooftop', 'none', 'standard', ${people.projectManager},
                  ${people.projectManager}, ${SEEDED_AT}, ${SEEDED_AT})`;
        for (const [k, key] of STEPS.entries()) {
          await tx`insert into project_milestones (id, entity_id, project_id, position, key)
            values (${id(0x0400 + i * 0x10 + k)}, ${e}, ${second.project}, ${k + 1}, ${key})`;
        }
        const day = noChat.day[project];
        await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
          values (${id(0x0600 + i)}, ${e}, ${second.project}, ${lead}, ${people.projectManager})`;
        await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, crew_id, starts_at,
                   ends_at, state, confirmed_at, confirmed_by, proposed_by, created_by)
          values (${id(0x0500 + i)}, ${e}, ${second.project}, ${id(0x0400 + i * 0x10)}, ${crew},
                  ${`${day}T10:00:00+05:30`}, ${`${day}T11:00:00+05:30`}, 'confirmed', ${SEEDED_AT},
                  ${people.projectManager}, ${people.projectManager}, ${people.projectManager})`;
      }
    }),
  );
}
