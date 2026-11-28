// J6's QC and cost journey fixtures (`e2e/qc-costs.spec.ts`), written by the seed on the host as
// the table owner, afresh each run: in company 1, the quality checklist of the commercial solar
// step "Installation check", and per journey project a confirmed order of a customer of its own
// with its project, whose first step is that check and second the handover, both open, run by the
// Project Manager. Fixed ids, so a run replaces the last, with the checks and charges a journey
// made. Every name here is a test value for these journeys alone.
import { asMigrator, tierId } from '@shakti/db/testing';
import { PROJECTS, QC_JOURNEY } from '../support/users';

const P = '01990000-0000-7000-8000-0000e2e6';
const id = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;
const ACCOUNT = id(0x0001);
const LINK = id(0x0002);
const SITE = id(0x0003);
const CHECKLIST = id(0x0010);

const ITEMS = [
  { key: 'earthing', label: QC_JOURNEY.items.earthing, kind: 'yes_no', min: null, max: null },
  { key: 'voltage', label: QC_JOURNEY.items.voltage, kind: 'number', min: 200, max: 250 },
  { key: 'panels', label: QC_JOURNEY.items.panels, kind: 'photo_required', min: null, max: null },
];

/** Makes the QC and cost fixtures again. */
export async function ensureQcJourneys(people: {
  executive: string;
  projectManager: string;
}): Promise<void> {
  const e = QC_JOURNEY.entityId;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const like = `${P}%`;
      // The checks, charges and checklists are never removed by a request; the seed's own go.
      await tx`set local session_replication_role = replica`;
      const projects = tx`select id from projects where id::text like ${like}`;
      await tx`delete from project_cost_lines where project_id in (${projects})`;
      await tx`delete from qc_inspections where project_id in (${projects})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from projects where id::text like ${like}`;
      await tx`delete from sales_orders where id::text like ${like}`;
      await tx`delete from checklists where entity_id = ${e} and step_key = ${QC_JOURNEY.stepKey}`;
      await tx`set local session_replication_role = origin`;
      await tx`insert into accounts (id, type, name, created_by)
        values (${ACCOUNT}, 'farm', ${QC_JOURNEY.customer}, ${people.executive})
        on conflict (id) do nothing`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${LINK}, ${ACCOUNT}, ${e}, ${people.executive}, ${people.executive})
        on conflict (id) do nothing`;
      await tx`insert into customer_sites (id, account_id, type, village, district, created_by)
        values (${SITE}, ${ACCOUNT}, 'rooftop', 'Journey village', 'Jaipur', ${people.executive})
        on conflict (id) do nothing`;
      await tx`insert into checklists (id, entity_id, segment, step_key, version, items_json, published_by)
        values (${CHECKLIST}, ${e}, 'commercial_epc', ${QC_JOURNEY.stepKey}, 1, ${JSON.stringify(ITEMS)}::jsonb,
                ${people.executive})`;
      for (const [i, project] of PROJECTS.entries()) {
        const order = id(0x0100 + i);
        const projectId = QC_JOURNEY.ids[project];
        const projectNo = QC_JOURNEY.projects[project];
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                   tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                   tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
          values (${order}, ${e}, ${projectNo.replace('/PRJ/', '/SO/')}, '2098-99', ${ACCOUNT}, 'farm',
                  ${SITE}, ${tierId('retail')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0,
                  now(), ${people.executive}, ${people.executive})`;
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                   segment, scheme, flow, owner_id, created_by)
          values (${projectId}, ${e}, ${projectNo}, '2098-99', ${order}, ${ACCOUNT}, ${SITE},
                  'commercial_epc', 'none', 'standard', ${people.projectManager}, ${people.projectManager})`;
        await tx`insert into project_milestones (id, entity_id, project_id, position, key, title) values
          (${id(0x0300 + i)}, ${e}, ${projectId}, 1, ${QC_JOURNEY.stepKey}, ${QC_JOURNEY.stepTitle}),
          (${id(0x0400 + i)}, ${e}, ${projectId}, 2, 'handover', null)`;
      }
    }),
  );
}
