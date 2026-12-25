// FN6's job cost journey fixtures (`e2e/job-costs.spec.ts`), written by the seed on the host as
// the table owner, afresh each run. In company 1, one job whose sources go into their own tables,
// so FN6's triggers write the job's budget and costs as they would in use: the order is made a
// draft and then confirmed (its budget, one pump at ₹30,000); its delivered dispatch's issue gets
// its unit cost (material); J6's labour charge, its reversal and a crane charge (labour, other);
// R3's replacement cost and the supplier's credit on the delivered pump (warranty). FN5's writer
// runs in Accounts' approval only, so its expense entry is written here as it writes it. A sales
// invoice with GST and a credit note are linked to the order in Tally's mirror, and the seeded
// field engineer has a visit on the project. A second order, whose pump was issued at more than its
// budget, is the job over budget; it has no project and no bill. Fixed ids, so a run replaces the last. Every name and
// figure is a test value for these journeys alone.
import { newId } from '@shakti/contracts';
import { asMigrator, tierId } from '@shakti/db/testing';
import { JOB_COST_JOURNEY as J } from '../support/users';

const P = '01990000-0000-7000-8000-0000e2f6';
const id = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;
const ACCOUNT = id(0x0001);
const LINK = id(0x0002);
const SITE = id(0x0003);
const VENDOR = id(0x0004);
const HUB = id(0x0005);
const DISPATCH_BIN = id(0x0006);
const ITEM = id(0x0007);
const ITEM_COST = id(0x0008);
const RATE = id(0x0009);
const LINE = id(0x0101);
const STEP = id(0x0201);
const SLOT = id(0x0202);
const FAILED = id(0x0301);
const REPLACEMENT = id(0x0302);
const PHOTO = id(0x0303);
const DISPATCH = id(0x0304);
const DISPATCH_LINE = id(0x0305);
const DISPATCH_SERIAL = id(0x0306);
const ISSUE = id(0x0307);
const CLAIM = id(0x0308);
const CHARGE = id(0x0401);
const REVERSAL = id(0x0402);
const CRANE = id(0x0403);
const EMPLOYEE = id(0x0501);
const EXPENSE_CLAIM = id(0x0502);
const EXPENSE_LINE = id(0x0503);
const RECEIPT = id(0x0504);
const EXPENSE_ENTRY = id(0x0505);
const CONNECTOR = id(0x0601);
const INVOICE = id(0x0602);
const CREDIT_NOTE = id(0x0603);
const INVOICE_LINK = id(0x0604);
const CREDIT_LINK = id(0x0605);
const SHA = 'f'.repeat(64);
const PARTY = J.customer;
// The second job, over its budget: an order of one pump whose issue cost more than planned.
const OVER_LINE = id(0x0111);
const OVER_SERIAL = id(0x0311);
const OVER_PHOTO = id(0x0312);
const OVER_DISPATCH = id(0x0314);
const OVER_ISSUE = id(0x0317);

/** Makes the job cost fixtures again. */
export async function ensureJobCostJourneys(people: {
  executive: string;
  projectManager: string;
  fieldEngineer: string;
}): Promise<void> {
  const e = J.entityId;
  const by = people.executive;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const like = `${P}%`;
      // The ledgers, costs, links and claims are never removed by a request; the seed's own go.
      await tx`set local session_replication_role = replica`;
      await tx`delete from job_cost_entries
                where so_id in (${J.orderId}, ${J.over.orderId}) or project_id = ${J.projectId} or id::text like ${like}`;
      await tx`delete from job_budgets where sales_order_id in (${J.orderId}, ${J.over.orderId})`;
      await tx`delete from reconciliation_links where id::text like ${like}`;
      await tx`delete from tally_vouchers where id::text like ${like}`;
      await tx`delete from tally_connectors where id = ${CONNECTOR}`;
      await tx`delete from principals where id = ${CONNECTOR}`;
      await tx`delete from warranty_claim_costs where claim_id = ${CLAIM}`;
      await tx`delete from warranty_claims where id = ${CLAIM}`;
      await tx`delete from stock_movement_costs where movement_id in (${ISSUE}, ${OVER_ISSUE})`;
      await tx`delete from stock_movements where id in (${ISSUE}, ${OVER_ISSUE})`;
      await tx`delete from dispatch_serials where id = ${DISPATCH_SERIAL}`;
      await tx`delete from dispatch_lines where id = ${DISPATCH_LINE}`;
      await tx`delete from dispatches where id in (${DISPATCH}, ${OVER_DISPATCH})`;
      await tx`delete from serials where id in (${FAILED}, ${REPLACEMENT}, ${OVER_SERIAL})`;
      await tx`delete from files where id in (${PHOTO}, ${RECEIPT}, ${OVER_PHOTO})`;
      await tx`delete from project_cost_lines where project_id = ${J.projectId}`;
      await tx`delete from expense_lines where id = ${EXPENSE_LINE}`;
      await tx`delete from expense_claims where id = ${EXPENSE_CLAIM}`;
      await tx`delete from employees where id = ${EMPLOYEE}`;
      await tx`delete from schedule_slots where id = ${SLOT}`;
      await tx`delete from project_assignments where project_id = ${J.projectId}`;
      await tx`delete from project_milestones where project_id = ${J.projectId}`;
      await tx`delete from projects where id = ${J.projectId}`;
      await tx`delete from sales_order_lines where sales_order_id in (${J.orderId}, ${J.over.orderId})`;
      await tx`delete from sales_orders where id in (${J.orderId}, ${J.over.orderId})`;
      await tx`set local session_replication_role = origin`;

      // The customer, the supplier, a hub of the seed's own and a costed pump.
      await tx`insert into accounts (id, type, name, created_by)
        values (${ACCOUNT}, 'farm', ${PARTY}, ${by}) on conflict (id) do nothing`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${LINK}, ${ACCOUNT}, ${e}, ${by}, ${by}) on conflict (id) do nothing`;
      await tx`insert into customer_sites (id, account_id, type, village, district, created_by)
        values (${SITE}, ${ACCOUNT}, 'rooftop', 'Journey job village', 'Jaipur', ${by})
        on conflict (id) do nothing`;
      await tx`insert into vendors (id, name, created_by)
        values (${VENDOR}, 'Journey job cost supplier', ${by}) on conflict (id) do nothing`;
      await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
        values (${HUB}, 'JRNJOBHUB', 'Journey job cost hub', 'godown', '08', '302044', ${by})
        on conflict (id) do nothing`;
      await tx`insert into bins (id, warehouse_id, code, kind, created_by)
        values (${DISPATCH_BIN}, ${HUB}, 'DISPATCH', 'dispatch', ${by}) on conflict (id) do nothing`;
      await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked, warranty_months)
        values (${ITEM}, 'JRN-JOB-PUMP', 'Journey job cost pump', 'pump', '8413', 'nos', true, 24)
        on conflict (id) do nothing`;
      await tx`insert into item_costs (id, item_id, entity_id, moving_avg_cost, last_positive_avg_cost, as_of)
        values (${ITEM_COST}, ${ITEM}, ${e}, 30000.0000, 30000.0000, now())
        on conflict (id) do update set moving_avg_cost = 30000.0000, last_positive_avg_cost = 30000.0000`;
      await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref)
        values (${RATE}, ${ITEM}, 18.00, '2026-04-01', 'journeys') on conflict (id) do nothing`;

      // The order, made a draft and then confirmed: its budget is taken then.
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                 tier_id, place_of_supply_state, supply_kind, subtotal, cgst, sgst, igst, tax_total,
                 round_off, grand_total, created_by)
        values (${J.orderId}, ${e}, ${J.soNo}, '2098-99', ${ACCOUNT}, 'farm', ${SITE},
                ${tierId('retail')}, '08', 'intra', 50000, 4500, 4500, 0, 9000, 0, 59000, ${by})`;
      await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku,
                 description, unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value,
                 cgst, sgst, igst, line_total)
        values (${LINE}, ${e}, ${J.orderId}, 1, ${ITEM}, 'JRN-JOB-PUMP', 'Journey job cost pump', 'nos',
                1, 50000, '8413', ${RATE}, 18.00, 50000, 4500, 4500, 0, 59000)`;
      await tx`update sales_orders set state = 'confirmed', state_changed_at = now(),
                 confirmed_at = now(), confirmed_by = ${by}
                where id = ${J.orderId}`;

      // Its project, with a visit by the field engineer.
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                 segment, scheme, flow, owner_id, created_by)
        values (${J.projectId}, ${e}, ${J.projectNo}, '2098-99', ${J.orderId}, ${ACCOUNT}, ${SITE},
                'commercial_epc', 'none', 'standard', ${people.projectManager}, ${people.projectManager})`;
      await tx`insert into project_milestones (id, entity_id, project_id, position, key)
        values (${STEP}, ${e}, ${J.projectId}, 1, 'installation')`;
      await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        values (${newId()}, ${e}, ${J.projectId}, ${people.fieldEngineer}, ${by})`;
      await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id,
                 starts_at, ends_at, state, confirmed_at, confirmed_by, proposed_by, created_by)
        values (${SLOT}, ${e}, ${J.projectId}, ${STEP}, ${people.fieldEngineer},
                '2098-08-03T04:30:00Z', '2098-08-03T08:30:00Z', 'confirmed', now(), ${by}, ${by}, ${by})`;

      // The delivered dispatch of the pump. Its rows are written as D2's definers leave them, with
      // the triggers that guard those definers' paths set aside; the issue's unit cost then goes in
      // as app.stock_move() writes it, and FN6's trigger costs it on the order.
      await tx`set local session_replication_role = replica`;
      await tx`insert into serials (id, entity_id, item_id, serial_no, state, account_id, site_id,
                 delivered_at, warranty_until, created_by) values
        (${FAILED}, ${e}, ${ITEM}, 'JRN-JOB-0901', 'with_customer', ${ACCOUNT}, ${SITE}, now(),
         (now() + interval '24 months')::date, ${by}),
        (${REPLACEMENT}, ${e}, ${ITEM}, 'JRN-JOB-0902', 'with_customer', ${ACCOUNT}, ${SITE}, now(),
         (now() + interval '24 months')::date, ${by})`;
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                 status, created_by) values
        (${PHOTO}, ${e}, 'arrival_photo', 'journeys', ${`journeys/${PHOTO}`}, 'arrival.jpg', 'image/jpeg',
         1, ${SHA}, 'ready', ${by}),
        (${RECEIPT}, ${e}, 'expense_receipt', 'journeys', ${`journeys/${RECEIPT}`}, 'bill.png',
         'image/png', 1, ${SHA}, 'ready', ${by})`;
      await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id,
                 state, vehicle_no, consignment_value, departed_at, delivered_at, arrival_photo_file_id,
                 created_by, updated_by)
        values (${DISPATCH}, ${e}, ${J.dispatchNo}, 'delivery', ${J.orderId}, ${HUB}, 'delivered',
                'RJ14AB1234', 59000, now(), now(), ${PHOTO}, ${by}, ${by})`;
      await tx`insert into dispatch_lines (id, entity_id, dispatch_id, position, sales_order_line_id,
                 item_id, qty, qty_picked, value, created_by)
        values (${DISPATCH_LINE}, ${e}, ${DISPATCH}, 1, ${LINE}, ${ITEM}, 1, 1, 59000, ${by})`;
      await tx`insert into dispatch_serials (id, entity_id, dispatch_id, dispatch_line_id, serial_id, created_by)
        values (${DISPATCH_SERIAL}, ${e}, ${DISPATCH}, ${DISPATCH_LINE}, ${FAILED}, ${by})`;
      await tx`insert into stock_movements (id, entity_id, item_id, serial_id, from_bin_id, qty, reason,
                 ref_type, ref_id, batch_id, moved_by)
        values (${ISSUE}, ${e}, ${ITEM}, ${FAILED}, ${DISPATCH_BIN}, 1, 'issue', 'dispatch', ${DISPATCH},
                ${ISSUE}, ${by})`;
      await tx`update sales_orders set state = 'dispatched', state_changed_at = now()
                where id = ${J.orderId}`;
      // R3's claim on the delivered pump, closed with the supplier's credit.
      await tx`insert into warranty_claims (id, entity_id, claim_no, account_id, site_id, item_id, serial_id,
                 reported_fault, state, replacement_serial_id, vendor_id, supplier_rma_ref, settlement,
                 created_by, updated_by)
        values (${CLAIM}, ${e}, ${J.claimNo}, ${ACCOUNT}, ${SITE}, ${ITEM}, ${FAILED},
                'The pump trips at start', 'closed', ${REPLACEMENT}, ${VENDOR}, 'RMA-JRN-0901', 'credit',
                ${by}, ${by})`;
      await tx`set local session_replication_role = origin`;
      await tx`insert into stock_movement_costs (movement_id, entity_id, unit_cost)
        values (${ISSUE}, ${e}, 30000.0000)`;
      await tx`insert into warranty_claim_costs (claim_id, entity_id, replacement_cost, supplier_credit_amount)
        values (${CLAIM}, ${e}, 28000.00, 25000.00)`;

      // J6's charges: two fitters for a day, taken back, and a crane.
      await tx`insert into project_cost_lines (id, entity_id, project_id, kind, quantity, rate, amount,
                 note, created_by)
        values (${CHARGE}, ${e}, ${J.projectId}, 'labour', 2, 1500.00, 3000.00, 'Two fitters for a day', ${by})`;
      await tx`insert into project_cost_lines (id, entity_id, project_id, kind, quantity, rate, amount,
                 note, reverses_id, created_by)
        values (${REVERSAL}, ${e}, ${J.projectId}, 'labour', -2, 1500.00, -3000.00, 'Entered twice',
                ${CHARGE}, ${by})`;
      await tx`insert into project_cost_lines (id, entity_id, project_id, kind, quantity, rate, amount,
                 note, created_by)
        values (${CRANE}, ${e}, ${J.projectId}, 'other_direct', 1, 1200.00, 1200.00, 'Crane hire', ${by})`;

      // FN5: an approved claim's line on the project, and its entry as Accounts' approval writes it.
      await tx`set local session_replication_role = replica`;
      await tx`insert into employees (id, entity_id, name, joined_on, created_by)
        values (${EMPLOYEE}, ${e}, 'Journey job cost fitter', '2026-04-01', ${by})`;
      await tx`insert into expense_claims (id, entity_id, employee_id, state, total, submitted_at,
                 manager_approved_by, manager_approved_at, approved_by, approved_at, created_by)
        values (${EXPENSE_CLAIM}, ${e}, ${EMPLOYEE}, 'approved', 850.00, now(), ${by}, now(), ${by},
                now(), ${by})`;
      await tx`insert into expense_lines (id, entity_id, claim_id, category, spent_on, amount, description,
                 receipt_file_id, project_id, created_by)
        values (${EXPENSE_LINE}, ${e}, ${EXPENSE_CLAIM}, 'travel',
                (now() at time zone 'Asia/Kolkata')::date, 850.00, 'Bus to the site', ${RECEIPT},
                ${J.projectId}, ${by})`;
      await tx`set local session_replication_role = origin`;
      await tx`insert into job_cost_entries (id, entity_id, project_id, type, amount, incurred_on, ref_type,
                 ref_id, created_by)
        values (${EXPENSE_ENTRY}, ${e}, ${J.projectId}, 'expense', 850.00,
                (now() at time zone 'Asia/Kolkata')::date, 'expense_line', ${EXPENSE_LINE}, ${by})`;

      // Tally's mirror: the invoice of ₹50,000 with CGST and SGST and a credit note of ₹5,000,
      // each linked to the order.
      await tx`insert into principals (id, kind, display_name)
        values (${CONNECTOR}, 'system', 'Journey job cost connector')`;
      await tx`insert into tally_connectors (id, name, key_sealed, key_hint, created_by)
        values (${CONNECTOR}, 'Journey job cost connector', ${tx.json({ v: 1 })}, 'jjc1', ${by})`;
      const voucher = (
        voucherId: string,
        type: 'sales' | 'credit_note',
        no: string,
        amount: string,
        ledger: { ledgerName: string; amount: string }[],
      ) => tx`insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id, type,
                 type_name, voucher_no, voucher_date, party_name, amount, is_cancelled, is_optional,
                 payload_json, state, state_changed_at, received_at, updated_at)
        values (${voucherId}, ${e}, 'Journey job cost books', ${CONNECTOR}, ${`jrn-job-${voucherId}`}, 1,
                ${type}, ${type === 'sales' ? 'Sales GST' : 'Credit Note'}, ${no},
                (now() at time zone 'Asia/Kolkata')::date, ${PARTY}, ${amount}, false, false,
                ${tx.json({ ledgerEntries: ledger, inventoryEntries: [] })}, 'linked', now(), now(), now())`;
      await voucher(INVOICE, 'sales', J.invoiceNo, '59000.00', [
        { ledgerName: PARTY, amount: '59000.00' },
        { ledgerName: 'Sales Solar Pumps 18%', amount: '-50000.00' },
        { ledgerName: 'Output CGST 9%', amount: '-4500.00' },
        { ledgerName: 'Output SGST 9%', amount: '-4500.00' },
      ]);
      await voucher(CREDIT_NOTE, 'credit_note', J.creditNoteNo, '5900.00', [
        { ledgerName: PARTY, amount: '-5900.00' },
        { ledgerName: 'Sales Returns', amount: '5000.00' },
        { ledgerName: 'Output CGST 9%', amount: '450.00' },
        { ledgerName: 'Output SGST 9%', amount: '450.00' },
      ]);
      for (const [linkId, voucherId, applied] of [
        [INVOICE_LINK, INVOICE, '0.00'],
        [CREDIT_LINK, CREDIT_NOTE, '5900.00'],
      ] as const) {
        await tx`insert into reconciliation_links (id, entity_id, tally_voucher_id, voucher_alter_id,
                   sales_order_id, ref_type, ref_id, method, applied, created_by)
          values (${linkId}, ${e}, ${voucherId}, 1, ${J.orderId}, 'sales_order', ${J.orderId}, 'manual',
                  ${applied}, ${by})`;
      }

      // The second job: the same pump, budgeted at ₹30,000, issued at ₹34,500. No project, no bill.
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                 tier_id, place_of_supply_state, supply_kind, subtotal, cgst, sgst, igst, tax_total,
                 round_off, grand_total, created_by)
        values (${J.over.orderId}, ${e}, ${J.over.soNo}, '2098-99', ${ACCOUNT}, 'farm', ${SITE},
                ${tierId('retail')}, '08', 'intra', 50000, 4500, 4500, 0, 9000, 0, 59000, ${by})`;
      await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku,
                 description, unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value,
                 cgst, sgst, igst, line_total)
        values (${OVER_LINE}, ${e}, ${J.over.orderId}, 1, ${ITEM}, 'JRN-JOB-PUMP',
                'Journey job cost pump', 'nos', 1, 50000, '8413', ${RATE}, 18.00, 50000, 4500, 4500, 0,
                59000)`;
      await tx`update sales_orders set state = 'confirmed', state_changed_at = now(),
                 confirmed_at = now(), confirmed_by = ${by}
                where id = ${J.over.orderId}`;
      await tx`set local session_replication_role = replica`;
      await tx`insert into serials (id, entity_id, item_id, serial_no, state, account_id, site_id,
                 delivered_at, warranty_until, created_by)
        values (${OVER_SERIAL}, ${e}, ${ITEM}, 'JRN-JOB-0911', 'with_customer', ${ACCOUNT}, ${SITE},
                now(), (now() + interval '24 months')::date, ${by})`;
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                 status, created_by)
        values (${OVER_PHOTO}, ${e}, 'arrival_photo', 'journeys', ${`journeys/${OVER_PHOTO}`},
                'arrival.jpg', 'image/jpeg', 1, ${SHA}, 'ready', ${by})`;
      await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id,
                 state, vehicle_no, consignment_value, departed_at, delivered_at, arrival_photo_file_id,
                 created_by, updated_by)
        values (${OVER_DISPATCH}, ${e}, ${J.over.dispatchNo}, 'delivery', ${J.over.orderId}, ${HUB},
                'delivered', 'RJ14AB1234', 59000, now(), now(), ${OVER_PHOTO}, ${by}, ${by})`;
      await tx`insert into stock_movements (id, entity_id, item_id, serial_id, from_bin_id, qty, reason,
                 ref_type, ref_id, batch_id, moved_by)
        values (${OVER_ISSUE}, ${e}, ${ITEM}, ${OVER_SERIAL}, ${DISPATCH_BIN}, 1, 'issue', 'dispatch',
                ${OVER_DISPATCH}, ${OVER_ISSUE}, ${by})`;
      await tx`update sales_orders set state = 'dispatched', state_changed_at = now()
                where id = ${J.over.orderId}`;
      await tx`set local session_replication_role = origin`;
      await tx`insert into stock_movement_costs (movement_id, entity_id, unit_cost)
        values (${OVER_ISSUE}, ${e}, 34500.0000)`;
    }),
  );
}
