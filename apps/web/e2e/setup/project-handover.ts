// J11's handover journey fixtures (`e2e/project-handover.spec.ts`), written by the seed on the host
// as the table owner, afresh each run, in company 1, after the stock and dispatch journeys (the orders here left the stock journeys'
// godown with the dispatch journeys' pump, which has 24 months of warranty):
// - per journey project, a confirmed order of a customer of its own, delivered with two pumps by
//   serial, and its standard project with every step done, run by the Project Manager, who
//   completes it;
// - per journey project, a PM Surya Ghar project handed over five years ago whose maintenance
//   contract ends in 19 days (due for renewal), which the General Manager renews;
// - one PM Surya Ghar project whose contract ended 40 days ago, only ever shown;
// - one PM Surya Ghar project whose net meter's approval was sent, with a panel delivered by serial
//   whose item records no warranty months and no commissioning report filed, and one past that
//   approval that waits for the subsidy: the dialogs of both are opened and closed again.
// Fixed ids, so a run replaces the last with what a journey made; the guards are set aside only for
// these rows, which no command could write in one go. Every name here is a test value for these
// journeys alone.
import { asMigrator, tierId } from '@shakti/db/testing';
import { DISPATCH_IDS, HANDOVER_JOURNEY, PROJECTS, STOCK_JOURNEY } from '../support/users';

const P = '01990000-0000-7000-8000-0000e2eb';
const id = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;
const STEPS = ['survey', 'dispatch', 'install', 'commission', 'handover'];
/** Dispatch numbers well above any a journey reaches; the next one a journey makes follows. */
const DISPATCH_NO = 960_100;
/** Before every other journey's rows, as the visit journeys' projects are (`project-visits.ts`). */
const SEEDED_AT = '2026-04-01T04:30:00Z';

/** Makes the handover fixtures again. */
export async function ensureHandoverJourneys(people: {
  executive: string;
  projectManager: string;
}): Promise<void> {
  const e = HANDOVER_JOURNEY.entityId;
  const by = people.projectManager;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const like = `${P}%`;
      const projects = tx`select id from projects where id::text like ${like}`;
      await tx`delete from cmc_register where project_id in (${projects})`;
      await tx`delete from project_handovers where project_id in (${projects})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from discom_packs where project_id in (${projects})`;
      await tx`delete from subsidy_gate_events where project_id in (${projects})`;
      await tx`delete from subsidy_gates where project_id in (${projects})`;
      await tx`delete from subsidy_applications where project_id in (${projects})`;
      await tx`delete from projects where id::text like ${like}`;
      await tx`delete from dispatch_serials where id::text like ${like}`;
      await tx`delete from dispatch_lines where id::text like ${like}`;
      await tx`delete from dispatches where id::text like ${like}`;
      await tx`delete from serials where id::text like ${like}`;
      await tx`delete from sales_orders where id::text like ${like}`;
      await tx`delete from files where id::text like ${like}`;
      await tx`delete from customer_sites where id::text like ${like}`;
      await tx`delete from account_entities where id::text like ${like}`;
      await tx`delete from accounts where id::text like ${like}`;

      const [hub] = await tx<{ id: string }[]>`
        select id from warehouses where code = ${STOCK_JOURNEY.hub.code}`;
      if (hub === undefined) throw new Error('the stock journeys made no godown');
      const today = tx`(timezone('Asia/Kolkata', now()))::date`;

      /** A customer of company 1 with a site, and its confirmed order. */
      const customer = async (n: number, name: string, siteKind: string, soNo: string) => {
        const account = id(n);
        await tx`insert into accounts (id, type, name, created_by)
          values (${account}, 'farm', ${name}, ${people.executive})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${id(n + 1)}, ${account}, ${e}, ${people.executive}, ${people.executive})`;
        await tx`insert into customer_sites (id, account_id, type, village, district, pin, state_code,
                   created_by)
          values (${id(n + 2)}, ${account}, ${siteKind}, ${HANDOVER_JOURNEY.village}, 'Jaipur', '303301',
                  '08', ${people.executive})`;
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                   tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                   tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
          values (${id(n + 3)}, ${e}, ${soNo}, '2098-99', ${account}, 'farm', ${id(n + 2)},
                  ${tierId('retail')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(),
                  ${people.executive}, ${people.executive})`;
        return { account, site: id(n + 2), order: id(n + 3) };
      };

      /** A PM Surya Ghar project handed over on `startsOn`, with its contract in `state`. */
      const rooftop = async (
        n: number,
        projectId: string,
        projectNo: string,
        name: string,
        endsIn: number,
        state: 'due' | 'expired',
      ) => {
        const c = await customer(n, name, 'rooftop', projectNo.replace('/PRJ/', '/SO/'));
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                   segment, scheme, flow, state, owner_id, created_by)
          values (${projectId}, ${e}, ${projectNo}, '2098-99', ${c.order}, ${c.account}, ${c.site},
                  'residential_rooftop', 'pm_surya_ghar', 'surya_ghar', 'active', ${by}, ${by})`;
        // Five years less a day before the contract's end: the day it was handed over, 10:00 in India.
        const startsOn = tx`(${today} + ${endsIn}::integer - interval '5 years' + interval '1 day')::date`;
        const handedOverAt = tx`((${startsOn})::timestamp + interval '10 hours') at time zone 'Asia/Kolkata'`;
        await tx`update projects set handed_over_at = ${handedOverAt} where id = ${projectId}`;
        await tx`insert into project_handovers (id, entity_id, project_id, handed_over_at, handed_over_by,
                   warranty_basis, serials_registered, kit_requested_at)
          values (${id(n + 4)}, ${e}, ${projectId}, ${handedOverAt}, ${by}, 'handover', 0, ${handedOverAt})`;
        // Every year's reminder went; nothing is left to remind of.
        await tx`insert into cmc_register (id, entity_id, project_id, starts_on, ends_on, term_years, state,
                   state_changed_at, reminded_year, created_by)
          values (${id(n + 5)}, ${e}, ${projectId}, ${startsOn}, (${today} + ${endsIn}::integer)::date, 5,
                  ${state}, now(), 5, ${by})`;
      };

      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                  status, created_by)
        values (${id(0x0001)}, ${e}, 'arrival_photo', 'journeys', ${`journeys/${id(0x0001)}`},
                'Arrival.png', 'image/png', 1, ${'b'.repeat(64)}, 'ready', ${by})`;

      for (const [i, project] of PROJECTS.entries()) {
        // The standard project the Project Manager completes, and its order's delivered pumps.
        const projectNo = HANDOVER_JOURNEY.completed[project];
        const projectId = HANDOVER_JOURNEY.completedIds[project];
        const c = await customer(
          0x0200 + i * 0x10,
          `${HANDOVER_JOURNEY.customer} ${String(i + 1)}`,
          'borewell',
          projectNo.replace('/PRJ/', '/SO/'),
        );
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                   segment, scheme, flow, owner_id, created_by)
          values (${projectId}, ${e}, ${projectNo}, '2098-99', ${c.order}, ${c.account}, ${c.site},
                  'farmer_pumps', 'none', 'standard', ${by}, ${by})`;
        for (const [position, key] of STEPS.entries()) {
          await tx`insert into project_milestones (id, entity_id, project_id, position, key, state, done_at,
                     done_by)
            values (${id(0x0300 + i * 0x10 + position)}, ${e}, ${projectId}, ${position + 1}, ${key}, 'done',
                    now(), ${by})`;
        }
        const dispatch = id(0x0400 + i);
        const line = id(0x0410 + i);
        await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id,
                   state, consignment_value, departed_at, delivered_at, arrival_photo_file_id, created_by)
          values (${dispatch}, ${e}, ${DISPATCH_NO + i}, 'delivery', ${c.order}, ${hub.id}, 'delivered', 1.00,
                  now() - interval '3 days', now() - interval '3 days', ${id(0x0001)}, ${by})`;
        await tx`insert into dispatch_lines (id, entity_id, dispatch_id, position, item_id, qty, qty_picked,
                   created_by)
          values (${line}, ${e}, ${dispatch}, 1, ${DISPATCH_IDS.pump}, 2, 2, ${by})`;
        for (const n of [1, 2]) {
          const serial = id(0x0500 + i * 0x10 + n);
          await tx`insert into serials (id, entity_id, item_id, serial_no, state, account_id, delivered_at,
                     warranty_until, created_by)
            values (${serial}, ${e}, ${DISPATCH_IDS.pump},
                    ${`${HANDOVER_JOURNEY.serialPrefix[project]}${String(n)}`}, 'with_customer', ${c.account},
                    now() - interval '3 days', ((now() - interval '3 days') + interval '24 months')::date, ${by})`;
          await tx`insert into dispatch_serials (id, entity_id, dispatch_id, dispatch_line_id, serial_id,
                     created_by)
            values (${id(0x0600 + i * 0x10 + n)}, ${e}, ${dispatch}, ${line}, ${serial}, ${by})`;
        }

        // The PM Surya Ghar project whose contract the General Manager renews.
        await rooftop(
          0x0700 + i * 0x10,
          id(0x0110 + i),
          HANDOVER_JOURNEY.due[project],
          HANDOVER_JOURNEY.rooftop[project],
          19,
          'due',
        );
      }
      await rooftop(
        0x0800,
        id(0x0120),
        HANDOVER_JOURNEY.ended,
        HANDOVER_JOURNEY.endedCustomer,
        -40,
        'expired',
      );

      /**
       * A PM Surya Ghar project whose flow is at `stage`, its earlier gates approved. It is dated
       * long ago, so it pushes no other journey's project off the first page of the Projects list.
       */
      const applied = async (
        n: number,
        projectId: string,
        projectNo: string,
        stage: 'net_metering' | 'dbt_tracking',
      ) => {
        const c = await customer(
          n,
          HANDOVER_JOURNEY.customer,
          'rooftop',
          projectNo.replace('/PRJ/', '/SO/'),
        );
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                   segment, scheme, flow, state, owner_id, created_by, created_at, updated_at)
          values (${projectId}, ${e}, ${projectNo}, '2098-99', ${c.order}, ${c.account}, ${c.site},
                  'residential_rooftop', 'pm_surya_ghar', 'surya_ghar', 'active', ${by}, ${by},
                  ${SEEDED_AT}, ${SEEDED_AT})`;
        const application = id(n + 6);
        await tx`insert into subsidy_applications (id, entity_id, project_id, state, portal_application_no,
                   consumer_no, discom, sanctioned_load_kw, sanctioned_load_locked_at, registered_on, created_by)
          values (${application}, ${e}, ${projectId}, ${stage}, ${`JRN-RJ-${projectNo.slice(-4)}`},
                  ${`JRN${projectNo.slice(-4)}`}, 'Journey electricity company', '3.00',
                  '2026-04-10T05:00:00Z', '2026-04-02', ${by})`;
        for (const [i, gate] of ['portal_registration', 'feasibility', 'net_metering'].entries()) {
          const waits = gate === stage;
          await tx`insert into subsidy_gates (id, entity_id, application_id, project_id, gate, position, state,
                     submitted_at, submitted_by, decided_at, decided_by)
            values (${id(n + 7 + i)}, ${e}, ${application}, ${projectId}, ${gate}, ${i + 1},
                    ${waits ? 'submitted' : 'approved'}, '2026-04-02T05:00:00Z', ${by},
                    ${waits ? null : '2026-04-10T05:00:00Z'}, ${waits ? null : people.executive})`;
        }
        return c;
      };

      const net = await applied(
        0x0820,
        HANDOVER_JOURNEY.netMeterId,
        HANDOVER_JOURNEY.netMeter,
        'net_metering',
      );
      await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id,
                 state, consignment_value, departed_at, delivered_at, arrival_photo_file_id, created_by)
        values (${id(0x0830)}, ${e}, ${DISPATCH_NO + PROJECTS.length}, 'delivery', ${net.order}, ${hub.id},
                'delivered', 1.00, now() - interval '3 days', now() - interval '3 days', ${id(0x0001)}, ${by})`;
      await tx`insert into dispatch_lines (id, entity_id, dispatch_id, position, item_id, qty, qty_picked,
                 created_by)
        values (${id(0x0831)}, ${e}, ${id(0x0830)}, 1, ${DISPATCH_IDS.panel}, 1, 1, ${by})`;
      await tx`insert into serials (id, entity_id, item_id, serial_no, state, account_id, delivered_at,
                 warranty_until, created_by)
        values (${id(0x0832)}, ${e}, ${DISPATCH_IDS.panel}, 'JHS-NM-1', 'with_customer', ${net.account},
                now() - interval '3 days', null, ${by})`;
      await tx`insert into dispatch_serials (id, entity_id, dispatch_id, dispatch_line_id, serial_id, created_by)
        values (${id(0x0833)}, ${e}, ${id(0x0830)}, ${id(0x0831)}, ${id(0x0832)}, ${by})`;
      await applied(
        0x0840,
        HANDOVER_JOURNEY.creditWaitsId,
        HANDOVER_JOURNEY.creditWaits,
        'dbt_tracking',
      );
    }),
  );
}
