// The journeys of the homes of the work (`e2e/home-work.spec.ts`), written by the seed on the host
// as the table owner, afresh each run: what the store, the projects, Accounts and HR have on Home's
// one working day (`e2e/setup/home.ts`), beside what that day holds already and in its company. The
// people are the journey's own; every row carries an id of this file, so a run replaces the last,
// and every name, number and amount is made up for these journeys.
import { asMigrator, tierId } from '@shakti/db/testing';
import { HOME_JOURNEY, HOME_WORK_JOURNEY as j } from '../support/users';

const E = HOME_JOURNEY.entityId;
const P = '01990000-0000-7000-8000-0000e2e8';
const id = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;
const FARMER = '01990000-0000-7000-8000-000000000401';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export interface HomeWorkPeople {
  store: string;
  stores: string;
  projects: string;
  engineer: string;
  accounts: string;
  hr: string;
  executive: string;
  /** Two more engineers, who do not sign in. */
  second: string;
  third: string;
}

type Tx = Parameters<Parameters<Parameters<typeof asMigrator>[0]>[0]['begin']>[1] extends (
  tx: infer T,
) => unknown
  ? T
  : never;

/** Takes the rows of an earlier run away. */
async function clear(tx: Tx): Promise<void> {
  const like = `${P}%`;
  for (const [table, key = 'id'] of [
    ['leave_balances'],
    ['leave_requests'],
    ['leave_types'],
    ['regularisations'],
    ['attendance_events'],
    ['expense_claims'],
    ['employees'],
    ['shifts'],
    ['payment_reminders'],
    ['tally_snapshots'],
    ['tally_vouchers'],
    ['tally_connector_companies', 'connector_id'],
    ['document_intakes'],
    ['document_requests'],
    ['qc_inspections'],
    ['checklists'],
    ['unavailability'],
    ['schedule_slots'],
    ['subsidy_gates'],
    ['subsidy_applications'],
    ['project_assignments'],
    ['project_milestones'],
    ['projects'],
    ['warranty_claims'],
    ['stock_count_lines'],
    ['stock_counts'],
    ['reorder_rules'],
    ['stock_balances'],
    ['dispatch_costs', 'dispatch_id'],
    ['dispatch_lines'],
    ['dispatches'],
    ['goods_receipts'],
    ['po_lines'],
    ['purchase_orders'],
    ['vendors'],
    ['dealer_outstanding'],
    ['dealer_terms'],
    ['payment_milestones'],
    ['sales_orders'],
    ['quotes'],
    ['tasks'],
    ['calls'],
    ['opportunities'],
    ['customer_sites'],
    ['account_contacts', 'account_id'],
    ['contact_phones'],
    ['contacts'],
    ['account_entities'],
    ['accounts'],
  ] as [string, string?][]) {
    await tx`delete from ${tx(table)} where ${tx(key)}::text like ${like}`;
  }
}

/** Adds the work to the day `homeAt` (`ensureHomeJourney()`). */
export async function ensureHomeWorkJourney(homeAt: string, p: HomeWorkPeople): Promise<void> {
  const at = new Date(homeAt);
  const t = (ms: number) => new Date(at.getTime() + ms);
  const day = (offset: number) =>
    new Date(at.getTime() + offset * DAY + 330 * MINUTE).toISOString().slice(0, 10);
  let n = 0;
  const next = () => id((n += 1));
  const fy = '2098-99';
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await clear(tx);
      const by = p.executive;
      const [stages, outcomes, hubs, items] = await Promise.all([
        tx<{ id: string }[]>`select id from pipeline_stages
                              where pipeline_id = ${FARMER} and kind = 'open' and archived_at is null
                              order by position`,
        tx<{ id: string }[]>`select id from call_dispositions
                              where entity_id is null and segment is null and archived_at is null
                              order by position limit 1`,
        tx<{ id: string; bin: string }[]>`
          select w.id, b.id as bin from warehouses w
            join lateral (select id from bins where warehouse_id = w.id and kind = 'storage'
                                              and archived_at is null order by created_at, id limit 1) b on true
           where w.archived_at is null order by w.created_at, w.id limit 3`,
        tx<{ id: string; hsn: string }[]>`
          select id, hsn from items where not is_serial_tracked and archived_at is null
           order by created_at, id limit 4`,
      ]);
      const stage = stages[1]?.id ?? stages[0]?.id ?? '';
      const [hub, counted, checked] = hubs;
      const [cable, clamp, pipe] = items;
      if (!hub || !counted || !checked || !cable || !clamp || !pipe) {
        throw new Error('Home’s work needs three stores with a bin and three items');
      }

      const customer = async (name: string, village: string, type: 'farm' | 'dealer' = 'farm') => {
        const [account, site, contact] = [next(), next(), next()];
        await tx`insert into accounts (id, type, name, created_by) values (${account}, ${type}, ${name}, ${by})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${next()}, ${account}, ${E}, null, ${by})`;
        await tx`insert into customer_sites (id, account_id, type, village, created_by)
          values (${site}, ${account}, 'borewell', ${village}, ${by})`;
        await tx`insert into contacts (id, name, created_by) values (${contact}, ${name}, ${by})`;
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${account}, ${contact}, 'owner', ${by})`;
        await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
          values (${next()}, ${contact}, ${`+9190000${String(80_000 + n)}`}, true, ${by})`;
        return { account, site, type };
      };
      type Customer = Awaited<ReturnType<typeof customer>>;
      let papers = 0;
      const number = (kind: string) => `HW/${kind}/${String(100 + (papers += 1))}`;

      // The store's own customers: a late callback, one at 13:00, and a quote that ends today.
      const own = async (who: Customer, due: number) => {
        const lead = next();
        await tx`insert into opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id, owner_id,
                                            team_id, state, created_at, updated_at, created_by)
          values (${lead}, ${E}, ${who.account}, ${who.site}, ${FARMER}, ${stage}, ${p.store}, null, 'open',
                  ${t(-3 * DAY)}, ${t(-3 * DAY)}, ${by})`;
        await tx`insert into calls (id, entity_id, opportunity_id, caller_id, direction, number_series,
                                    disposition_id, attempt_no, started_at)
          values (${next()}, ${E}, ${lead}, ${p.store}, 'outbound', 'manual', ${outcomes[0]?.id ?? ''}, 1,
                  ${t(-2 * DAY)})`;
        await tx`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, team_id, kind,
                                    due_at, state, done_at, created_by)
          values (${next()}, ${E}, ${lead}, ${who.account}, ${p.store}, null, 'callback', ${t(due)}, 'open', null, ${by})`;
        return lead;
      };
      await own(await customer(j.store.late, 'Bassi'), -30 * MINUTE);
      await own(await customer(j.store.next, 'Phagi'), 2 * HOUR);
      const ending = await customer(j.store.quote, 'Chaksu');
      const lead = await own(ending, 6 * HOUR);
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, site_id, tier_id,
                                   price_list_id, scheme, place_of_supply_state, supply_kind, valid_until,
                                   state, sent_at, subtotal, cgst, sgst, igst, tax_total, round_off,
                                   grand_total, created_by)
        values (${next()}, ${E}, ${number('Q')}, ${fy}, ${lead}, ${ending.account}, ${ending.site},
                ${tierId('retail')}, ${id(0xfff1)}, 'none', '08', 'intra', ${t(7 * HOUR)}, 'sent',
                ${t(-7 * DAY)}, 268000, 0, 0, 0, 0, 0, 268000, ${by})`;

      const order = async (who: Customer, total: number, confirmed: number): Promise<string> => {
        const made = next();
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id, tier_id,
                                           place_of_supply_state, supply_kind, state, confirmed_at, confirmed_by,
                                           subtotal, cgst, sgst, igst, tax_total, round_off, grand_total,
                                           created_at, created_by)
          values (${made}, ${E}, ${number('SO')}, ${fy}, ${who.account}, ${who.type},
                  ${who.type === 'farm' ? who.site : null}, ${tierId('retail')}, '08', 'intra', 'confirmed',
                  ${t(confirmed)}, ${by}, ${total}, 0, 0, 0, 0, 0, ${total}, ${t(confirmed)}, ${by})`;
        return made;
      };

      // Goods: four to pick, one to be collected, one that may leave for the other store.
      const [last] = await tx<{ n: number }[]>`
        select coalesce(max(dispatch_no), 0)::int as n from dispatches where entity_id = ${E}`;
      let dispatchNo = last?.n ?? 0;
      const dispatch = async (
        kind: 'delivery' | 'collect' | 'transfer',
        state: 'draft' | 'ready' | 'in_transit',
        so: string | null,
        changed: number,
        lines = 1,
      ) => {
        dispatchNo += 1;
        const made = next();
        await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id,
                                         to_warehouse_id, state, state_changed_at, consignment_value, departed_at,
                                         created_at, created_by)
          values (${made}, ${E}, ${dispatchNo}, ${kind}, ${so}, ${hub.id}, ${kind === 'transfer' ? counted.id : null},
                  ${state}, ${t(changed)}, ${kind === 'transfer' || state === 'draft' ? null : 9_000},
                  ${state === 'in_transit' ? t(changed) : null}, ${t(changed)}, ${by})`;
        if (kind === 'transfer') {
          await tx`insert into dispatch_costs (dispatch_id, entity_id, consignment_value)
            values (${made}, ${E}, 100)`;
        }
        for (const [k, item] of [cable, clamp, pipe].slice(0, lines).entries()) {
          await tx`insert into dispatch_lines (id, entity_id, dispatch_id, position, item_id, qty, qty_picked, created_by)
            values (${next()}, ${E}, ${made}, ${k + 1}, ${item.id}, 4, ${state === 'draft' ? 0 : 4}, ${by})`;
        }
      };
      const picks = [
        [j.stores.oldest, 'Sanganer', -19 * HOUR, 3],
        ['Shyam Lal', 'Bagru', -17 * HOUR, 2],
        ['Prem Devi', 'Phulera', -90 * MINUTE, 3],
        ['Bheru Lal', 'Dudu', -10 * MINUTE, 1],
      ] as const;
      for (const [name, village, since, lines] of picks) {
        await dispatch(
          'delivery',
          'draft',
          await order(await customer(name, village), 40_000, -2 * DAY),
          since,
          lines,
        );
      }
      const collects = await customer(j.store.collects, 'Jaipur');
      await dispatch('collect', 'ready', await order(collects, 52_000, -DAY), -70 * MINUTE, 2);
      await dispatch('transfer', 'ready', null, -40 * MINUTE, 2);

      // Orders on their way: past their day and not late yet, today, later; and what came in this
      // morning. The late order of the company is the day's own (`home.ts`), whose journeys count it.
      const vendor = next();
      await tx`insert into vendors (id, name, created_by) values (${vendor}, ${j.vendor}, ${by})`;
      const purchase = async (
        state: 'sent' | 'partially_received',
        expected: number,
        item: { id: string; hsn: string },
      ) => {
        const made = next();
        await tx`insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id, state, source,
                                              drafted_by, approved_by, approved_at, sent_at, sent_via, expected_at,
                                              vendor_state_code, place_of_supply_state_code, state_changed_at,
                                              created_at, created_by)
          values (${made}, ${E}, ${number('PO')}, ${vendor}, ${hub.id}, ${state}, 'manual', ${p.stores}, ${by},
                  ${t(-20 * DAY)}, ${t(-20 * DAY)}, 'by_hand', ${day(expected)}, '08', '08', ${t(-HOUR)},
                  ${t(-20 * DAY)}, ${by})`;
        await tx`insert into po_lines (id, po_id, entity_id, line_no, item_id, qty, purchase_unit, unit_factor, hsn,
                                       tax_rate_id, tax_rate_pct, created_by)
          values (${next()}, ${made}, ${E}, 1, ${item.id}, 60, 'nos', 1, ${item.hsn}, ${id(0xfff2)}, 18, ${by})`;
        return made;
      };
      const begun = await purchase('partially_received', -5, cable);
      await purchase('sent', 0, clamp);
      await purchase('sent', 3, pipe);
      await tx`insert into goods_receipts (id, entity_id, grn_no, po_id, warehouse_id, received_at, received_by, state,
                                           created_by)
        values (${next()}, ${E}, ${number('GRN')}, ${begun}, ${hub.id}, ${t(-80 * MINUTE)}, ${p.store}, 'posted', ${by})`;

      const stock = async (item: string, qty: number, level: number) => {
        await tx`insert into stock_balances (id, entity_id, warehouse_id, bin_id, item_id, qty_on_hand)
          values (${next()}, ${E}, ${hub.id}, ${hub.bin}, ${item}, ${qty})`;
        await tx`insert into reorder_rules (id, entity_id, item_id, warehouse_id, reorder_level, reorder_qty, created_by)
          values (${next()}, ${E}, ${item}, ${hub.id}, ${level}, 50, ${by})`;
      };
      await stock(cable.id, 12, 20);
      await stock(clamp.id, 40, 100);
      const count = async (
        place: { id: string; bin: string },
        state: 'counting' | 'review',
        found: readonly (number | null)[],
      ) => {
        const made = next();
        await tx`insert into stock_counts (id, entity_id, warehouse_id, scope, state, started_by, started_at, submitted_at)
          values (${made}, ${E}, ${place.id}, 'hub', ${state}, ${by}, ${t(-3 * HOUR)},
                  ${state === 'counting' ? null : t(-HOUR)})`;
        for (const [k, qty] of found.entries()) {
          await tx`insert into stock_count_lines (id, entity_id, count_id, bin_id, item_id, expected_qty, counted_qty,
                                                  counted_at, counted_by)
            values (${next()}, ${E}, ${made}, ${place.bin}, ${[cable, clamp, pipe][k]?.id ?? ''}, 0, ${qty},
                    ${qty === null ? null : t(-2 * HOUR)}, ${qty === null ? null : p.store})`;
        }
      };
      await count(counted, 'counting', [4, null, null]);
      await count(checked, 'review', [0, 2]);
      await tx`insert into warranty_claims (id, entity_id, claim_no, account_id, item_id, serial_id, reported_fault,
                                            state, state_changed_at, replacement_serial_id, vendor_id,
                                            supplier_rma_ref, created_by)
        values (${next()}, ${E}, ${number('WC')}, ${collects.account}, ${cable.id}, ${next()}, 'Does not start',
                'rma_raised', ${t(-12 * DAY)}, ${next()}, ${vendor}, 'HW-RMA', ${by})`;

      // Projects: the engineer's three visits, a clash of the second, the third away, one with no visit.
      const project = async (
        who: Customer,
        step: string | null,
        flow: 'standard' | 'surya_ghar' = 'standard',
      ) => {
        const made = next();
        const so = await order(who, 150_000, -9 * DAY);
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id, segment,
                                       scheme, flow, state, state_changed_at, owner_id, created_at, created_by)
          values (${made}, ${E}, ${number('PRJ')}, ${fy}, ${so}, ${who.account}, ${who.site},
                  ${flow === 'standard' ? 'farmer_pumps' : 'residential_rooftop'},
                  ${flow === 'standard' ? 'none' : 'pm_surya_ghar'}, ${flow}, 'active', ${t(-2 * DAY)}, ${p.projects},
                  ${t(-2 * DAY)}, ${by})`;
        if (step !== null) {
          await tx`insert into project_milestones (id, entity_id, project_id, position, key, state)
            values (${next()}, ${E}, ${made}, 1, ${step}, 'open')`;
        }
        return { id: made, so };
      };
      const visit = async (
        of: string,
        who: string,
        from: number,
        hours: number,
        state: 'confirmed' | 'done' | 'proposed' = 'confirmed',
      ) => {
        await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at, ends_at,
                                             state, proposed_by, confirmed_at, confirmed_by, done_at, done_by, created_by)
          values (${next()}, ${E}, ${of},
                  (select id from project_milestones where project_id = ${of} and state = 'open' limit 1), ${who},
                  ${t(from)}, ${t(from + hours * HOUR)}, ${state}, ${by},
                  ${state === 'proposed' ? null : t(from - DAY)}, ${state === 'proposed' ? null : by},
                  ${state === 'done' ? t(from + hours * HOUR) : null}, ${state === 'done' ? who : null}, ${by})`;
      };
      const job = await project(await customer(j.engineer.job, 'Bagru'), 'installation');
      const surveyed = await project(await customer('Kamal Singh', 'Chomu'), 'survey');
      const inspected = await project(await customer(j.projects.clash, 'Sikar'), 'installation');
      const second = await project(await customer('Girdhari Lal', 'Renwal'), 'survey');
      const tomorrow = await project(await customer(j.projects.tomorrow, 'Dudu'), 'survey');
      await project(await customer(j.projects.noVisit, 'Phulera'), 'installation');
      for (const of of [job, surveyed, tomorrow]) {
        await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
          values (${next()}, ${E}, ${of.id}, ${p.engineer}, ${by})`;
      }
      await visit(surveyed.id, p.engineer, -100 * MINUTE, 1, 'done');
      await visit(job.id, p.engineer, -20 * MINUTE, 2.5);
      await visit(inspected.id, p.second, 3 * HOUR, 1.5);
      await visit(second.id, p.second, 4.25 * HOUR, 1.5, 'proposed');
      await visit(tomorrow.id, p.engineer, DAY - HOUR, 1.5);
      await visit(inspected.id, p.second, DAY + 4 * HOUR, 2, 'proposed');
      await tx`insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind, note, created_by)
        values (${next()}, ${E}, ${p.third}, ${t(-DAY)}, ${t(DAY)}, 'other', 'A private reason', ${by})`;
      await dispatch('delivery', 'in_transit', job.so, -19 * HOUR, 2);

      const checklist = next();
      const points = ['earthing', 'plate'].map((key) => ({
        key,
        label: key === 'earthing' ? 'Earthing photo' : 'Pump plate photo',
        kind: 'photo_required',
        min: null,
        max: null,
      }));
      await tx`insert into checklists (id, entity_id, segment, step_key, version, items_json, published_by)
        values (${checklist}, ${E}, 'farmer_pumps', 'installation',
                (select coalesce(max(version), 0) + 1 from checklists
                  where entity_id = ${E} and segment = 'farmer_pumps' and step_key = 'installation'),
                ${tx.json(points)}, ${by})`;
      await tx`insert into qc_inspections (id, entity_id, project_id, milestone_id, checklist_id, answers_json,
                                           submitted_at, submitted_by)
        values (${next()}, ${E}, ${inspected.id},
                (select id from project_milestones where project_id = ${inspected.id} limit 1), ${checklist},
                ${tx.json([])}, ${t(-18 * HOUR)}, ${p.second})`;

      const roof = await customer(j.projects.subsidy, 'Jobner');
      for (const [who, state, gate] of [
        [roof, 'portal_registration', 'pending'],
        [await customer('Geeta Saini', 'Dudu'), 'feasibility', 'submitted'],
        [await customer('Harish Kumar', 'Sanganer'), 'net_metering', 'submitted'],
      ] as const) {
        const made = await project(who, null, 'surya_ghar');
        const application = next();
        await tx`insert into subsidy_applications (id, entity_id, project_id, state, state_changed_at, created_by)
          values (${application}, ${E}, ${made.id}, ${state}, ${t(-DAY)}, ${by})`;
        await tx`insert into subsidy_gates (id, entity_id, application_id, project_id, gate, position, state,
                                            state_changed_at, submitted_at, submitted_by)
          values (${next()}, ${E}, ${application}, ${made.id}, ${state}, 1, ${gate}, ${t(-DAY)},
                  ${gate === 'pending' ? null : t(-DAY)}, ${gate === 'pending' ? null : by})`;
        if (who !== roof) continue;
        const ask = next();
        await tx`insert into document_requests (id, entity_id, project_id, account_id, step_key, requirement_keys,
                                                requested_on, requested_at, requested_by)
          values (${ask}, ${E}, ${made.id}, ${who.account}, 'feasibility', array['electricity_bill']::text[],
                  ${day(-1)}, ${t(-DAY)}, ${by})`;
        await tx`insert into document_intakes (id, entity_id, request_id, project_id, account_id, thread_id, message_id,
                                               source_file_id, masked_file_id, sender_is_customer, sensitive, state,
                                               classified_at, created_at, created_by)
          values (${next()}, ${E}, ${ask}, ${made.id}, ${who.account}, ${next()}, ${next()}, ${next()}, ${next()}, true,
                  false, 'masked', ${t(-17 * HOUR)}, ${t(-17 * HOUR)}, ${by})`;
      }

      // Money: a dealer over the limit, receipts with no order, a check of Tally held back.
      const dealer = await customer(j.accounts.dealer, 'Kotputli', 'dealer');
      await tx`insert into dealer_terms (id, entity_id, account_id, credit_limit, credit_days, created_by)
        values (${next()}, ${E}, ${dealer.account}, 200000, 30, ${by})`;
      await tx`insert into dealer_outstanding (id, entity_id, account_id, outstanding, as_of, entered_by)
        values (${next()}, ${E}, ${dealer.account}, 215000, ${day(0)}, ${by})`;
      // A reminder of this morning, for the oldest money the day has past its date: no money of its
      // own, since the day's journeys add that up.
      const [owed] = await tx<{ id: string; order: string; account: string; amount: string }[]>`
        select m.id, m.sales_order_id as order, o.account_id as account, m.amount::text as amount
          from payment_milestones m join sales_orders o on o.id = m.sales_order_id
         where m.entity_id = ${E} and m.state = 'due' order by m.due_on, m.id limit 1`;
      if (owed === undefined) throw new Error('Home’s day has no money past its date');
      await tx`insert into payment_reminders (id, entity_id, payment_milestone_id, sales_order_id, account_id,
                                              days_after_due, reminded_on, amount_due, with_upi, thread_id, message_id,
                                              created_by, created_at)
        values (${next()}, ${E}, ${owed.id}, ${owed.order}, ${owed.account}, 71, ${day(0)}, ${owed.amount}, true,
                ${next()}, ${next()}, ${by}, ${t(-50 * MINUTE)})`;
      const connector = next();
      const book = 'Home journey book';
      await tx`insert into tally_connector_companies (connector_id, tally_company, entity_id, reachable, reported_at, created_by)
        values (${connector}, ${book}, ${E}, true, ${t(-20 * MINUTE)}, ${by})`;
      for (const [k, [type, amount]] of (
        [
          ['receipt', 42_000],
          ['receipt', 18_500],
          ['sales', 64_000],
        ] as const
      ).entries()) {
        await tx`insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id, type, type_name,
                                             voucher_no, voucher_date, party_name, amount, is_cancelled, is_optional,
                                             payload_json, state, state_changed_at, received_at, updated_at)
          values (${next()}, ${E}, ${book}, ${connector}, ${id(0xfe00 + k)}, 1, ${type}, ${type}, ${`HW-${String(k)}`},
                  ${day(-2)}, 'Counter sale', ${amount}, false, false, ${tx.json({})}, 'unlinked',
                  ${t(-2 * DAY + k * HOUR)}, ${t(-2 * DAY + k * HOUR)}, ${t(-2 * DAY)})`;
      }
      await tx`insert into tally_snapshots (id, entity_id, tally_company, connector_id, as_of, from_date, guid_count, live,
                                            tombstoned, missing, reappeared, state, held_guids, compared_at, created_at)
        values (${next()}, ${E}, ${book}, ${connector}, ${t(-HOUR)}, ${day(-30)}, 10, 48, 0, 0, 0, 'held',
                ${Array.from({ length: 38 }, (_, k) => `gone-${String(k)}`)}, ${t(-HOUR)}, ${t(-HOUR)})`;

      // People: the engineer and four more, with leave, corrections and a check-in to look at.
      const [shift, leaveType] = [next(), next()];
      await tx`insert into shifts (id, entity_id, name, start_time, end_time, lunch_min, grace_min, weekly_off_days, archived_at, created_by)
        values (${shift}, ${E}, 'Home work shift', '09:00', '18:00', 60, 15, '{}', ${t(0)}, ${by})`;
      await tx`insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid, archived_at, created_by)
        values (${leaveType}, ${E}, 'Home work leave', 12, false, true, ${t(0)}, ${by})`;
      const event = async (
        who: string,
        type: 'office_in' | 'office_out',
        when: number,
        review = false,
      ) => {
        await tx`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat, lng, accuracy_m,
                                                distance_m, within_geofence, needs_review, selfie_file_id, created_by)
          values (${next()}, ${E}, ${who}, ${type}, ${t(when)}, 26.9, 75.8, 10, ${review ? 2300 : 5}, ${!review},
                  ${review}, ${next()}, ${by})`;
      };
      const employee = async (name: string, user: string | null, isIn = true) => {
        const made = next();
        await tx`insert into employees (id, entity_id, name, shift_id, user_id, manager_id, joined_on, active, created_by)
          values (${made}, ${E}, ${name}, ${shift}, ${user}, null, ${day(-400)}, true, ${by})`;
        if (isIn) await event(made, 'office_in', -114 * MINUTE);
        return made;
      };
      const engineer = await employee(j.engineer.name, p.engineer);
      const asks = await employee(j.hr.asks, null);
      const alsoAsks = await employee(j.hr.alsoAsks, null);
      const corrects = await employee('Lokesh Meena', null);
      await employee(j.hr.notIn, p.third, false);
      await event(corrects, 'office_in', -DAY - 100 * MINUTE, true);
      const leave = async (who: string, from: number, to: number, asked: number) => {
        await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date, to_date, days, state,
                                             requested_by, created_at)
          values (${next()}, ${E}, ${who}, ${leaveType}, ${day(from)}, ${day(to)}, ${to - from + 1}, 'requested', ${by},
                  ${t(asked)})`;
        await tx`insert into leave_balances (id, entity_id, employee_id, leave_type_id, kind, days, reason, created_by)
          values (${next()}, ${E}, ${who}, ${leaveType}, 'grant', 6, 'Days for the journeys', ${by})`;
      };
      await leave(asks, 6, 7, -2 * DAY);
      await leave(alsoAsks, 9, 9, -DAY);
      await tx`insert into regularisations (id, entity_id, employee_id, on_date, check_out_at, reason, requested_by, state,
                                            created_at)
        values (${next()}, ${E}, ${engineer}, ${day(-2)}, ${t(-2 * DAY + 7 * HOUR)}, 'I forgot to check out',
                ${p.engineer}, 'requested', ${t(-DAY)})`;
      const claim = async (
        who: string,
        state: 'submitted' | 'approved',
        total: number,
        sent: number,
      ) => {
        const approved = state === 'approved';
        await tx`insert into expense_claims (id, entity_id, employee_id, state, total, submitted_at, manager_approved_by,
                                             manager_approved_at, approved_by, approved_at, created_by)
          values (${next()}, ${E}, ${who}, ${state}, ${total}, ${t(sent)}, ${approved ? by : null},
                  ${approved ? t(sent + HOUR) : null}, ${approved ? by : null}, ${approved ? t(sent + 2 * HOUR) : null},
                  ${by})`;
      };
      await claim(engineer, 'approved', 860, -5 * DAY);
      await claim(asks, 'approved', 2_100, -4 * DAY);
      await claim(engineer, 'submitted', 420, -2 * DAY);
    }),
  );
}
