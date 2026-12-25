// The control records of the isolation sweeps (Phase 4's, phase4-sweep.test.ts, and Phase 5's,
// phase5-isolation.test.ts): company 1's records in the states their definers take, which the
// role × company fixture does not hold. With them the principal a definer is for is answered a row
// or writes one, so the same call answered with nothing, or refused, to anybody else shows its
// check. The ids are the fixture's own kind (`matrixId`, on a page no company uses), so
// `removeEntityMatrixFixture()` removes the records with the rest.
import { AGENT_PRINCIPAL_IDS } from '@shakti/contracts';
import { tierId } from '../../seeds/price-tiers';
import { roleId } from '../../seeds/roles';
import { asMigrator } from './index';
import { matrixId, PHASE5_RECORDS } from './phase5';
import { whatsappChannel } from './whatsapp-fixture';

/** Today in India, which the definers count days by. */
const TODAY = "(now() at time zone 'Asia/Kolkata')::date";
const at = (n: number): string => matrixId(0x10, n);

export const SWEEP_RECORDS = {
  /** An active Executive of company 1 with a phone signed in: whom the notices go to. */
  person: at(0x01),
  personRole: at(0x02),
  phone: at(0x03),
  /** A Field Engineer of company 1, whom a visit may be offered with. */
  engineer: at(0x09),
  engineerRole: at(0x0a),
  /** Their customer, and its chat. */
  account: at(0x04),
  accountLink: at(0x05),
  thread: at(0x06),
  /** A message waiting to go out on that chat. */
  outboundMessage: at(0x07),
  milestoneSend: at(0x08),
  /** A confirmed order: a payment overdue, one waiting for its day, and a commission released. */
  order: at(0x10),
  moduleLine: at(0x11),
  module: at(0x12),
  moduleRate: at(0x13),
  duePayment: at(0x14),
  waitingPayment: at(0x15),
  releasedCommission: at(0x16),
  rejectedLoan: at(0x17),
  /** A confirmed order whose payments could not be planned. */
  unplannedOrder: at(0x20),
  /** A confirmed order paid in full by a receipt. */
  paidOrder: at(0x21),
  paidMilestone: at(0x22),
  receipt: at(0x23),
  receiptLink: at(0x24),
  payment: at(0x25),
  /** A cancelled order: its project still runs, its proforma and its partner's accrual stand. */
  cancelledOrder: at(0x28),
  cancelledOrderProject: at(0x29),
  standingProforma: at(0x2a),
  cancelledCommission: at(0x2b),
  partnerAccrual: at(0x2c),
  /** The confirmed order's project: a visit tomorrow, a rejected check, a late step, a CMC. */
  project: at(0x30),
  projectStep: at(0x31),
  projectPerson: at(0x32),
  visit: at(0x33),
  rejectedCheck: at(0x34),
  alert: at(0x35),
  cmc: at(0x36),
  /** Its delivery, which arrived with one serial. */
  delivery: at(0x38),
  deliveryLine: at(0x39),
  deliverySerial: at(0x3a),
  serial: at(0x3b),
  /** A second delivery of the order, still on its way. */
  arriving: at(0x3c),
  arrivingLine: at(0x3d),
  /** The person's own project (of the paid order), whose open step has no visit. */
  unvisitedProject: at(0x40),
  unvisitedStep: at(0x41),
  /** The customer's cancelled project, and the assistant's reply on their chat that offered it a visit. */
  endedProject: at(0x42),
  endedStep: at(0x43),
  endedOffer: at(0x44),
  conciergeRun: at(0x45),
  endedReply: at(0x46),
  /** The fixture owner's approved claim with a project's line, and one a month's run paid. */
  approvedClaim: at(0x48),
  approvedLine: at(0x49),
  reimbursedClaim: at(0x4a),
  /** A person's own data asked for, and the file it is built into. */
  privacyRequest: at(0x50),
  privacyFile: at(0x51),
  /** A handover's kit, printed and not yet attached. */
  kitFile: at(0x52),
  /** A task an agent made on its own, since cancelled, with the agent's run and action. */
  undoneTask: at(0x58),
  agentRun: at(0x59),
  agentAction: at(0x5a),
  /** A vendors import, finished, and the vendor it added, which nothing else names. */
  vendorsFile: at(0x60),
  vendorsImport: at(0x61),
  importedVendor: at(0x62),
  /** A proof page a newer one replaced, its bytes still to delete. */
  retiredFile: at(0x63),
  /** The chat's voice note, old enough to go, and a video that came and was not yet noted. */
  voiceNoteFile: at(0x64),
  voiceNote: at(0x65),
  video: at(0x66),
  /** A sheet of package labels past its days, its bytes still to delete. */
  labelSheet: at(0x67),
  /** Leave on the visit schedule of a person who goes on no visits, for the daily run to take off. */
  settledAway: at(0x68),
  /** The same leave as if under way since yesterday, for the schedulers' list of time away. */
  awayUnderWay: at(0x69),
  /** Leave of the person over their visit of tomorrow, for whoever looks after the project. */
  awayOverVisit: at(0x7a),
  /** The fixture owner is in at the order's project, which has no site: the photo and the check-in. */
  siteSelfie: at(0x6a),
  siteCheckIn: at(0x6b),
  /** A message that may be sent, on the number the company uses; the chat above is on one it left. */
  sendableChat: at(0x71),
  sendableMessage: at(0x72),
  /** A visit cancelled with no word to the customer, who was told of it, as they were of another
   *  start of the visit above. */
  untoldVisit: at(0x6c),
  untoldBooking: at(0x6d),
  untoldSend: at(0x6e),
  movedBooking: at(0x6f),
  movedSend: at(0x70),
} as const;

/** The number and tokens the records carry, which the calls name. */
export const SWEEP_ORDER_NO = 'MX1/SO/2098-99/0101';
export const SWEEP_PUSH_TOKEN = 'matrix push token';

/** The day before which the voice note came, and no other suite's message. */
export const SWEEP_VOICE_NOTES_BEFORE = '1990-01-01T00:00:00Z';

/** Writes the control records into company 1, after `entityMatrixFixture()`. */
export async function addSweepRecords(): Promise<void> {
  const R = SWEEP_RECORDS;
  const owner = PHASE5_RECORDS.owner;
  /** The fixture's customer of company 1, who is a referral partner too. */
  const partner = PHASE5_RECORDS.account;
  const agent = 'agent:orchestrator';
  const inUse = await whatsappChannel(1);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // ---- the person, their phone, their customer and its chat
      const people = [
        [
          R.person,
          R.personRole,
          'matrix sweep person',
          'entity-matrix-sweep@shakti.test',
          'executive',
        ],
        [
          R.engineer,
          R.engineerRole,
          'matrix sweep engineer',
          'entity-matrix-engineer@shakti.test',
          'field_engineer',
        ],
      ] as const;
      for (const [id, role, name, email, roleKey] of people) {
        await tx`insert into principals (id, kind, display_name) values (${id}, 'user', ${name})`;
        await tx`insert into users (id, name, email, status) values (${id}, ${name}, ${email}, 'active')`;
        await tx`insert into user_entity_roles (id, user_id, entity_id, role_id, created_by)
          values (${role}, ${id}, 1, ${roleId(roleKey)}, ${owner})`;
      }
      await tx`insert into mobile_devices (id, user_id, device_id, name, app_version, refresh_token_hash,
          refresh_family_id, refresh_expires_at, signed_in_at, push_token, sync_failures, sync_failing_since)
        values (${R.phone}, ${R.person}, ${R.phone}, 'matrix phone', '1.0.0', ${'e'.repeat(64)}, ${R.phone},
          now() + interval '30 days', now(), ${SWEEP_PUSH_TOKEN}, 1, now())`;
      await tx`insert into accounts (id, type, name, created_by)
        values (${R.account}, 'farm', 'matrix sweep account', ${owner})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${R.accountLink}, ${R.account}, 1, ${R.person}, ${owner})`;
      await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id, created_by)
        values (${R.thread}, 1, ${matrixId(1, 0x49)}, '919720010001', ${R.account}, ${owner})`;
      await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, body_masked, status, sent_by)
        values (${R.outboundMessage}, 1, ${R.thread}, 'outbound', 'text', 'matrix message', 'queued', ${owner})`;
      await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, created_by)
        values (${R.sendableChat}, 1, ${inUse.channelId}, '919720010002', ${owner})`;
      await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, body_masked, status, sent_by)
        values (${R.sendableMessage}, 1, ${R.sendableChat}, 'outbound', 'text', 'matrix message', 'queued', ${owner})`;

      await tx`insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind,
          leave_request_id, created_by)
        values (${R.settledAway}, 1, ${owner}, '2098-02-01T18:30:00Z', '2098-02-02T18:30:00Z', 'leave',
          ${PHASE5_RECORDS.approvedLeave}, ${owner}),
          (${R.awayUnderWay}, 1, ${owner}, now() - interval '30 hours', now() + interval '30 hours', 'leave',
          ${PHASE5_RECORDS.approvedLeave}, ${owner}),
          (${R.awayOverVisit}, 1, ${R.person}, now() - interval '1 hour', now() + interval '60 hours', 'leave',
          ${PHASE5_RECORDS.approvedLeave}, ${owner})`;

      // ---- the orders: each confirmed as it is written, so no trigger plans or budgets it
      const orders = [
        [R.order, SWEEP_ORDER_NO, 'confirmed'],
        [R.unplannedOrder, 'MX1/SO/2098-99/0102', 'confirmed'],
        [R.paidOrder, 'MX1/SO/2098-99/0103', 'confirmed'],
        [R.cancelledOrder, 'MX1/SO/2098-99/0104', 'cancelled'],
      ] as const;
      for (const [id, no, state] of orders) {
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, tier_id, price_list_id,
            place_of_supply_state, supply_kind, state, confirmed_at, confirmed_by, cancel_reason,
            subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
          values (${id}, 1, ${no}, '2098-99', ${R.account}, ${tierId('dealer')}, ${matrixId(1, 0x10)},
            '08', 'intra', ${state}, now(), ${owner}, ${state === 'cancelled' ? 'matrix' : null},
            100, 0, 0, 0, 0, 0, 100, ${owner})`;
      }
      await tx`update sales_orders set payment_plan_failure = 'forbidden', payment_plan_failed_at = now()
                where id = ${R.unplannedOrder}`;
      await tx`insert into items (id, sku, name, category, hsn, unit)
        values (${R.module}, 'FX-MATRIX-MODULE', 'matrix module', 'solar_module', '8541', 'nos')`;
      await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref)
        values (${R.moduleRate}, ${R.module}, 0.00, '2090-01-01', 'matrix')`;
      await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku, description,
          unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value, cgst, sgst, igst, line_total)
        values (${R.moduleLine}, 1, ${R.order}, 1, ${R.module}, 'FX-MATRIX-MODULE', 'matrix module', 'nos', 1,
          100, '8541', ${R.moduleRate}, 0.00, 100, 0, 0, 0, 100)`;
      await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
          paid_amount, due_rule, state, due_on, created_by) values
        (${R.duePayment}, 1, ${R.order}, 1, 'matrix_due', 'matrix due', 60, 0, 'on_confirmation', 'due',
          ${tx.unsafe(TODAY)} - 1, ${owner}),
        (${R.waitingPayment}, 1, ${R.order}, 2, 'matrix_waiting', 'matrix waiting', 40, 0, 'on_confirmation',
          'pending', null, ${owner}),
        (${R.paidMilestone}, 1, ${R.paidOrder}, 1, 'matrix_paid', 'matrix paid', 100, 100, 'on_confirmation',
          'paid', ${tx.unsafe(TODAY)} - 1, ${owner})`;
      await tx`insert into customer_loans (id, entity_id, account_id, sales_order_id, lender_id, amount, state,
          rejected_reason, created_by)
        values (${R.rejectedLoan}, 1, ${R.account}, ${R.order}, ${matrixId(1, 0x90)}, 1.00, 'rejected',
          'matrix', ${owner})`;

      // ---- the receipt that paid an order, and the commissions
      await tx`insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id, type,
          type_name, voucher_no, voucher_date, amount, is_cancelled, is_optional, payload_json, state,
          state_changed_at, received_at, updated_at)
        select ${R.receipt}, 1, s.tally_company, s.connector_id, ${R.receipt}, 1, 'receipt', 'Receipt', 'MX/S1',
          '2090-01-01', 100.00, false, false, '{}'::jsonb, 'linked', now(), now(), now()
          from tally_vouchers s where s.id = ${PHASE5_RECORDS.sale}`;
      await tx`insert into reconciliation_links (id, entity_id, tally_voucher_id, voucher_alter_id, sales_order_id,
          ref_type, ref_id, method, applied, created_by)
        values (${R.receiptLink}, 1, ${R.receipt}, 1, ${R.paidOrder}, 'sales_order', ${R.paidOrder}, 'manual',
          100.00, ${owner})`;
      await tx`insert into payments (id, entity_id, account_id, sales_order_id, payment_milestone_id,
          tally_voucher_id, reconciliation_link_id, source, amount, paid_on, created_by)
        values (${R.payment}, 1, ${R.account}, ${R.paidOrder}, ${R.paidMilestone}, ${R.receipt},
          ${R.receiptLink}, 'tally_receipt', 100.00, '2090-01-01', ${owner})`;
      await tx`insert into commission_accruals (id, entity_id, partner_id, opportunity_id, sales_order_id,
          commission_rule_id, basis, rate, measure, amount, released_at, created_by) values
        (${R.releasedCommission}, 1, ${partner}, ${matrixId(1, 0x08)}, ${R.order}, ${matrixId(1, 0x37)},
          'fixed', 1.00, 1, 1.00, now(), ${owner}),
        (${R.cancelledCommission}, 1, ${partner}, ${matrixId(1, 0x08)}, ${R.cancelledOrder},
          ${matrixId(1, 0x37)}, 'fixed', 1.00, 1, 1.00, null, ${owner})`;
      // Last month's, so a month waits for its close.
      await tx`insert into incentive_accruals (id, entity_id, seq, kind, state, outcome, partner_id,
          commission_accrual_id, month, measure, rate, sales_order_id, amount, created_by)
        values (${R.partnerAccrual}, 1, 0, 'accrue', 'accrued', 'earned', ${partner}, ${R.cancelledCommission},
          (date_trunc('month', ${tx.unsafe(TODAY)}) - interval '1 month')::date, 1, 1.00,
          ${R.cancelledOrder}, 1.00, ${owner})`;
      await tx`insert into proformas (id, entity_id, proforma_no, fy, sales_order_id, place_of_supply_state,
          supply_kind, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
        values (${R.standingProforma}, 1, 'MX1/PI/2098-99/0104', '2098-99', ${R.cancelledOrder}, '08', 'intra',
          100, 0, 0, 0, 0, 0, 100, ${owner})`;

      // ---- the projects: the fixture owner's, with the person on the first, and the person's own
      const projects = [
        [R.project, 'MX1/PRJ/2098-99/0101', R.order, owner],
        [R.unvisitedProject, 'MX1/PRJ/2098-99/0103', R.paidOrder, R.person],
        [R.cancelledOrderProject, 'MX1/PRJ/2098-99/0104', R.cancelledOrder, owner],
      ] as const;
      for (const [id, no, order, ownedBy] of projects) {
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme,
            flow, owner_id, created_by)
          values (${id}, 1, ${no}, '2098-99', ${order}, ${R.account}, 'farmer_pumps', 'none', 'standard',
            ${ownedBy}, ${owner})`;
      }
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme,
          flow, state, cancel_reason, owner_id, created_by)
        values (${R.endedProject}, 1, 'MX1/PRJ/2098-99/0105', '2098-99', ${R.cancelledOrder}, ${R.account},
          'farmer_pumps', 'none', 'standard', 'cancelled', 'matrix', ${owner}, ${owner})`;
      await tx`insert into project_milestones (id, entity_id, project_id, position, key, title) values
        (${R.projectStep}, 1, ${R.project}, 1, 'survey', 'matrix step'),
        (${R.unvisitedStep}, 1, ${R.unvisitedProject}, 1, 'survey', 'matrix step'),
        (${R.endedStep}, 1, ${R.endedProject}, 1, 'survey', 'matrix step')`;
      await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        values (${R.projectPerson}, 1, ${R.project}, ${R.person}, ${owner})`;
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status,
          created_by)
        values (${R.siteSelfie}, 1, 'attendance_selfie', 'matrix', ${`sweep/${R.siteSelfie}`}, 'selfie.jpg',
          'image/jpeg', 1, ${'a'.repeat(64)}, 'ready', ${owner})`;
      await tx`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat, lng, accuracy_m,
          project_id, within_geofence, needs_review, selfie_file_id, created_by)
        values (${R.siteCheckIn}, 1, ${PHASE5_RECORDS.ownEmployee}, 'site_in', now(), 28.0229, 73.3119, 10,
          ${R.project}, false, true, ${R.siteSelfie}, ${owner})`;
      // Tomorrow in India, the day the reminders go out for.
      await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at, ends_at,
          state, proposed_by, confirmed_at, confirmed_by, created_by)
        select ${R.visit}, 1, ${R.project}, ${R.projectStep}, ${R.person}, d.day + interval '10 hours',
          d.day + interval '12 hours', 'confirmed', ${owner}, now(), ${owner}, ${owner}
          from (select (${tx.unsafe(TODAY)} + 1)::timestamp at time zone 'Asia/Kolkata' as day) d`;
      await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at, ends_at,
          state, cancel_reason, proposed_by, created_by)
        select ${R.untoldVisit}, 1, ${R.project}, ${R.projectStep}, ${R.person}, d.day + interval '10 hours',
          d.day + interval '12 hours', 'cancelled', 'matrix', ${owner}, ${owner}
          from (select (${tx.unsafe(TODAY)} + 6)::timestamp at time zone 'Asia/Kolkata' as day) d`;
      // Written as sent, which the guard of a message's life lets the messaging worker alone do.
      await tx`set local session_replication_role = replica`;
      for (const [message, send, visit, days] of [
        [R.untoldBooking, R.untoldSend, R.untoldVisit, 6],
        [R.movedBooking, R.movedSend, R.visit, 9],
      ] as const) {
        await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, body_masked, status,
            sent_by, send_attempted_at, provider_message_id)
          values (${message}, 1, ${R.thread}, 'outbound', 'text', 'matrix message', 'sent', ${owner}, now(),
            ${`matrix.${message}`})`;
        await tx`insert into whatsapp_milestone_sends (id, entity_id, milestone, subject_kind, subject_id,
            occasion, visit_times, thread_id, message_id, outcome, created_by)
          values (${send}, 1, 'visit_booked', 'project', ${R.project}, ${`${visit}@matrix`},
            array[(${tx.unsafe(TODAY)} + ${days}::integer)::timestamp at time zone 'Asia/Kolkata' + interval '10 hours'],
            ${R.thread}, ${message}, 'queued', ${owner})`;
      }
      await tx`set local session_replication_role = origin`;
      await tx`insert into qc_inspections (id, entity_id, project_id, milestone_id, checklist_id, state,
          answers_json, submitted_at, submitted_by, decided_at, decided_by, reject_reason)
        values (${R.rejectedCheck}, 1, ${R.project}, ${R.projectStep}, ${matrixId(1, 0xa0)}, 'rejected',
          '[]'::jsonb, now(), ${R.person}, now(), ${owner}, 'matrix')`;
      await tx`insert into project_sla_alerts (id, entity_id, project_id, milestone_id, recipient_id, days_late,
          created_by)
        values (${R.alert}, 1, ${R.project}, ${R.projectStep}, ${R.person}, 3, ${owner})`;
      await tx`insert into cmc_register (id, entity_id, project_id, starts_on, ends_on, term_years, state, created_by)
        values (${R.cmc}, 1, ${R.project}, '2098-06-01', '2103-05-31', 5, 'active', ${owner})`;
      await tx`insert into whatsapp_milestone_sends (id, entity_id, milestone, subject_kind, subject_id, thread_id,
          message_id, outcome, created_by, occasion)
        values (${R.milestoneSend}, 1, 'installed', 'project', ${R.project}, ${R.thread}, ${R.outboundMessage},
          'queued', ${owner}, '')`;
      await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id, state,
          consignment_value, departed_at, delivered_at, arrival_photo_file_id, created_by)
        select ${R.delivery}, 1, 9101, 'delivery', ${R.order}, d.from_warehouse_id, 'delivered', 100, now(),
          now(), ${matrixId(1, 0xc8)}, ${owner}
          from dispatches d where d.id = ${matrixId(1, 0xc0)}`;
      await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id, state,
          consignment_value, departed_at, created_by)
        select ${R.arriving}, 1, 9102, 'delivery', ${R.order}, d.from_warehouse_id, 'in_transit', 100, now(),
          ${owner}
          from dispatches d where d.id = ${matrixId(1, 0xc0)}`;
      await tx`insert into dispatch_lines (id, entity_id, dispatch_id, position, sales_order_line_id, item_id, qty,
          qty_picked, created_by) values
        (${R.deliveryLine}, 1, ${R.delivery}, 1, ${R.moduleLine}, ${R.module}, 1, 1, ${owner}),
        (${R.arrivingLine}, 1, ${R.arriving}, 1, ${R.moduleLine}, ${R.module}, 1, 1, ${owner})`;
      await tx`insert into serials (id, entity_id, item_id, serial_no, state, account_id, delivered_at, created_by)
        values (${R.serial}, 1, ${R.module}, 'MX-SERIAL-SWEEP', 'with_customer', ${R.account}, now(), ${owner})`;
      await tx`insert into dispatch_serials (id, entity_id, dispatch_id, dispatch_line_id, serial_id, created_by)
        values (${R.deliverySerial}, 1, ${R.delivery}, ${R.deliveryLine}, ${R.serial}, ${owner})`;

      // ---- the claims: one approved before any month a call reimburses, one the fixture's run paid
      await tx`insert into expense_claims (id, entity_id, employee_id, state, total, submitted_at,
          manager_approved_by, manager_approved_at, approved_by, approved_at, reimbursed_at, reimbursement_id,
          created_by) values
        (${R.approvedClaim}, 1, ${PHASE5_RECORDS.ownEmployee}, 'approved', 1.00, '1989-12-01', ${R.person},
          '1989-12-02', ${R.person}, '1989-12-03', null, null, ${owner}),
        (${R.reimbursedClaim}, 1, ${PHASE5_RECORDS.ownEmployee}, 'reimbursed', 1.00, '1989-12-01', ${R.person},
          '1989-12-02', ${R.person}, '1989-12-03', now(), ${PHASE5_RECORDS.reimbursement}, ${owner})`;
      await tx`insert into expense_lines (id, entity_id, claim_id, category, spent_on, amount, description,
          project_id, created_by)
        values (${R.approvedLine}, 1, ${R.approvedClaim}, 'fuel', '1989-11-30', 1.00, 'matrix fuel',
          ${R.project}, ${owner})`;

      // ---- a request for a person's own data, a kit's file, and what an agent did and a person undid
      await tx`insert into privacy_requests (id, entity_id, kind, subject_kind, opportunity_id, details,
          received_on, due_on, state, handled_by, export_requested_at, export_requested_file_id, created_by)
        values (${R.privacyRequest}, 1, 'access', 'lead', ${matrixId(1, 0x08)}, 'matrix access', '2098-06-01',
          '2098-07-01', 'in_progress', ${owner}, now(), ${R.privacyFile}, ${owner})`;
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status,
          created_by)
        values (${R.kitFile}, 1, 'handover_kit_pdf', 'matrix', ${`matrix/${R.kitFile}`}, 'matrix file',
          'application/pdf', 1, ${'f'.repeat(64)}, 'ready', ${owner})`;
      await tx`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, kind, due_at, state, created_by)
        values (${R.undoneTask}, 1, ${matrixId(1, 0x08)}, ${partner}, ${owner}, 'callback', now(), 'cancelled', ${owner})`;
      await tx`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, request_id)
        values (${R.agentRun}, 1, ${agent}, ${AGENT_PRINCIPAL_IDS[agent]}, 'matrix', 'crm.task.create', 'acted',
          'matrix')`;
      await tx`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy, state,
          result_id, created_by)
        values (${R.agentAction}, 1, ${R.agentRun}, ${agent}, 'crm.task.create', '{}'::jsonb, 'automatic',
          'executed', ${R.undoneTask}, ${AGENT_PRINCIPAL_IDS[agent]})`;

      // ---- the assistant's reply that offered a visit to the project since cancelled, far ahead
      const concierge = 'agent:concierge';
      await tx`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, request_id)
        values (${R.conciergeRun}, 1, ${concierge}, ${AGENT_PRINCIPAL_IDS[concierge]}, 'matrix',
          'messaging.reply.send', 'proposed', 'matrix')`;
      await tx`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy, state,
          created_by)
        values (${R.endedReply}, 1, ${R.conciergeRun}, ${concierge}, 'messaging.reply.send',
          ${tx.json({ threadId: R.thread })}, 'needs_approval', 'proposed', ${AGENT_PRINCIPAL_IDS[concierge]})`;
      await tx`insert into visit_offers (id, entity_id, thread_id, project_id, milestone_id, batch_id, position,
          engineer_id, starts_at, ends_at, expires_at, action_id, created_by)
        values (${R.endedOffer}, 1, ${R.thread}, ${R.endedProject}, ${R.endedStep}, ${R.endedOffer}, 1,
          ${R.engineer}, '2098-06-04T04:00:00Z', '2098-06-04T06:00:00Z', '2098-06-03T00:00:00Z',
          ${R.endedReply}, ${AGENT_PRINCIPAL_IDS[concierge]})`;

      // ---- a vendors import to undo, a file a newer one replaced, and the chat's audio and video
      const files = [
        [R.vendorsFile, 'import', 'text/csv', 'ready', null],
        [R.retiredFile, 'print_proof', 'application/pdf', 'rejected', 'file_replaced'],
        [R.voiceNoteFile, 'whatsapp_media', 'audio/ogg', 'ready', null],
      ] as const;
      for (const [id, purpose, type, status, reason] of files) {
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
            status, scan_result, created_at, updated_at, created_by)
          values (${id}, 1, ${purpose}, 'matrix', ${`matrix/${id}`}, 'matrix file', ${type}, 1,
            ${'f'.repeat(64)}, ${status}, ${reason === null ? null : tx.json({ rejectReason: reason })},
            '1989-12-01', '1989-12-01', ${owner})`;
      }
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status,
          created_at, updated_at, created_by)
        values (${R.labelSheet}, 1, 'package_label_sheet', 'matrix', ${`1/package_label_sheet/${R.labelSheet}.pdf`},
          'matrix file', 'application/pdf', 1, ${'f'.repeat(64)}, 'ready', '1989-12-01', '1989-12-01', ${owner})`;
      await tx`insert into vendors (id, name, created_by)
        values (${R.importedVendor}, 'matrix imported vendor', ${owner})`;
      await tx`insert into import_jobs (id, entity_id, kind, file_id, format, columns_json, state, created_by)
        values (${R.vendorsImport}, 1, 'vendors', ${R.vendorsFile}, 'csv', '[]'::jsonb, 'committed', ${owner})`;
      await tx`insert into import_rows (job_id, entity_id, row_no, raw_json, state, created_type, created_id,
          created_by)
        values (${R.vendorsImport}, 1, 1, '{}'::jsonb, 'committed', 'vendor', ${R.importedVendor}, ${owner})`;
      await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, provider_message_id,
          file_id, created_at) values
        (${R.voiceNote}, 1, ${R.thread}, 'inbound', 'media', 'matrix-voice-note', ${R.voiceNoteFile}, '1989-12-01'),
        (${R.video}, 1, ${R.thread}, 'inbound', 'media', 'matrix-video', null, '1989-12-01')`;
    }),
  );
}
