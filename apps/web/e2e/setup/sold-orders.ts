// The orders of `e2e/sold-orders.spec.ts`, written by the seed on the host as the table owner after
// the converting journeys: per journey project, in company 2, a farmer with a pump order whose
// project is finished and another whose project is at its installation with a visit confirmed in
// three days, and a home with a rooftop project that waits for the electricity company. Each comes
// from a lead of that project's converter, who is named on none of the projects. A run starts with
// no claim raised. Every name, number and amount is a test value for this journey alone.
import { newId, SYSTEM_WORKERS_PRINCIPAL_ID } from '@shakti/contracts';
import { asMigrator, tierId } from '@shakti/db/testing';
import { SOLD_ORDER_JOURNEY as j } from '../sold-orders-fixtures';
import { PROJECTS } from '../support/users';

type Migrator = Parameters<Parameters<typeof asMigrator>[0]>[0];
type Tx = Parameters<Parameters<Migrator['begin']>[1]>[0];

const PUMP_STEPS = ['survey', 'dispatch', 'install', 'commission', 'handover'] as const;
/** An order long made, so it stands last in every list of the company. */
const MADE = '2025-01-15T05:00:00Z';

interface Sale {
  orderId: string;
  orderNo: string;
  account: string;
  site: string;
  pipeline: 'farmer_pumps' | 'residential_rooftop';
  item: string;
}

/** The won lead, the order made from its quote, one product delivered and the order's project. */
async function sale(
  tx: Tx,
  s: Sale,
  people: { executive: string; converter: string },
  project: { flow: 'standard' | 'surya_ghar'; done: number },
): Promise<string> {
  const e = j.entityId;
  const [lead, quoteId, dispatchId, projectId] = [newId(), newId(), newId(), newId()];
  const rooftop = project.flow === 'surya_ghar';
  await tx`insert into opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id, state,
             owner_id, created_by, created_at)
    select ${lead}, ${e}, ${s.account}, ${s.site}, st.pipeline_id, st.id, 'won',
           ${people.converter}, ${people.converter}, ${MADE}
      from pipeline_stages st join pipelines p on p.id = st.pipeline_id
     where p.key = ${s.pipeline} and p.entity_id is null and st.kind = 'won'
     order by st.position limit 1`;
  await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, site_id, tier_id,
             price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, state, accepted_via,
             subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by, created_at)
    values (${quoteId}, ${e}, ${s.orderNo.replace('/SO/', '/QT/')}, '2098-99', ${lead}, ${s.account},
            ${s.site}, ${tierId('retail')}, ${newId()}, ${rooftop ? 'pm_surya_ghar' : 'none'}, '08', 'intra',
            '2025-01-30T05:00:00Z', 'accepted', 'whatsapp_reply', 8421.5, 0, 0, 0, 0, 0, 8421.5,
            ${people.converter}, ${MADE})`;
  await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id,
             account_type, site_id, tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst,
             sgst, igst, tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by, created_at)
    values (${s.orderId}, ${e}, ${s.orderNo}, '2098-99', ${quoteId}, ${lead}, ${s.account},
            ${rooftop ? 'household' : 'farm'}, ${s.site}, ${tierId('retail')}, '08', 'intra', 'dispatched',
            8421.5, 0, 0, 0, 0, 0, 8421.5, ${MADE}, ${people.executive}, ${people.converter}, ${MADE})`;
  await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id, state,
             consignment_value, departed_at, delivered_at, arrival_photo_file_id, created_by, created_at)
    values (${dispatchId}, ${e}, ${7_000_000 + Number.parseInt(s.orderId.slice(-4), 16)}, 'delivery',
            ${s.orderId}, ${newId()}, 'delivered', 1, ${MADE}, '2025-01-20T06:00:00Z', ${newId()},
            ${people.executive}, ${MADE})`;
  await tx`insert into dispatch_lines (id, entity_id, dispatch_id, position, item_id, qty, qty_picked, created_by)
    values (${newId()}, ${e}, ${dispatchId}, 1, ${s.item}, 1, 1, ${people.executive})`;
  const finished = project.done === PUMP_STEPS.length;
  await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id, segment,
             scheme, flow, state, owner_id, created_by, created_at, state_changed_at, updated_at)
    values (${projectId}, ${e}, ${s.orderNo.replace('/SO/', '/PRJ/')}, '2098-99', ${s.orderId}, ${s.account},
            ${s.site}, ${rooftop ? 'residential_rooftop' : 'farmer_pumps'},
            ${rooftop ? 'pm_surya_ghar' : 'none'}, ${project.flow}, ${finished ? 'completed' : 'active'},
            ${people.executive}, ${people.executive}, ${MADE}, ${MADE}, ${MADE})`;
  if (!rooftop) {
    for (const [i, key] of PUMP_STEPS.entries()) {
      const done = i < project.done;
      await tx`insert into project_milestones (id, entity_id, project_id, position, key, state, done_at, done_by)
        values (${newId()}, ${e}, ${projectId}, ${i + 1}, ${key}, ${done ? 'done' : 'open'},
                ${done ? MADE : null}, ${done ? people.executive : null})`;
    }
  }
  return projectId;
}

export async function ensureSoldOrderJourneys(
  executive: string,
  converterIds: readonly string[],
): Promise<void> {
  const e = j.entityId;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const orders = Object.values(j.orders).flatMap((o) => Object.values(o.id));
      await tx`delete from notifications where subject_id in (
        select id from warranty_claims where sales_order_id = any(${orders}::uuid[]))`;
      await tx`delete from warranty_claims where sales_order_id = any(${orders}::uuid[])`;
      for (const [i, project] of PROJECTS.entries()) {
        const [made] = await tx<{ id: string }[]>`
          select id from sales_orders where id = ${j.orders.going.id[project]}`;
        const converter = converterIds[i];
        if (converter === undefined) throw new Error('the converters come first');
        if (made !== undefined) continue;
        const people = { executive, converter };
        const item = j.item[project];
        await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked, is_active, created_at)
          values (${item.id}, ${item.sku}, ${item.name}, 'pump', '8413', 'nos', true, false, ${MADE})`;
        const [farmSite, homeSite] = [newId(), newId()];
        for (const who of [
          { of: j.farm, type: 'farm', site: farmSite, siteType: 'borewell' },
          { of: j.home, type: 'household', site: homeSite, siteType: 'rooftop' },
        ]) {
          const account = who.of.account[project];
          await tx`insert into accounts (id, type, name, created_by, created_at)
            values (${account}, ${who.type}, ${who.of.customer[project]}, ${converter}, ${MADE})`;
          await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by, created_at)
            values (${newId()}, ${account}, ${e}, ${converter}, ${converter}, ${MADE})`;
          await tx`insert into customer_sites (id, account_id, type, village, district, pin, created_by)
            values (${who.site}, ${account}, ${who.siteType}, 'Journey sold village', 'Jaipur', '303703', ${converter})`;
        }
        const pump = { account: j.farm.account[project], site: farmSite, item: item.id } as const;
        await sale(
          tx,
          {
            ...pump,
            orderId: j.orders.finished.id[project],
            orderNo: j.orders.finished.no[project],
            pipeline: 'farmer_pumps',
          },
          people,
          { flow: 'standard', done: PUMP_STEPS.length },
        );
        const going = await sale(
          tx,
          {
            ...pump,
            orderId: j.orders.going.id[project],
            orderNo: j.orders.going.no[project],
            pipeline: 'farmer_pumps',
          },
          people,
          { flow: 'standard', done: 2 },
        );
        await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at,
                   ends_at, state, confirmed_at, confirmed_by, proposed_by, created_by)
          select ${newId()}, ${e}, ${going}, pm.id, ${executive}, now() + interval '3 days',
                 now() + interval '3 days 2 hours', 'confirmed', now(), ${executive}, ${executive}, ${executive}
            from project_milestones pm where pm.project_id = ${going} and pm.key = 'install'`;
        const rooftop = await sale(
          tx,
          {
            account: j.home.account[project],
            site: homeSite,
            item: item.id,
            orderId: j.orders.rooftop.id[project],
            orderNo: j.orders.rooftop.no[project],
            pipeline: 'residential_rooftop',
          },
          people,
          { flow: 'surya_ghar', done: 0 },
        );
        const application = newId();
        await tx`insert into subsidy_applications (id, entity_id, project_id, state, portal_application_no,
                   consumer_no, discom, sanctioned_load_kw, registered_on, created_by, state_changed_at)
          values (${application}, ${e}, ${rooftop}, 'feasibility', ${`${j.hidden.portalNo}-${String(i)}`},
                  ${`${j.hidden.consumerNo}-${String(i)}`}, 'Journey electricity company', 5, '2025-01-21',
                  ${executive}, ${MADE})`;
        // The paper its papers go with, so that nothing of ours stands before the company's answer.
        await tx`insert into documents (id, entity_id, account_id, project_id, requirement_key, kind,
                   file_id, sensitive, filed_by_kind, filed_by, filed_at)
          values (${newId()}, ${e}, ${j.home.account[project]}, ${rooftop}, 'sanctioned_load_letter',
                  'sanctioned_load_letter', ${newId()}, false, 'person', ${executive}, ${MADE})`;
        for (const [position, gate] of [
          'portal_registration',
          'feasibility',
          'net_metering',
        ].entries()) {
          const state = (['approved', 'submitted', 'pending'] as const)[position] ?? 'pending';
          // Whoever approves is never who submitted, and the converter is named on nothing of it.
          await tx`insert into subsidy_gates (id, entity_id, application_id, project_id, gate, position, state,
                     submitted_at, submitted_by, decided_at, decided_by)
            values (${newId()}, ${e}, ${application}, ${rooftop}, ${gate}, ${position + 1}, ${state},
                    ${state === 'pending' ? null : MADE}, ${state === 'pending' ? null : SYSTEM_WORKERS_PRINCIPAL_ID},
                    ${state === 'approved' ? MADE : null}, ${state === 'approved' ? executive : null})`;
        }
      }
      // The visit stays three days away on every run.
      await tx`update schedule_slots s
                  set starts_at = now() + interval '3 days', ends_at = now() + interval '3 days 2 hours'
                 from projects p
                where p.id = s.project_id
                  and p.sales_order_id = any(${Object.values(j.orders.going.id)}::uuid[])`;
    }),
  );
}
