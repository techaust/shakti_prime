// DP1's privacy journey fixtures (`e2e/privacy.spec.ts`), written by the seed on the host as the
// table owner: per project, a customer of company 1 with one person and a phone, whose cases the
// Executive logs; and a customer whose person the Executive erases, made again once a run has
// erased them (an erased person's name is empty, so the new one is the only one found). Every
// name and number is a test value. DP1b: that customer has a rooftop project under PM Surya Ghar
// with its subsidy application, which the erasure keeps and names with its reason.
import { newId } from '@shakti/contracts';
import { asMigrator, tierId } from '@shakti/db/testing';
import { PRIVACY_JOURNEY, PROJECTS, privacyJourneyOf } from '../support/users';

type Sql = Parameters<Parameters<typeof asMigrator>[0]>[0];

const ENTITY = PRIVACY_JOURNEY.entityId;

/**
 * DP1b: a confirmed rooftop order of the customer, its project and the project's subsidy
 * application, numbered afresh for each customer made. Written with the guards set aside, as J4's
 * subsidy fixtures are, since no command writes them in one go.
 */
async function addSubsidyProject(m: Sql, account: string, by: string): Promise<void> {
  const site = newId();
  const order = newId();
  const project = newId();
  const n = order.replaceAll('-', '').slice(-8);
  await m.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`insert into customer_sites (id, account_id, type, village, district, created_by)
      values (${site}, ${account}, 'rooftop', 'Journey privacy village', 'Jaipur', ${by})`;
    await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
               tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
               tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
      values (${order}, ${ENTITY}, ${`JRN/SO/2098-99/${n}`}, '2098-99', ${account}, 'farm', ${site},
              ${tierId('retail')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(), ${by}, ${by})`;
    await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
               segment, scheme, flow, owner_id, created_by)
      values (${project}, ${ENTITY}, ${`JRN/PRJ/2098-99/${n}`}, '2098-99', ${order}, ${account}, ${site},
              'residential_rooftop', 'pm_surya_ghar', 'surya_ghar', ${by}, ${by})`;
    await tx`insert into subsidy_applications (id, entity_id, project_id, state, discom, created_by)
      values (${newId()}, ${ENTITY}, ${project}, 'survey', 'Journey electricity company', ${by})`;
  });
}

async function ensurePerson(
  m: Sql,
  farm: string,
  person: string,
  phone: string,
  by: string,
  withSubsidy = false,
): Promise<void> {
  const [found] = await m<{ account: string; projects: number }[]>`
    select ac.account_id as account,
           (select count(*)::int from projects p where p.account_id = ac.account_id) as projects
      from contacts c join account_contacts ac on ac.contact_id = c.id
     where c.name = ${person} limit 1`;
  if (found) {
    // A person made before DP1b's journey had a project is given one.
    if (withSubsidy && found.projects === 0) await addSubsidyProject(m, found.account, by);
    return;
  }
  const account = newId();
  const contact = newId();
  await m`insert into accounts (id, type, name, created_by) values (${account}, 'farm', ${farm}, ${by})`;
  await m`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${newId()}, ${account}, ${ENTITY}, ${by}, ${by})`;
  await m`insert into contacts (id, name, created_by) values (${contact}, ${person}, ${by})`;
  await m`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${account}, ${contact}, 'owner', ${by})`;
  // A number no earlier run's erased person still holds: the erasure removed theirs.
  await m`delete from contact_phones where e164 = ${phone}`;
  await m`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
          values (${newId()}, ${contact}, ${phone}, true, ${by})`;
  if (withSubsidy) await addSubsidyProject(m, account, by);
}

/** Makes the privacy fixtures. */
export async function ensurePrivacyJourneys(executiveId: string): Promise<void> {
  await asMigrator(async (m) => {
    for (const [i, project] of PROJECTS.entries()) {
      const j = privacyJourneyOf(project);
      await ensurePerson(m, j.farm, j.person, `+9198700001${String(i)}0`, executiveId);
      await ensurePerson(
        m,
        j.eraseFarm,
        j.erasePerson,
        `+9198700001${String(i)}1`,
        executiveId,
        true,
      );
    }
    // RCREF's officer, always the same, and none for Shakti Motor Pumps.
    const { officer, contactCompany, noOfficerCompany } = PRIVACY_JOURNEY;
    await m`insert into privacy_contacts (entity_id, name, email, phone, created_by)
            values (${contactCompany.entityId}, ${officer.name}, ${officer.email}, ${officer.phone}, ${executiveId})
            on conflict (entity_id) do update
              set name = excluded.name, email = excluded.email, phone = excluded.phone`;
    await m`delete from privacy_contacts where entity_id = ${noOfficerCompany.entityId}`;
    // A case of company 1 for the General Manager to read, once.
    const reader = privacyJourneyOf('desktop-light');
    const [found] = await m<{ id: string }[]>`
      select r.id from privacy_requests r join contacts c on c.id = r.contact_id
       where r.entity_id = ${ENTITY} and c.name = ${reader.person} and r.kind = 'grievance' limit 1`;
    if (!found) {
      // Received today in India, whose day turns at 18:30 UTC (`current_date` is the UTC day).
      await m`insert into privacy_requests (id, entity_id, kind, subject_kind, contact_id, details,
                received_on, due_on, state, created_by)
              select ${newId()}, ${ENTITY}, 'grievance', 'contact', c.id, 'Too many calls in a week',
                     (now() at time zone 'Asia/Kolkata')::date,
                     (now() at time zone 'Asia/Kolkata')::date + 30, 'received', ${executiveId}
                from contacts c where c.name = ${reader.person} limit 1`;
    }
  });
}
