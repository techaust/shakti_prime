import { newId } from '@shakti/contracts';
import { DAY, HOUR, type HomeDayData } from './home-day-fixture';
import { asMigrator, roleId } from './index';

// What the homes of the work read (docs/runs/phase7/vs-home-work.md), beside `seedHomeDay()`'s day
// and in the same company: orders on their way with what came in, dispatches that may leave, stock
// counts, warranty claims, low stock, a clash and a time away, checks, approvals and papers, Tally's
// records, claims to pay, reminders, and people's days to decide. Written as the table owner around
// the same clock; every value is synthetic, and every row goes again with `removeHomeWork()`.

const MINUTE = 60_000;

const named = <K extends string>(...keys: K[]) =>
  Object.fromEntries(keys.map((k) => [k, newId()])) as Record<K, string>;

export type HomeWorkData = Awaited<ReturnType<typeof seedHomeWork>>;

export async function seedHomeWork(d: HomeDayData) {
  const w = {
    entityId: d.entityId,
    orders: named('today', 'soon', 'late', 'noDay', 'received', 'approvedLate'),
    receipts: named('today', 'yesterday', 'reversed'),
    dispatches: named('free', 'forJob', 'forJobReady'),
    thirdHub: newId(),
    bins: named('hub', 'third'),
    counts: named('review', 'counting', 'posted'),
    claims: named('atSupplier', 'raised'),
    items: named('low', 'plenty'),
    projects: named('noVisit', 'approval', 'returned', 'sent'),
    applications: named('approval', 'returned', 'sent'),
    gates: named('approval', 'returned', 'sent'),
    visits: named('clash', 'single', 'doneClash'),
    customer: named('account', 'order'),
    away: newId(),
    checklist: newId(),
    checks: named('toSign', 'own', 'stepDone'),
    request: newId(),
    papers: named('plain', 'sensitive', 'filed'),
    vouchers: named('receipt', 'sale', 'credit', 'gone', 'linked', 'purchase'),
    snapshots: named('held', 'applied'),
    toPay: named('first', 'second', 'paid'),
    reminders: named('today', 'yesterday'),
    checkIns: named('review', 'fine'),
    corrections: named('asked', 'decided'),
    leaveDays: newId(),
    roles: named('engineer', 'otherEngineer', 'lead'),
  };
  const { entityId: E, at, people: p } = d;
  const by = p.executive.id;
  const t = (ms: number) => new Date(at.getTime() + ms);
  const day = (offset: number) => new Date(at.getTime() + offset * DAY).toISOString().slice(0, 10);
  const year = at.getUTCFullYear();
  const fy = `${String(year - 1)}-${String(year % 100).padStart(2, '0')}`;

  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;

      // The schedule, and the table of who is not in, find people by the roles they hold.
      for (const [id, who, role] of [
        [w.roles.engineer, p.field_engineer.id, 'field_engineer'],
        [w.roles.otherEngineer, d.otherEngineer.id, 'field_engineer'],
        [w.roles.lead, p.sales_team_lead.id, 'sales_team_lead'],
      ] as const) {
        await tx`insert into user_entity_roles (id, user_id, entity_id, role_id)
          values (${id}, ${who}, ${E}, ${roleId(role)})`;
      }

      // The two engineers can sign in, so that a clash of theirs is one of the hours alone.
      for (const id of [p.field_engineer.id, d.otherEngineer.id]) {
        await tx`insert into users (id, name, email, status)
          values (${id}, ${`Home work engineer ${d.tag}`}, ${`${id}@home-work.test`}, 'active')`;
      }

      const order = async (id: string, state: string, expected: number | null) => {
        const sent = state !== 'approved';
        await tx`insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id, state, source,
                                              drafted_by, approved_by, approved_at, sent_at, sent_via, expected_at,
                                              vendor_state_code, place_of_supply_state_code, state_changed_at,
                                              created_at, created_by)
          values (${id}, ${E}, ${`HW/${id}`}, ${d.vendor}, ${d.hub}, ${state}, 'manual', ${p.inventory_manager.id}, ${by},
                  ${t(-20 * DAY)}, ${sent ? t(-20 * DAY) : null}, ${sent ? 'by_hand' : null},
                  ${expected === null ? null : day(expected)}, '08', '08', ${t(-HOUR)}, ${t(-20 * DAY)}, ${by})`;
        for (const [i, item] of [d.item, w.items.low].entries()) {
          await tx`insert into po_lines (id, po_id, entity_id, line_no, item_id, qty, purchase_unit, unit_factor, hsn,
                                         tax_rate_id, tax_rate_pct, created_by)
            values (${newId()}, ${id}, ${E}, ${i + 1}, ${item}, 10, 'metre', 1, '3917', ${newId()}, 18, ${by})`;
        }
      };
      const o = w.orders;
      await order(o.today, 'sent', 0);
      await order(o.soon, 'sent', 3);
      await order(o.late, 'partially_received', -9);
      await order(o.noDay, 'sent', null);
      await order(o.received, 'received', -1);
      await order(o.approvedLate, 'approved', -12);
      const receipt = async (id: string, po: string, when: number, reversed = false) => {
        await tx`insert into goods_receipts (id, entity_id, grn_no, po_id, warehouse_id, received_at, received_by, state,
                                             reversed_at, reversed_by, reverse_reason, created_by)
          values (${id}, ${E}, ${`HW/${id}`}, ${po}, ${d.hub}, ${t(when)}, ${by}, ${reversed ? 'reversed' : 'posted'},
                  ${reversed ? t(when) : null}, ${reversed ? by : null}, ${reversed ? 'Home work test' : null}, ${by})`;
      };
      await receipt(w.receipts.today, o.late, -80 * MINUTE);
      await receipt(w.receipts.yesterday, o.received, -DAY);
      await receipt(w.receipts.reversed, o.late, -2 * HOUR, true);

      const [last] = await tx<{ n: number }[]>`
        select coalesce(max(dispatch_no), 0)::int as n from dispatches where entity_id = ${E}`;
      let no = last?.n ?? 0;
      const dispatch = async (
        id: string,
        kind: 'delivery' | 'transfer',
        state: 'ready' | 'in_transit',
        salesOrder: string | null,
      ) => {
        no += 1;
        await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id,
                                         to_warehouse_id, state, state_changed_at, consignment_value, departed_at,
                                         created_at, created_by)
          values (${id}, ${E}, ${no}, ${kind}, ${salesOrder}, ${d.hub}, ${kind === 'transfer' ? d.otherHub : null},
                  ${state}, ${t(-25 * MINUTE)}, ${kind === 'transfer' ? null : '1000.00'},
                  ${state === 'ready' ? null : t(-20 * HOUR)}, ${t(-HOUR)}, ${by})`;
      };
      // A small transfer waits for no payment, no loan and no e-way bill.
      await dispatch(w.dispatches.free, 'transfer', 'ready', null);
      await tx`insert into dispatch_costs (dispatch_id, entity_id, consignment_value)
        values (${w.dispatches.free}, ${E}, 100.00)`;
      const jobOrder = newId();
      await tx`update projects set sales_order_id = ${jobOrder} where id = ${d.projects.visitToday}`;
      await dispatch(w.dispatches.forJob, 'delivery', 'in_transit', jobOrder);
      await dispatch(w.dispatches.forJobReady, 'delivery', 'ready', jobOrder);

      await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
        values (${w.thirdHub}, ${`HF${d.tag}`}, ${`Home work hub ${d.tag}`}, 'godown', '08', '302003', ${by})`;
      await tx`insert into bins (id, warehouse_id, code, kind, created_by) values
        (${w.bins.hub}, ${d.hub}, ${`HW-${d.tag}`}, 'storage', ${by}),
        (${w.bins.third}, ${w.thirdHub}, ${`HX-${d.tag}`}, 'storage', ${by})`;
      await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked) values
        (${w.items.low}, ${`HWL-${d.tag}`}, ${`Home work cable ${d.tag}`}, 'cable', '8544', 'metre', false),
        (${w.items.plenty}, ${`HWP-${d.tag}`}, ${`Home work clamp ${d.tag}`}, 'other', '7307', 'nos', false)`;
      const stock = async (item: string, hub: string, bin: string, qty: number, level: number) => {
        await tx`insert into stock_balances (id, entity_id, warehouse_id, bin_id, item_id, qty_on_hand)
          values (${newId()}, ${E}, ${hub}, ${bin}, ${item}, ${qty})`;
        await tx`insert into reorder_rules (id, entity_id, item_id, warehouse_id, reorder_level, reorder_qty, created_by)
          values (${newId()}, ${E}, ${item}, ${hub}, ${level}, 50, ${by})`;
      };
      await stock(w.items.low, w.thirdHub, w.bins.third, 12, 20);
      await stock(w.items.plenty, w.thirdHub, w.bins.third, 90, 20);
      // Low as well, in the hub that is being counted: hidden from whoever counts it.
      await stock(d.item, d.hub, w.bins.hub, 3, 10);

      const counted = async (
        id: string,
        hub: string,
        state: 'review' | 'counting' | 'posted',
        lines: { item: string; bin: string; expected: number; found: number | null }[],
      ) => {
        const posted = state === 'posted';
        await tx`insert into stock_counts (id, entity_id, warehouse_id, scope, state, started_by, started_at,
                                           submitted_at, posted_at, posted_by, post_note)
          values (${id}, ${E}, ${hub}, 'hub', ${state}, ${by}, ${t(-3 * HOUR)}, ${state === 'counting' ? null : t(-2 * HOUR)},
                  ${posted ? t(-DAY) : null}, ${posted ? by : null}, ${posted ? 'Home work test' : null})`;
        for (const l of lines) {
          await tx`insert into stock_count_lines (id, entity_id, count_id, bin_id, item_id, expected_qty, counted_qty,
                                                  counted_at, counted_by)
            values (${newId()}, ${E}, ${id}, ${l.bin}, ${l.item}, ${l.expected}, ${l.found},
                    ${l.found === null ? null : t(-150 * MINUTE)}, ${l.found === null ? null : p.store_manager.id})`;
        }
      };
      // The balance now is 3, which was counted as 5: one item differs, the other does not.
      await counted(w.counts.review, d.hub, 'review', [
        { item: d.item, bin: w.bins.hub, expected: 3, found: 5 },
        { item: w.items.plenty, bin: w.bins.hub, expected: 0, found: 0 },
      ]);
      await counted(w.counts.counting, d.otherHub, 'counting', [
        { item: w.items.low, bin: w.bins.third, expected: 4, found: 4 },
        { item: w.items.plenty, bin: w.bins.third, expected: 7, found: null },
        { item: d.item, bin: w.bins.third, expected: 7, found: null },
      ]);
      await counted(w.counts.posted, w.thirdHub, 'posted', []);

      const claim = async (id: string, state: 'raised' | 'rma_raised') => {
        const sent = state === 'rma_raised';
        await tx`insert into warranty_claims (id, entity_id, claim_no, account_id, item_id, serial_id, reported_fault,
                                              state, state_changed_at, replacement_serial_id, vendor_id,
                                              supplier_rma_ref, created_by)
          values (${id}, ${E}, ${`HW/${id}`}, ${d.accounts.farmer}, ${d.item}, ${sent ? newId() : null}, 'Does not start',
                  ${state}, ${t(-12 * DAY)}, ${sent ? newId() : null}, ${sent ? d.vendor : null},
                  ${sent ? 'HW-RMA' : null}, ${by})`;
      };
      await claim(w.claims.atSupplier, 'rma_raised');
      await claim(w.claims.raised, 'raised');

      const project = async (id: string, flow: 'standard' | 'surya_ghar', step: string | null) => {
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id, segment, scheme,
                                       flow, state, state_changed_at, owner_id, created_at, created_by)
          values (${id}, ${E}, ${`HW/${id}`}, ${fy}, ${newId()}, ${d.accounts.farmer}, ${d.site},
                  ${flow === 'standard' ? 'farmer_pumps' : 'residential_rooftop'},
                  ${flow === 'standard' ? 'none' : 'pm_surya_ghar'}, ${flow}, 'active', ${t(-4 * DAY)},
                  ${p.project_manager.id}, ${t(-4 * DAY)}, ${by})`;
        if (step !== null) {
          await tx`insert into project_milestones (id, entity_id, project_id, position, key, state)
            values (${newId()}, ${E}, ${id}, 1, ${step}, 'open')`;
        }
      };
      await project(w.projects.noVisit, 'standard', 'installation');
      const approval = async (
        key: 'approval' | 'returned' | 'sent',
        state: 'pending' | 'rejected' | 'submitted',
      ) => {
        await project(w.projects[key], 'surya_ghar', null);
        await tx`insert into subsidy_applications (id, entity_id, project_id, state, state_changed_at, created_by)
          values (${w.applications[key]}, ${E}, ${w.projects[key]}, 'feasibility', ${t(-3 * DAY)}, ${by})`;
        const sent = state !== 'pending';
        await tx`insert into subsidy_gates (id, entity_id, application_id, project_id, gate, position, state,
                                            state_changed_at, submitted_at, submitted_by, decided_at, decided_by,
                                            rejection_reason)
          values (${w.gates[key]}, ${E}, ${w.applications[key]}, ${w.projects[key]}, 'feasibility', 2, ${state},
                  ${t(-2 * DAY)}, ${sent ? t(-3 * DAY) : null}, ${sent ? by : null},
                  ${state === 'rejected' ? t(-2 * DAY) : null}, ${state === 'rejected' ? p.accounts.id : null},
                  ${state === 'rejected' ? 'The load was wrong' : null})`;
      };
      await approval('approval', 'pending');
      await approval('returned', 'rejected');
      await approval('sent', 'submitted');

      // Overlaps the visit to come of the same engineer; and one who is away over tomorrow's visits.
      await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at, ends_at, state,
                                           proposed_by, confirmed_at, confirmed_by, created_by)
        values (${w.visits.clash}, ${E}, ${d.projects.fresh},
                (select id from project_milestones where project_id = ${d.projects.fresh} and state = 'open' limit 1),
                ${p.field_engineer.id}, ${t(2 * HOUR)}, ${t(4 * HOUR)}, 'confirmed', ${by}, ${t(-DAY)}, ${by}, ${by})`;
      // A visit at once with one the other engineer has already.
      await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at, ends_at, state,
                                           proposed_by, confirmed_at, confirmed_by, created_by)
        values (${w.visits.single}, ${E}, ${d.projects.stepDone},
                (select id from project_milestones where project_id = ${d.projects.stepDone} and state = 'open' limit 1),
                ${d.otherEngineer.id}, ${t(-150 * MINUTE)}, ${t(-90 * MINUTE)}, 'confirmed', ${by}, ${t(-DAY)}, ${by},
                ${by})`;
      // Done, at the end of the same time: it clashes with nothing any more.
      await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at, ends_at, state,
                                           proposed_by, confirmed_at, confirmed_by, done_at, done_by, created_by)
        values (${w.visits.doneClash}, ${E}, ${d.projects.fresh},
                (select id from project_milestones where project_id = ${d.projects.fresh} and state = 'open' limit 1),
                ${d.otherEngineer.id}, ${t(-100 * MINUTE)}, ${t(-70 * MINUTE)}, 'done', ${by}, ${t(-DAY)}, ${by},
                ${t(-70 * MINUTE)}, ${by}, ${by})`;
      await tx`insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind, note, created_by)
        values (${w.away}, ${E}, ${d.otherEngineer.id}, ${t(DAY - 2 * HOUR)}, ${t(DAY + 6 * HOUR)}, 'other',
                'A private reason', ${by})`;

      await tx`insert into checklists (id, entity_id, segment, step_key, version, items_json, published_by)
        values (${w.checklist}, ${E}, 'farmer_pumps', 'installation',
                (select coalesce(max(version), 0) + 1 from checklists
                  where entity_id = ${E} and segment = 'farmer_pumps' and step_key = 'installation'),
                ${tx.json([
                  {
                    key: 'earthing',
                    label: 'Earthing photo',
                    kind: 'photo_required',
                    min: null,
                    max: null,
                  },
                  {
                    key: 'plate',
                    label: 'Pump plate photo',
                    kind: 'photo_required',
                    min: null,
                    max: null,
                  },
                ])}, ${by})`;
      const check = async (id: string, projectId: string, who: string, stepState: string) => {
        await tx`insert into qc_inspections (id, entity_id, project_id, milestone_id, checklist_id, answers_json,
                                             submitted_at, submitted_by)
          values (${id}, ${E}, ${projectId},
                  (select id from project_milestones where project_id = ${projectId} and state = ${stepState}
                    order by position limit 1),
                  ${w.checklist}, ${tx.json([])}, ${t(-DAY)}, ${who})`;
      };
      await check(w.checks.toSign, d.projects.visitToday, p.field_engineer.id, 'open');
      await check(w.checks.own, w.projects.noVisit, p.project_manager.id, 'open');
      await check(w.checks.stepDone, d.projects.stepDone, p.field_engineer.id, 'done');

      await tx`insert into document_requests (id, entity_id, project_id, account_id, step_key, requirement_keys,
                                              requested_on, requested_at, requested_by)
        values (${w.request}, ${E}, ${w.projects.sent}, ${d.accounts.farmer}, 'feasibility',
                array['electricity_bill']::text[], ${day(-2)}, ${t(-2 * DAY)}, ${by})`;
      const paper = async (
        id: string,
        sensitive: boolean,
        state: 'masked' | 'ready',
        when: number,
      ) => {
        await tx`insert into document_intakes (id, entity_id, request_id, project_id, account_id, thread_id, message_id,
                                               source_file_id, masked_file_id, document_id, sender_is_customer,
                                               sensitive, state, classified_at, created_at, created_by)
          values (${id}, ${E}, ${w.request}, ${w.projects.sent}, ${d.accounts.farmer}, ${newId()}, ${newId()}, ${newId()},
                  ${newId()}, ${state === 'ready' ? newId() : null}, true, ${sensitive}, ${state}, ${t(when)}, ${t(when)},
                  ${by})`;
      };
      await paper(w.papers.plain, false, 'masked', -17 * HOUR);
      await paper(w.papers.sensitive, true, 'masked', -16 * HOUR);
      await paper(w.papers.filed, false, 'ready', -18 * HOUR);

      const connector = newId();
      const book = `Home work book ${d.tag}`;
      const voucher = async (
        id: string,
        type: string,
        state: string,
        amount: string,
        when: number,
      ) => {
        await tx`insert into ${tx(type === 'purchase' ? 'tally_purchase_vouchers' : 'tally_vouchers')}
            (id, entity_id, tally_company, connector_id, guid, alter_id, type, type_name, voucher_no, voucher_date,
             party_name, amount, is_cancelled, is_optional, payload_json, state, state_changed_at, received_at,
             deleted_at, updated_at)
          values (${id}, ${E}, ${book}, ${connector}, ${id}, 1, ${type}, ${type}, ${id.slice(-8)}, ${day(-2)},
                  ${`Party ${type} ${d.tag}`}, ${amount}, false, false, ${tx.json({})}, ${state}, ${t(when)}, ${t(when)},
                  ${state === 'tombstoned' ? t(when) : null}, ${t(when)})`;
      };
      const v = w.vouchers;
      await voucher(v.receipt, 'receipt', 'unlinked', '1000.50', -2 * DAY);
      await voucher(v.sale, 'sales', 'unlinked', '5000.00', -DAY);
      await voucher(v.credit, 'credit_note', 'unlinked', '70.00', -HOUR);
      await voucher(v.gone, 'receipt', 'tombstoned', '900.00', -3 * HOUR);
      await voucher(v.linked, 'receipt', 'linked', '4000.00', -HOUR);
      await voucher(v.purchase, 'purchase', 'unlinked', '88888.88', -4 * DAY);
      const snapshot = async (id: string, state: 'held' | 'applied') => {
        await tx`insert into tally_snapshots (id, entity_id, tally_company, connector_id, as_of, from_date, guid_count, live,
                                              tombstoned, missing, reappeared, state, held_guids, compared_at, created_at)
          values (${id}, ${E}, ${book}, ${connector}, ${t(-HOUR)}, ${day(-30)}, 10, 40, 0, 0, 0, ${state},
                  ${state === 'held' ? ['a', 'b', 'c'] : []}, ${t(-HOUR)}, ${t(-HOUR)})`;
      };
      await snapshot(w.snapshots.held, 'held');
      await snapshot(w.snapshots.applied, 'applied');

      const toPay = async (
        id: string,
        state: 'approved' | 'reimbursed',
        total: string,
        when: number,
      ) => {
        await tx`insert into expense_claims (id, entity_id, employee_id, state, total, submitted_at, manager_approved_by,
                                             manager_approved_at, approved_by, approved_at, reimbursed_at,
                                             reimbursement_id, created_by)
          values (${id}, ${E}, ${d.employees.atWork}, ${state}, ${total}, ${t(when - DAY)}, ${by}, ${t(when - HOUR)}, ${by},
                  ${t(when)}, ${state === 'reimbursed' ? t(when + HOUR) : null},
                  ${state === 'reimbursed' ? newId() : null}, ${by})`;
      };
      await toPay(w.toPay.first, 'approved', '860.50', -3 * DAY);
      await toPay(w.toPay.second, 'approved', '1200.00', -DAY);
      await toPay(w.toPay.paid, 'reimbursed', '500.00', -5 * DAY);

      // A customer who owes, and is not late: Payments due has them, who to ask first has not.
      const c = w.customer;
      await tx`insert into accounts (id, type, name, created_by)
        values (${c.account}, 'farm', ${`Home early farmer ${d.tag}`}, ${by})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${c.account}, ${E}, null, ${by})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                                         place_of_supply_state, supply_kind, state, confirmed_at, confirmed_by, subtotal,
                                         cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
        select ${c.order}, entity_id, ${`HW/${c.order}`}, fy, ${c.account}, 'dealer', tier_id, place_of_supply_state,
               supply_kind, 'confirmed', confirmed_at, confirmed_by, 700, 0, 0, 0, 0, 0, 700, created_by
          from sales_orders where id = ${d.orders.payLateDealer}`;
      await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount, paid_amount,
                                               due_rule, state, due_on, created_by)
        values (${newId()}, ${E}, ${c.order}, 1, 'part_1', 'Home work part', 700, 0, 'on_confirmation', 'due', ${day(4)},
                ${by})`;

      const reminder = async (id: string, on: number, after: number) => {
        await tx`insert into payment_reminders (id, entity_id, payment_milestone_id, sales_order_id, account_id,
                                                days_after_due, reminded_on, amount_due, with_upi, thread_id, message_id,
                                                created_by, created_at)
          values (${id}, ${E},
                  (select id from payment_milestones where sales_order_id = ${d.orders.payLate} and seq = 1),
                  ${d.orders.payLate}, ${d.accounts.farmer}, ${after}, ${day(on)}, 115000.25, true, ${newId()}, ${newId()},
                  ${by}, ${t(on * DAY - HOUR)})`;
      };
      await reminder(w.reminders.today, 0, 5);
      await reminder(w.reminders.yesterday, -1, 4);

      const checkIn = async (id: string, review: boolean) => {
        await tx`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat, lng, accuracy_m,
                                                distance_m, within_geofence, needs_review, selfie_file_id, created_by)
          values (${id}, ${E}, ${d.employees.noShift}, 'office_in', ${t(-2 * DAY + (review ? 0 : HOUR))}, 26.9, 75.8, 10,
                  ${review ? 2300 : 5}, ${!review}, ${review}, ${newId()}, ${by})`;
      };
      await checkIn(w.checkIns.review, true);
      await checkIn(w.checkIns.fine, false);
      const correction = async (id: string, on: number, state: 'requested' | 'approved') => {
        await tx`insert into regularisations (id, entity_id, employee_id, on_date, check_out_at, reason, requested_by, state,
                                              decided_by, decided_at, created_at)
          values (${id}, ${E}, ${d.employees.atWork}, ${day(on)}, ${t(on * DAY + 7 * HOUR)}, 'A private reason',
                  ${p.field_engineer.id}, ${state}, ${state === 'approved' ? by : null},
                  ${state === 'approved' ? t(-HOUR) : null}, ${t(on * DAY + 20 * HOUR)})`;
      };
      await correction(w.corrections.asked, -3, 'requested');
      await correction(w.corrections.decided, -4, 'approved');
      await tx`insert into leave_balances (id, entity_id, employee_id, leave_type_id, kind, days, reason, created_by)
        values (${w.leaveDays}, ${E}, ${d.employees.askedForLeave}, ${d.leaveType}, 'grant', 6, 'Home work test', ${by})`;
    }),
  );
  return w;
}

/** Takes every row of the fixture away again; before `removeHomeDay()`, whose rows it stands on. */
export async function removeHomeWork(w: HomeWorkData, d: HomeDayData): Promise<void> {
  const of = (rows: Record<string, string>) => Object.values(rows);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from user_entity_roles where id = any(${of(w.roles)}::uuid[])`;
      await tx`delete from leave_balances where id = ${w.leaveDays}`;
      await tx`delete from regularisations where id = any(${of(w.corrections)}::uuid[])`;
      await tx`delete from attendance_events where id = any(${of(w.checkIns)}::uuid[])`;
      await tx`delete from payment_milestones where sales_order_id = ${w.customer.order}`;
      await tx`delete from sales_orders where id = ${w.customer.order}`;
      await tx`delete from account_entities where account_id = ${w.customer.account}`;
      await tx`delete from accounts where id = ${w.customer.account}`;
      await tx`delete from payment_reminders where id = any(${of(w.reminders)}::uuid[])`;
      await tx`delete from expense_claims where id = any(${of(w.toPay)}::uuid[])`;
      await tx`delete from tally_snapshots where id = any(${of(w.snapshots)}::uuid[])`;
      await tx`delete from tally_vouchers where id = any(${of(w.vouchers)}::uuid[])`;
      await tx`delete from tally_purchase_vouchers where id = any(${of(w.vouchers)}::uuid[])`;
      await tx`delete from document_intakes where id = any(${of(w.papers)}::uuid[])`;
      await tx`delete from document_requests where id = ${w.request}`;
      await tx`delete from qc_inspections where id = any(${of(w.checks)}::uuid[])`;
      await tx`delete from checklists where id = ${w.checklist}`;
      await tx`delete from unavailability where id = ${w.away}`;
      await tx`delete from schedule_slots where id = any(${of(w.visits)}::uuid[])`;
      await tx`delete from users
                where id = any(${[d.people.field_engineer.id, d.otherEngineer.id]}::uuid[])`;
      await tx`delete from subsidy_gates where id = any(${of(w.gates)}::uuid[])`;
      await tx`delete from subsidy_applications where id = any(${of(w.applications)}::uuid[])`;
      await tx`delete from project_milestones where project_id = any(${of(w.projects)}::uuid[])`;
      await tx`delete from projects where id = any(${of(w.projects)}::uuid[])`;
      await tx`delete from warranty_claims where id = any(${of(w.claims)}::uuid[])`;
      await tx`delete from stock_count_lines where count_id = any(${of(w.counts)}::uuid[])`;
      await tx`delete from stock_counts where id = any(${of(w.counts)}::uuid[])`;
      const items = [...of(w.items), d.item];
      await tx`delete from reorder_rules where item_id = any(${items}::uuid[])`;
      await tx`delete from stock_balances where item_id = any(${items}::uuid[])`;
      await tx`delete from items where id = any(${of(w.items)}::uuid[])`;
      await tx`delete from bins where id = any(${of(w.bins)}::uuid[])`;
      await tx`delete from warehouses where id = ${w.thirdHub}`;
      await tx`delete from dispatch_costs where dispatch_id = any(${of(w.dispatches)}::uuid[])`;
      await tx`delete from dispatches where id = any(${of(w.dispatches)}::uuid[])`;
      await tx`delete from goods_receipts where id = any(${of(w.receipts)}::uuid[])`;
      await tx`delete from po_lines where po_id = any(${of(w.orders)}::uuid[])`;
      await tx`delete from purchase_orders where id = any(${of(w.orders)}::uuid[])`;
    }),
  );
}
