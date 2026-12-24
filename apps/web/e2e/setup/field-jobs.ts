// F3's field job journey fixtures (`e2e/field-jobs.spec.ts`), written by the seed on the host as
// the table owner, afresh each run: per journey project, in company 1, a confirmed order of a
// customer of its own with its farmer-pumps project run by the Project Manager, the Field Engineer
// on it; the survey the engineer filled and submitted on the field app, with a site photo taken at
// a place and one with no position; the customer's signature on the handover step; and a delivery
// of the order whose arrival the engineer recorded in the app, with a photo taken at the site, from
// the stock journeys' godown. The photos' places and times are what the phone would have read.
// Fixed ids, so a run replaces the last.
// Every name and figure here is a test value for these journeys alone.
import { asMigrator, tierId } from '@shakti/db/testing';
import { createHash } from 'node:crypto';
import { fileStore } from '../../src/files/store';
import { solidPng } from '../support/png';
import { FIELD_JOBS_JOURNEY, PROJECTS, STOCK_JOURNEY } from '../support/users';

const P = '01990000-0000-7000-8000-0000e2f3';
const id = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;
const ACCOUNT = id(0x0001);
const LINK = id(0x0002);
const SITE = id(0x0003);

/** The pictures the phone took: a colour each, so one is told from another on the page. */
const PICTURES = {
  placed: solidPng(320, 240, [200, 215, 190]),
  unplaced: solidPng(320, 240, [215, 205, 185]),
  signed: solidPng(320, 120, [245, 245, 240]),
  arrived: solidPng(320, 240, [190, 205, 220]),
} as const;
const shaOf = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

const ANSWERS = {
  pumpType: 'submersible',
  drive: 'solar',
  pipeMaterial: 'hdpe',
  staticLevelM: 30,
  drawdownM: 5,
  deliveryHeightM: 2,
  pipeLengthM: 40,
  pipeInnerDiameterMm: 50,
  flowLph: 5000,
  remarks: 'Borewell beside the gate, clear of trees',
};

/** Makes the field job fixtures again. */
export async function ensureFieldJobJourneys(people: {
  executive: string;
  projectManager: string;
  fieldEngineer: string;
}): Promise<void> {
  const e = FIELD_JOBS_JOURNEY.entityId;
  const store = fileStore();
  if (store === undefined) throw new Error('no local file store for the field job journeys');
  const keyOf = (fileId: string) => `journey/${fileId}.png`;
  // The bytes again on every run: the local store may have been cleared since.
  for (const [i] of PROJECTS.entries()) {
    for (const [fileId, bytes] of [
      [id(0x0600 + i), PICTURES.placed],
      [id(0x0700 + i), PICTURES.unplaced],
      [id(0x0800 + i), PICTURES.signed],
      [id(0x0c00 + i), PICTURES.arrived],
    ] as const) {
      await store.put(keyOf(fileId), bytes, 'image/png');
    }
  }
  const engineer = people.fieldEngineer;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const like = `${P}%`;
      // Signatures and surveys are never removed by a request; the seed's own go.
      await tx`set local session_replication_role = replica`;
      const projects = tx`select id from projects where id::text like ${like}`;
      await tx`delete from project_signatures where project_id in (${projects})`;
      await tx`delete from survey_photos where project_id in (${projects})`;
      await tx`delete from surveys where project_id in (${projects})`;
      await tx`delete from project_assignments where project_id in (${projects})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from dispatches where id::text like ${like}`;
      await tx`delete from projects where id::text like ${like}`;
      await tx`delete from sales_orders where id::text like ${like}`;
      await tx`delete from files where id::text like ${like}`;
      await tx`set local session_replication_role = origin`;
      const [hub] = await tx<{ id: string }[]>`
        select id from warehouses where code = ${STOCK_JOURNEY.hub.code}`;
      if (hub === undefined) throw new Error('the stock journeys make the godown first');
      await tx`insert into accounts (id, type, name, created_by)
        values (${ACCOUNT}, 'farm', ${FIELD_JOBS_JOURNEY.customer}, ${people.executive})
        on conflict (id) do nothing`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${LINK}, ${ACCOUNT}, ${e}, ${people.executive}, ${people.executive})
        on conflict (id) do nothing`;
      await tx`insert into customer_sites (id, account_id, type, village, district, created_by)
        values (${SITE}, ${ACCOUNT}, 'borewell', 'Journey village', 'Ajmer', ${people.executive})
        on conflict (id) do nothing`;
      for (const [i, project] of PROJECTS.entries()) {
        const order = id(0x0100 + i);
        const projectId = FIELD_JOBS_JOURNEY.ids[project];
        const projectNo = FIELD_JOBS_JOURNEY.projects[project];
        const survey = id(0x0500 + i);
        const handover = id(0x0400 + i);
        const [placed, unplaced, signed] = [id(0x0600 + i), id(0x0700 + i), id(0x0800 + i)];
        const arrived = id(0x0c00 + i);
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
        await tx`insert into project_milestones (id, entity_id, project_id, position, key, title) values
          (${id(0x0300 + i)}, ${e}, ${projectId}, 1, 'survey', null),
          (${handover}, ${e}, ${projectId}, 2, 'handover', null)`;
        await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
          values (${id(0x0200 + 0x10 + i)}, ${e}, ${projectId}, ${engineer}, ${people.projectManager})`;
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                   status, captured_at, captured_lat, captured_lng, captured_accuracy_m, created_by) values
          (${placed}, ${e}, 'survey_photo', ${store.bucket}, ${keyOf(placed)}, 'site.png', 'image/png',
           ${PICTURES.placed.length}, ${shaOf(PICTURES.placed)}, 'ready', '2098-03-10T05:30:00Z', 26.91234, 75.78765, 8, ${engineer}),
          (${unplaced}, ${e}, 'survey_photo', ${store.bucket}, ${keyOf(unplaced)}, 'site.png',
           'image/png', ${PICTURES.unplaced.length}, ${shaOf(PICTURES.unplaced)}, 'ready', '2098-03-10T05:35:00Z', null, null, null, ${engineer}),
          (${signed}, ${e}, 'signature', ${store.bucket}, ${keyOf(signed)}, 'signature.png',
           'image/png', ${PICTURES.signed.length}, ${shaOf(PICTURES.signed)}, 'ready', '2098-03-12T09:00:00Z', 26.91234, 75.78765, 12, ${engineer}),
          (${arrived}, ${e}, 'arrival_photo', ${store.bucket}, ${keyOf(arrived)}, 'arrival.png',
           'image/png', ${PICTURES.arrived.length}, ${shaOf(PICTURES.arrived)}, 'ready', '2098-03-11T07:15:00Z', 26.91234, 75.78765, 6, ${engineer})`;
        // The delivery the engineer recorded as arrived in the app; its number is the company's next.
        await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id,
                   state, vehicle_no, driver_name, consignment_value, departed_at, delivered_at,
                   arrival_photo_file_id, created_by)
          select ${FIELD_JOBS_JOURNEY.dispatchIds[project]}, ${e}, coalesce(max(d.dispatch_no), 0) + 1,
                 'delivery', ${order}, ${hub.id}, 'delivered', 'RJ01JR1234', 'Journey driver', 0,
                 '2098-03-11T04:30:00Z', '2098-03-11T07:16:00Z', ${arrived}, ${people.projectManager}
            from dispatches d where d.entity_id = ${e}`;
        await tx`insert into surveys (id, entity_id, project_id, kind, engineer_id, answers_json, state,
                   submitted_at, submitted_by, created_by)
          values (${survey}, ${e}, ${projectId}, 'pump', ${engineer}, ${tx.json(ANSWERS)}, 'submitted',
                  '2098-03-10T06:00:00Z', ${engineer}, ${engineer})`;
        await tx`insert into survey_photos (id, entity_id, survey_id, project_id, file_id, requirement_code,
                   added_by, added_at) values
          (${id(0x0900 + i)}, ${e}, ${survey}, ${projectId}, ${placed}, 'site_photos', ${engineer},
           '2098-03-10T05:31:00Z'),
          (${id(0x0a00 + i)}, ${e}, ${survey}, ${projectId}, ${unplaced}, null, ${engineer},
           '2098-03-10T05:36:00Z')`;
        await tx`insert into project_signatures (id, entity_id, project_id, milestone_id, file_id,
                   signer_name, recorded_by, created_at)
          values (${id(0x0b00 + i)}, ${e}, ${projectId}, ${handover}, ${signed},
                  ${FIELD_JOBS_JOURNEY.signer}, ${engineer}, '2098-03-12T09:01:00Z')`;
      }
    }),
  );
}
