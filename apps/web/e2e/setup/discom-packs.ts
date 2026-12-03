// J10's journey fixtures (`e2e/discom-packs.spec.ts`), written by the seed on the host as the
// table owner, afresh each run: per journey project, a confirmed rooftop order of company 1 under
// PM Surya Ghar, of a customer of its own, and its project run by the Project Manager, with the
// subsidy flow at feasibility: the portal registration sent and approved, the sanctioned load
// recorded and the load letter filed (J3), the feasibility gate not sent yet and no pack. Fixed
// ids, so a run replaces the last (its packs and their PDFs with it); the guards are set aside only
// for these rows, which no command could write in one go.
// Every name here is a test value for these journeys alone.
import { asMigrator, tierId } from '@shakti/db/testing';
import { DISCOM_PACK_JOURNEY, PROJECTS } from '../support/users';

const P = '01990000-0000-7000-8000-0000e2a1';
const id = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;

/** Makes the pack journeys' projects again. */
export async function ensureDiscomPackJourneys(people: {
  executive: string;
  projectManager: string;
  gm: string;
}): Promise<void> {
  const e = DISCOM_PACK_JOURNEY.entityId;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const like = `${P}%`;
      const packs = tx`select file_id from discom_packs where project_id::text like ${like}`;
      await tx`delete from files where purpose = 'discom_pack_pdf' and id in (${packs})`;
      await tx`delete from discom_packs where project_id::text like ${like}`;
      await tx`delete from subsidy_gate_events where project_id::text like ${like}`;
      await tx`delete from subsidy_gates where project_id::text like ${like}`;
      await tx`delete from subsidy_applications where project_id::text like ${like}`;
      await tx`delete from projects where id::text like ${like}`;
      await tx`delete from sales_orders where id::text like ${like}`;
      await tx`delete from documents where id::text like ${like}`;
      await tx`delete from files where id::text like ${like}`;
      for (const [i, project] of PROJECTS.entries()) {
        const account = id(0x0010 + i);
        const site = id(0x0020 + i);
        const order = id(0x0030 + i);
        const projectId = DISCOM_PACK_JOURNEY.projectIds[project];
        const application = id(0x0200 + i);
        const projectNo = DISCOM_PACK_JOURNEY.projectNo[project];
        await tx`insert into accounts (id, type, name, created_by)
          values (${account}, 'household', ${DISCOM_PACK_JOURNEY.customer}, ${people.executive})
          on conflict (id) do nothing`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${id(0x0040 + i)}, ${account}, ${e}, ${people.executive}, ${people.executive})
          on conflict (id) do nothing`;
        await tx`insert into customer_sites (id, account_id, type, village, district, pin, state_code,
                   created_by)
          values (${site}, ${account}, 'rooftop', ${DISCOM_PACK_JOURNEY.village}, 'Jaipur', '302029', '08',
                  ${people.executive})
          on conflict (id) do nothing`;
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                   tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                   tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
          values (${order}, ${e}, ${projectNo.replace('/PRJ/', '/SO/')}, '2098-99', ${account}, 'household',
                  ${site}, ${tierId('retail')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0,
                  now(), ${people.executive}, ${people.executive})`;
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                   segment, scheme, flow, owner_id, created_by)
          values (${projectId}, ${e}, ${projectNo}, '2098-99', ${order}, ${account}, ${site},
                  'residential_rooftop', 'pm_surya_ghar', 'surya_ghar', ${people.projectManager},
                  ${people.projectManager})`;
        await tx`insert into subsidy_applications (id, entity_id, project_id, state, portal_application_no,
                   consumer_no, discom, sanctioned_load_kw, registered_on, created_by)
          values (${application}, ${e}, ${projectId}, 'feasibility', ${`JRN-RJ-${String(51 + i)}`},
                  ${`JRN${String(5100 + i)}`}, 'Journey electricity company', ${DISCOM_PACK_JOURNEY.load},
                  '2026-04-02', ${people.projectManager})`;
        const registration = id(0x0300 + i);
        await tx`insert into subsidy_gates (id, entity_id, application_id, project_id, gate, position, state,
                   submitted_at, submitted_by, decided_at, decided_by)
          values (${registration}, ${e}, ${application}, ${projectId}, 'portal_registration', 1, 'approved',
                  '2026-04-02T05:00:00Z', ${people.projectManager}, '2026-04-05T05:00:00Z', ${people.gm}),
                 (${id(0x0310 + i)}, ${e}, ${application}, ${projectId}, 'feasibility', 2, 'pending',
                  null, null, null, null),
                 (${id(0x0320 + i)}, ${e}, ${application}, ${projectId}, 'net_metering', 3, 'pending',
                  null, null, null, null)`;
        await tx`insert into subsidy_gate_events (id, entity_id, gate_id, project_id, event, from_state,
                   to_state, actor_id, at)
          values (${id(0x0400 + i)}, ${e}, ${registration}, ${projectId}, 'submit', 'pending', 'submitted',
                  ${people.projectManager}, '2026-04-02T05:00:00Z'),
                 (${id(0x0410 + i)}, ${e}, ${registration}, ${projectId}, 'approve', 'submitted', 'approved',
                  ${people.gm}, '2026-04-05T05:00:00Z')`;
        // J3: the feasibility stage's load letter, filed for the customer; never opened.
        const file = id(0x0500 + i);
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                    sha256, status, account_id, created_by)
          values (${file}, ${e}, 'customer_document', 'journeys', ${`journeys/${file}`},
                  'Load letter.png', 'image/png', 1, ${'f'.repeat(64)}, 'ready', ${account},
                  ${people.projectManager})`;
        await tx`insert into documents (id, entity_id, account_id, project_id, requirement_key, kind,
                                        file_id, sensitive, filed_by_kind, filed_by)
          values (${id(0x0600 + i)}, ${e}, ${account}, ${projectId}, 'sanctioned_load_letter',
                  'sanctioned_load_letter', ${file}, false, 'person', ${people.projectManager})`;
      }
    }),
  );
}
