import {
  AGENT_ROLE_KEYS,
  JOB_COST_SHEET_ENTRIES_MAX,
  newId,
  type JobCostPageDto,
  type JobCostSheetDto,
  type Principal,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  databaseNow,
  principalFor,
} from '@shakti/db/testing';
import { withRequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { voiceSessionPrincipal } from '../../src/auth/voice-principal';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import {
  createDispatch,
  deliverDispatch,
  departDispatch,
  pickDispatch,
  readyDispatch,
} from '../../src/commands/inventory/dispatch';
import {
  identifyWarrantySerial,
  raiseWarrantyClaim,
  raiseWarrantyRma,
  replaceWarranty,
  settleWarrantyClaim,
} from '../../src/commands/inventory/warranty';
import { addCostLine, reverseCostLine } from '../../src/commands/projects/cost-lines';
import { confirmSalesOrder } from '../../src/commands/sales/confirm-order';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import {
  getJobCost,
  listJobCosts,
  readJobCostSummary,
  type JobCostReadContext,
} from '../../src/queries/finance/job-costs';
import { stockMove } from '../../src/stock/move';
import { reservationFixture, type ReservationFixture } from '../stock/reservation-fixture';
import { stockFixture, type StockFixture } from '../stock/stock-fixture';

afterAll(closeDb);

/**
 * FN6 job costing (docs/03-roadmap-appendix/phase5.md §8.2, §13): each source writes its job cost
 * entry once, in its own transaction, through the sources' own commands (a dispatch's issue, J6's
 * charges and their reversal, R3's replacement and the supplier's credit); a transfer and a serial
 * no dispatch delivered write none; the backfill writes for sources made with FN6's triggers set
 * aside what the writers would, and run again writes nothing twice; every job's entries equal their
 * sources; the budget is taken once, at the first confirmation, a kit by its components and an item
 * with no cost counted; revenue is the taxable value of the standing sales vouchers less the credit
 * notes; the job sheet's figures count every cost, as the list's do, however many it lists; and the
 * three queries are refused to everyone without `finance.cost.read` and `finance.read` for the
 * company. Company 2; values are test data.
 */

const E = 2;
const PIN = '302044';
let s: StockFixture;
let f: ReservationFixture;
let exec: Principal;
let manager: Principal;
let lc: Principal;
let accounts: Principal;
let engineer: Principal;
let crewMate: Principal;
let standBy: Principal;
let quarantine: string;
let otherReceiving: string;
let vendor: string;
const orders: string[] = [];

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ) as Promise<T>;
}

async function gain(itemId: string, qty: string, unitCost: string, serialNo?: string) {
  await asPrincipal(manager, ({ tx }) =>
    stockMove(tx, [
      {
        reason: 'adjust_gain',
        entityId: E,
        itemId,
        toBinId: s.binA,
        qty,
        serialNo: serialNo ?? null,
        unitCost,
      },
    ]),
  );
}

let itemSeq = 0;
async function freshItem(tracked = false, stocked = true): Promise<string> {
  const id = newId();
  itemSeq += 1;
  await asMigrator(
    (m) => m`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked, is_active,
                                is_stocked, warranty_months)
      values (${id}, ${`JC-${f.tag}-${String(itemSeq)}`}, ${`Job cost item ${f.tag} ${String(itemSeq)}`},
              'pump', '8413', 'nos', ${tracked}, true, ${stocked}, ${tracked ? 24 : null})`,
  );
  return id;
}

let orderSeq = 0;
/** A draft order of the fixture's customer, confirmed through `sales.order.confirm`. */
async function confirmedOrder(
  lines: readonly ({ itemId: string } | { kitId: string })[],
  qtys: readonly string[],
  total = '1000.00',
): Promise<string> {
  const orderId = newId();
  const seq = (orderSeq += 1);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id, tier_id,
                 place_of_supply_state, supply_kind, subtotal, cgst, sgst, igst, tax_total, round_off,
                 grand_total, created_by)
        values (${orderId}, ${E}, ${`JC${f.tag}/${String(seq)}`}, '2098-99', ${f.account}, 'farm',
                ${f.site}, ${f.tierId}, '08', 'intra', ${total}, 0, 0, 0, 0, 0, ${total}, ${lc.id})`;
      for (const [i, line] of lines.entries()) {
        const itemId = 'itemId' in line ? line.itemId : null;
        const kitId = 'kitId' in line ? line.kitId : null;
        await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, kit_id, sku,
                   description, unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value, cgst,
                   sgst, igst, line_total)
          values (${newId()}, ${E}, ${orderId}, ${i + 1}, ${itemId}, ${kitId}, ${`JL-${f.tag}`},
                  'job cost test line', 'nos', ${qtys[i] ?? '1'}, 0, '8413', ${f.taxRate}, 12.00,
                  ${i === 0 ? total : '0.00'}, 0, 0, 0, ${i === 0 ? total : '0.00'})`;
      }
    }),
  );
  const out = await run<{ outcome: string }>(lc, confirmSalesOrder, { entityId: E, orderId });
  expect(out.outcome).toBe('confirmed');
  await asMigrator(
    (m) => m`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                                             paid_amount, due_rule, state, created_by)
      values (${newId()}, ${E}, ${orderId}, 1, 'advance', 'Advance', ${total}, ${total},
              'on_confirmation', 'paid', ${lc.id})`,
  );
  orders.push(orderId);
  return orderId;
}

async function photo(by: Principal): Promise<string> {
  const id = newId();
  await asMigrator(
    (
      m,
    ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                status, created_by)
      values (${id}, ${E}, 'arrival_photo', 'test', ${`test/${id}`}, 'arrival.jpg', 'image/jpeg', 1,
              ${'c'.repeat(64)}, 'ready', ${by.id})`,
  );
  return id;
}

interface Line {
  id: string;
  itemId: string;
  qty: string;
}

async function linesOf(dispatchId: string): Promise<Line[]> {
  return asMigrator(
    (m) => m<Line[]>`select id, item_id as "itemId", qty::text as qty from dispatch_lines
                      where dispatch_id = ${dispatchId} order by position`,
  );
}

interface EntryRow {
  type: string;
  amount: string;
  refType: string;
  refId: string;
  soId: string | null;
  projectId: string | null;
  incurredOn: string;
}

/** The job cost entries of the order and its projects, as the table owner reads them. */
async function entriesOf(orderId: string): Promise<EntryRow[]> {
  return asMigrator(
    (m) => m<EntryRow[]>`
      select e.type, e.amount::text as amount, e.ref_type as "refType", e.ref_id as "refId",
             e.so_id as "soId", e.project_id as "projectId", e.incurred_on::text as "incurredOn"
        from job_cost_entries e
       where e.so_id = ${orderId}
          or e.project_id in (select id from projects where sales_order_id = ${orderId})
       order by e.created_at, e.id`,
  );
}

async function budgetOf(
  orderId: string,
): Promise<{ amount: string; uncosted: number; takenAt: string } | undefined> {
  const [row] = await asMigrator(
    (m) => m<{ amount: string; uncosted: number; takenAt: string }[]>`
      select amount::text as amount, uncosted_items as uncosted, taken_at::text as "takenAt"
        from job_budgets where sales_order_id = ${orderId}`,
  );
  return row;
}

/**
 * Every source of the orders, by FN6's rules, worked out apart from the triggers: what the
 * entries of the orders must equal.
 */
async function sourcesOf(
  orderIds: string[],
): Promise<{ refType: string; refId: string; amount: string }[]> {
  return asMigrator(
    (m) => m<{ refType: string; refId: string; amount: string }[]>`
      select 'stock_movement' as "refType", mv.id as "refId",
             round(mv.qty * k.unit_cost, 2)::text as amount
        from stock_movements mv
        join stock_movement_costs k on k.movement_id = mv.id
        join dispatches d on d.id = mv.ref_id
       where mv.reason = 'issue' and mv.ref_type = 'dispatch' and d.sales_order_id = any(${orderIds})
         and round(mv.qty * k.unit_cost, 2) <> 0
      union all
      select 'project_cost_line', l.id, l.amount::text
        from project_cost_lines l join projects p on p.id = l.project_id
       where p.sales_order_id = any(${orderIds}) and l.amount <> 0
      union all
      select 'warranty_replacement', w.claim_id, w.replacement_cost::text
        from warranty_claim_costs w
        join warranty_claims c on c.id = w.claim_id
        join dispatch_serials ds on ds.serial_id = c.serial_id
        join dispatches d on d.id = ds.dispatch_id and d.state = 'delivered'
       where d.sales_order_id = any(${orderIds}) and w.replacement_cost > 0
      union all
      select 'warranty_credit', w.claim_id, (-w.supplier_credit_amount)::text
        from warranty_claim_costs w
        join warranty_claims c on c.id = w.claim_id
        join dispatch_serials ds on ds.serial_id = c.serial_id
        join dispatches d on d.id = ds.dispatch_id and d.state = 'delivered'
       where d.sales_order_id = any(${orderIds}) and w.supplier_credit_amount is not null
      order by 1, 2`,
  );
}

/** The database's time when the file began. */
let begun: Date;

beforeAll(async () => {
  begun = await databaseNow();
  exec = await createTestPrincipal('executive');
  manager = await createTestPrincipal('inventory_manager', [E]);
  lc = await createTestPrincipal('tele_caller_lc', [E]);
  accounts = await createTestPrincipal('accounts', [E]);
  // Two field engineers of the company, people with a role there (a crew is led by one).
  const people = await Promise.all(
    ['Job cost engineer', 'Job cost crew mate', 'Job cost stand-by'].map((name) =>
      createTestUser([{ entityId: E, roleKey: 'field_engineer' }], { name }),
    ),
  );
  engineer = principalFor('field_engineer', [E], { id: people[0]?.id ?? '' });
  crewMate = principalFor('field_engineer', [E], { id: people[1]?.id ?? '' });
  standBy = principalFor('field_engineer', [E], { id: people[2]?.id ?? '' });
  s = await stockFixture(exec.id);
  f = await reservationFixture(E, lc.id, PIN);
  quarantine = newId();
  otherReceiving = newId();
  vendor = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into bins (id, warehouse_id, code, kind, created_by) values
        (${quarantine}, ${s.hub}, 'Q1', 'quarantine', ${exec.id}),
        (${otherReceiving}, ${s.otherHub}, 'RECEIVING', 'receiving', ${exec.id}),
        (${newId()}, ${s.otherHub}, 'DISPATCH', 'dispatch', ${exec.id})`;
      await tx`insert into vendors (id, name, created_by)
        values (${vendor}, ${`Job cost vendor ${f.tag}`}, ${exec.id})`;
    }),
  );
});

afterAll(async () => {
  // The scheduling board and the slot finder read a company's first 200 engineers, so this file's
  // leave the company, and are never removed themselves: the audit trail names them.
  await asMigrator(
    (m) => m`delete from user_entity_roles where entity_id = ${E} and user_id in
               (select id from users where name in ('Job cost engineer', 'Job cost crew mate',
                 'Job cost stand-by'))`,
  );
  await asMigrator(
    (m) => m`update items set archived_at = now()
              where archived_at is null and (sku like ${`JC-${f.tag}-%`}
                 or sku in (${`SC-${s.tag}`}, ${`SP-${s.tag}`}, ${`RP-${f.tag}`}, ${`RI-${f.tag}`}))`,
  );
});

describe('the budget', () => {
  it('is taken once at the first confirmation: a kit by its components, an item with no cost counted, a service left out', async () => {
    await gain(f.panel, '10', '1000.00');
    await gain(f.inverter, '4', '5000.00');
    const uncosted = await freshItem();
    const orderId = await confirmedOrder(
      [{ kitId: f.kit }, { itemId: uncosted }, { itemId: f.service }],
      ['2', '3', '1'],
    );
    // 2 kits of 2 panels at ₹1,000 and an inverter at ₹5,000; the item with no cost counted.
    const first = await budgetOf(orderId);
    expect(first).toMatchObject({ amount: '14000.00', uncosted: 1 });

    // The averages move after the sale; the order goes on and comes back to confirmed (TC3's
    // reopen, R2's return): no second budget, and the first stands as taken.
    await gain(f.panel, '10', '3000.00');
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`update sales_orders set state = 'partially_dispatched' where id = ${orderId}`;
        await tx`update sales_orders set state = 'confirmed' where id = ${orderId}`;
      }),
    );
    expect(await budgetOf(orderId)).toEqual(first);
    // The table owner itself may not change it.
    await expect(
      asMigrator((m) => m`update job_budgets set amount = 1 where sales_order_id = ${orderId}`),
    ).rejects.toThrow();
    // Neither may a request role write one.
    await expect(
      asPrincipal(exec, ({ tx }) =>
        tx.execute(
          sql.raw(`insert into job_budgets (sales_order_id, entity_id, amount, uncosted_items)
                   values ('${orderId}', ${String(E)}, 1, 0)`),
        ),
      ),
    ).rejects.toThrow();
  });
});

interface WrittenEntry {
  type: string;
  amount: string;
  soId: string | null;
  projectId: string | null;
  incurredOn: string;
  refType: string;
  refId: string;
  createdBy: string;
}

/** The entries of an order and its projects with every column a writer fills, by source. */
async function writtenOf(orderId: string): Promise<WrittenEntry[]> {
  return asMigrator(
    (m) => m<WrittenEntry[]>`
      select e.type, e.amount::text as amount, e.so_id as "soId", e.project_id as "projectId",
             e.incurred_on::text as "incurredOn", e.ref_type as "refType", e.ref_id as "refId",
             e.created_by as "createdBy"
        from job_cost_entries e
       where e.so_id = ${orderId}
          or e.project_id in (select id from projects where sales_order_id = ${orderId})`,
  ).then((rows) => rows.sort(bySource));
}

/** One order for entries and sources alike: each source is one (ref_type, ref_id). */
function bySource(a: { refType: string; refId: string }, b: { refType: string; refId: string }) {
  return `${a.refType}:${a.refId}`.localeCompare(`${b.refType}:${b.refId}`);
}

/**
 * A draft order of the fixture's customer, then confirmed with every trigger set aside (the
 * budget's among them), as an order confirmed before FN6 stands. Not in `orders`: its sources are
 * the test's own.
 */
async function orderConfirmedWithoutTriggers(
  lines: readonly { itemId: string; qty: string }[],
): Promise<string> {
  const orderId = newId();
  const seq = (orderSeq += 1);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id, tier_id,
                 place_of_supply_state, supply_kind, subtotal, cgst, sgst, igst, tax_total, round_off,
                 grand_total, created_by)
        values (${orderId}, ${E}, ${`JC${f.tag}/${String(seq)}`}, '2098-99', ${f.account}, 'farm',
                ${f.site}, ${f.tierId}, '08', 'intra', 1000, 0, 0, 0, 0, 0, 1000, ${lc.id})`;
      for (const [i, line] of lines.entries()) {
        await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku,
                   description, unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value, cgst,
                   sgst, igst, line_total)
          values (${newId()}, ${E}, ${orderId}, ${i + 1}, ${line.itemId}, ${`JL-${f.tag}`},
                  'job cost test line', 'nos', ${line.qty}, 0, '8413', ${f.taxRate}, 12.00,
                  ${i === 0 ? '1000.00' : '0.00'}, 0, 0, 0, ${i === 0 ? '1000.00' : '0.00'})`;
      }
      await tx`set local session_replication_role = replica`;
      await tx`update sales_orders set state = 'confirmed', state_changed_at = now(),
                 confirmed_at = now(), confirmed_by = ${lc.id}
                where id = ${orderId}`;
    }),
  );
  return orderId;
}

describe('the backfill', () => {
  it('writes the entries and the budget of sources made before FN6 as the writers would, and nothing twice', async () => {
    // Each kind of source, made with FN6's triggers set aside (as the migrator, the sources' own
    // path guards with them), as the sources made before FN6 stand when its migration runs.
    const pump = await freshItem(true);
    const cable = await freshItem();
    const uncosted = await freshItem();
    await asMigrator(
      (
        m,
      ) => m`insert into item_costs (id, item_id, entity_id, moving_avg_cost, last_positive_avg_cost, as_of)
        values (${newId()}, ${pump}, ${E}, 8000.0000, 8000.0000, now()),
               (${newId()}, ${cable}, ${E}, 0, 133.3350, now())`,
    );
    const orderId = await orderConfirmedWithoutTriggers([
      { itemId: pump, qty: '1' },
      { itemId: cable, qty: '3' },
      { itemId: uncosted, qty: '2' },
    ]);
    const projectId = newId();
    const failed = newId();
    const replacement = newId();
    const dispatchId = newId();
    const dispatchLine = newId();
    const pumpIssue = newId();
    const cableIssue = newId();
    const swap = newId();
    const charge = newId();
    const reversal = newId();
    const contractor = newId();
    const crane = newId();
    const claimId = newId();
    const arrival = await photo(manager);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`insert into serials (id, entity_id, item_id, serial_no, state, account_id, site_id,
                   delivered_at, warranty_until, created_by) values
          (${failed}, ${E}, ${pump}, ${`JK-${f.tag}-1`}, 'with_customer', ${f.account}, ${f.site}, now(),
           '2099-03-31', ${exec.id}),
          (${replacement}, ${E}, ${pump}, ${`JK-${f.tag}-2`}, 'with_customer', ${f.account}, ${f.site},
           now(), '2099-03-31', ${exec.id})`;
        // The delivered dispatch: the pump and three lengths of cable left on it, one just before
        // midnight in India and one just after.
        await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id,
                   state, vehicle_no, consignment_value, departed_at, delivered_at, arrival_photo_file_id,
                   created_by, updated_by)
          values (${dispatchId}, ${E}, ${400_000_000 + Math.floor(Math.random() * 90_000_000)}, 'delivery',
                  ${orderId}, ${s.hub}, 'delivered', 'RJ14AB1234', 1000, now(), now(), ${arrival},
                  ${manager.id}, ${manager.id})`;
        await tx`insert into dispatch_lines (id, entity_id, dispatch_id, position, item_id, qty, qty_picked,
                   value, created_by)
          values (${dispatchLine}, ${E}, ${dispatchId}, 1, ${pump}, 1, 1, 1000, ${manager.id})`;
        await tx`insert into dispatch_serials (id, entity_id, dispatch_id, dispatch_line_id, serial_id,
                   created_by)
          values (${newId()}, ${E}, ${dispatchId}, ${dispatchLine}, ${failed}, ${manager.id})`;
        await tx`insert into stock_movements (id, entity_id, item_id, serial_id, from_bin_id, qty, reason,
                   ref_type, ref_id, batch_id, moved_at, moved_by) values
          (${pumpIssue}, ${E}, ${pump}, ${failed}, ${s.binA}, 1, 'issue', 'dispatch', ${dispatchId},
           ${pumpIssue}, '2026-11-28T19:00:00Z', ${manager.id}),
          (${cableIssue}, ${E}, ${cable}, null, ${s.binA}, 3, 'issue', 'dispatch', ${dispatchId},
           ${pumpIssue}, '2026-11-28T18:00:00Z', ${manager.id})`;
        await tx`insert into stock_movement_costs (movement_id, entity_id, unit_cost) values
          (${pumpIssue}, ${E}, 8000.0000), (${cableIssue}, ${E}, 133.3350)`;
        // J6's charges on the order's project: fitters and their reversal, a contractor, a crane.
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                   scheme, flow, owner_id, created_by)
          values (${projectId}, ${E}, ${`JC/PRJ/${f.tag}/B`}, '2098-99', ${orderId}, ${f.account},
                  'commercial_epc', 'none', 'standard', ${exec.id}, ${exec.id})`;
        await tx`insert into project_cost_lines (id, entity_id, project_id, kind, vendor_id, quantity, rate,
                   amount, note, reverses_id, created_at, created_by) values
          (${charge}, ${E}, ${projectId}, 'labour', null, 2.5, 1200.00, 3000.00, 'Fitters', null,
           '2026-11-29T20:00:00Z', ${exec.id}),
          (${reversal}, ${E}, ${projectId}, 'labour', null, -2.5, 1200.00, -3000.00, 'Entered twice',
           ${charge}, '2026-11-30T05:00:00Z', ${exec.id}),
          (${contractor}, ${E}, ${projectId}, 'contractor', ${vendor}, 1, 2000.00, 2000.00, null, null,
           '2026-11-30T05:00:00Z', ${exec.id}),
          (${crane}, ${E}, ${projectId}, 'other_direct', null, 1, 450.00, 450.00, null, null,
           '2026-11-30T05:00:00Z', ${exec.id})`;
        // R3's claim on the delivered pump: replaced, and closed with the supplier's credit.
        await tx`insert into warranty_claims (id, entity_id, claim_no, account_id, site_id, item_id, serial_id,
                   reported_fault, state, replacement_serial_id, vendor_id, supplier_rma_ref, settlement,
                   created_by, updated_by)
          values (${claimId}, ${E}, ${`WC/JC/${f.tag}`}, ${f.account}, ${f.site}, ${pump}, ${failed},
                  'The pump trips at start', 'closed', ${replacement}, ${vendor}, ${`RMA-JK-${f.tag}`},
                  'credit', ${lc.id}, ${lc.id})`;
        await tx`insert into stock_movements (id, entity_id, item_id, serial_id, from_bin_id, qty, reason,
                   ref_type, ref_id, batch_id, moved_at, moved_by)
          values (${swap}, ${E}, ${pump}, ${replacement}, ${s.binA}, 1, 'warranty_replacement',
                  'warranty_claim', ${claimId}, ${swap}, '2026-11-30T19:30:00Z', ${manager.id})`;
        await tx`insert into warranty_claim_costs (claim_id, entity_id, replacement_cost,
                   supplier_credit_amount, updated_at)
          values (${claimId}, ${E}, 9000.00, 7000.00, '2026-12-01T20:00:00Z')`;
      }),
    );
    // Nothing was written for them: the triggers were set aside.
    expect(await writtenOf(orderId)).toEqual([]);
    expect(await budgetOf(orderId)).toBeUndefined();

    await asMigrator((m) => m`select app.job_costs_backfill(${[orderId]}::uuid[])`);

    const written = await writtenOf(orderId);
    // Each source once, at its signed amount, on its target, dated its day in India, by its actor.
    const onOrder = { soId: orderId, projectId: null };
    const onProject = { soId: null, projectId };
    const labour = { type: 'labour', refType: 'project_cost_line', createdBy: exec.id };
    expect(written).toEqual(
      [
        { ...labour, ...onProject, amount: '3000.00', incurredOn: '2026-11-30', refId: charge },
        { ...labour, ...onProject, amount: '-3000.00', incurredOn: '2026-11-30', refId: reversal },
        { ...labour, ...onProject, amount: '2000.00', incurredOn: '2026-11-30', refId: contractor },
        {
          ...labour,
          ...onProject,
          type: 'other',
          amount: '450.00',
          incurredOn: '2026-11-30',
          refId: crane,
        },
        {
          ...onOrder,
          type: 'material',
          amount: '8000.00',
          incurredOn: '2026-11-29',
          refType: 'stock_movement',
          refId: pumpIssue,
          createdBy: manager.id,
        },
        {
          ...onOrder,
          type: 'material',
          amount: '400.01',
          incurredOn: '2026-11-28',
          refType: 'stock_movement',
          refId: cableIssue,
          createdBy: manager.id,
        },
        {
          ...onOrder,
          type: 'warranty',
          amount: '9000.00',
          incurredOn: '2026-12-01',
          refType: 'warranty_replacement',
          refId: claimId,
          createdBy: lc.id,
        },
        {
          ...onOrder,
          type: 'warranty',
          amount: '-7000.00',
          incurredOn: '2026-12-02',
          refType: 'warranty_credit',
          refId: claimId,
          createdBy: lc.id,
        },
      ].sort(bySource),
    );
    // The same as the sources worked out apart.
    expect(written.map((e) => ({ refType: e.refType, refId: e.refId, amount: e.amount }))).toEqual(
      (await sourcesOf([orderId])).sort(bySource),
    );
    // The budget at the averages of the day it runs: the pump at ₹8,000, three lengths of cable at
    // the last average above zero, ₹133.335 (₹400.005), rounded once; the item with no cost counted.
    expect(await budgetOf(orderId)).toMatchObject({ amount: '8400.01', uncosted: 1 });

    // Run again, it writes nothing twice.
    const budget = await budgetOf(orderId);
    await asMigrator((m) => m`select app.job_costs_backfill(${[orderId]}::uuid[])`);
    expect(await writtenOf(orderId)).toEqual(written);
    expect(await budgetOf(orderId)).toEqual(budget);
  });
});

describe('the job sheet', () => {
  it('lists the oldest costs up to its limit and says so, its figures counting every cost as the list does', async () => {
    const orderId = await orderConfirmedWithoutTriggers([{ itemId: await freshItem(), qty: '1' }]);
    // One more cost than the sheet lists, written as the owner (no source stands behind them).
    await asMigrator(
      (m) => m`
        insert into job_cost_entries (id, entity_id, so_id, type, amount, incurred_on, ref_type, ref_id,
                                      created_by)
        select app.uuid_v7(), ${E}, ${orderId}, 'other', 1.25,
               (now() at time zone 'Asia/Kolkata')::date, 'project_cost_line', app.uuid_v7(), ${exec.id}
          from generate_series(1, ${JOB_COST_SHEET_ENTRIES_MAX + 1})`,
    );
    const sheet = await asPrincipal(accounts, (ctx) => getJobCost(ctx, { entityId: E, orderId }));
    expect(sheet.entries).toHaveLength(JOB_COST_SHEET_ENTRIES_MAX);
    expect(sheet.entriesCut).toBe(true);
    // 2,001 × ₹1.25.
    expect(sheet.rollup.costs.other).toBe('2501.25');
    expect(sheet.rollup.totalCost).toBe('2501.25');
    // The list's row for the job, in the period of the day it was confirmed, has the same figures.
    const [confirmed] = await asMigrator(
      (m) => m<{ at: Date }[]>`select confirmed_at as at from sales_orders where id = ${orderId}`,
    );
    const day = istCalendarDate(confirmed?.at ?? new Date(0));
    let cursor: string | undefined;
    let row: JobCostPageDto['items'][number] | undefined;
    do {
      const page = await asPrincipal(accounts, (ctx) =>
        listJobCosts(ctx, {
          entityId: E,
          state: 'confirmed',
          from: day,
          to: day,
          ...(cursor ? { cursor } : {}),
        }),
      );
      row = page.items.find((i) => i.orderId === orderId);
      cursor = page.nextCursor ?? undefined;
    } while (row === undefined && cursor !== undefined);
    expect(row?.rollup).toEqual(sheet.rollup);
  });

  it('lists the costs one transaction wrote by kind, then amount, whatever their ids', async () => {
    const orderId = await orderConfirmedWithoutTriggers([{ itemId: await freshItem(), qty: '1' }]);
    // One statement, so the three share their time; the ids run opposite to the order expected,
    // so a list that fell back on the id would show them backwards.
    const ids = [newId(), newId(), newId()].sort();
    await asMigrator(
      (m) => m`
        insert into job_cost_entries (id, entity_id, so_id, type, amount, incurred_on, ref_type, ref_id,
                                      created_by)
        select v.id, ${E}, ${orderId}, v.type, v.amount,
               (now() at time zone 'Asia/Kolkata')::date, 'project_cost_line', app.uuid_v7(), ${exec.id}
          from unnest(${ids}::uuid[], array['other', 'labour', 'labour'],
                      array[1200.00, 3000.00, -3000.00]::numeric[]) as v(id, type, amount)`,
    );
    const sheet = await asPrincipal(accounts, (ctx) => getJobCost(ctx, { entityId: E, orderId }));
    expect(sheet.entries.map((e) => [e.type, e.amount])).toEqual([
      ['labour', '-3000.00'],
      ['labour', '3000.00'],
      ['other', '1200.00'],
    ]);
  });
});

describe('the writers', () => {
  let orderId: string;
  let projectId: string;
  let pumpSerial: string;
  let pumpItem: string;
  let cableItem: string;
  let claimId: string;

  it('write one material entry per issue of a dispatch, at quantity × its unit cost, when it departs', async () => {
    pumpItem = await freshItem(true);
    cableItem = await freshItem();
    pumpSerial = `JP-${f.tag}-1`;
    await gain(pumpItem, '1', '8000.00', pumpSerial);
    await gain(cableItem, '2', '150.25');
    orderId = await confirmedOrder(
      [{ itemId: pumpItem }, { itemId: cableItem }],
      ['1', '2'],
      '20000.00',
    );
    expect(await budgetOf(orderId)).toMatchObject({ amount: '8300.50', uncosted: 0 });
    const made = await run<{ dispatchId: string }>(manager, createDispatch, {
      entityId: E,
      kind: 'delivery',
      salesOrderId: orderId,
      hubId: s.hub,
    });
    for (const line of await linesOf(made.dispatchId)) {
      await run(manager, pickDispatch, {
        entityId: E,
        dispatchId: made.dispatchId,
        lineId: line.id,
        ...(line.itemId === pumpItem ? { serialNos: [pumpSerial] } : { qty: line.qty }),
      });
    }
    await run(manager, readyDispatch, { entityId: E, dispatchId: made.dispatchId });
    expect(await entriesOf(orderId)).toEqual([]);
    await run(manager, departDispatch, { entityId: E, dispatchId: made.dispatchId });
    const entries = await entriesOf(orderId);
    expect(entries.map((e) => [e.type, e.amount, e.refType, e.soId]).sort()).toEqual(
      [
        ['material', '300.50', 'stock_movement', orderId],
        ['material', '8000.00', 'stock_movement', orderId],
      ].sort(),
    );
    await run(manager, deliverDispatch, {
      entityId: E,
      dispatchId: made.dispatchId,
      arrivalPhotoFileId: await photo(manager),
    });
    // Delivering moves nothing out of the company: no further entry.
    expect(await entriesOf(orderId)).toHaveLength(2);
  });

  it('write none for a transfer between hubs', async () => {
    const item = await freshItem();
    await gain(item, '3', '400.00');
    const made = await run<{ dispatchId: string }>(manager, createDispatch, {
      entityId: E,
      kind: 'transfer',
      hubId: s.hub,
      toHubId: s.otherHub,
      lines: [{ itemId: item, qty: '3.000' }],
    });
    const [line] = await linesOf(made.dispatchId);
    if (!line) throw new Error('no line');
    await run(manager, pickDispatch, {
      entityId: E,
      dispatchId: made.dispatchId,
      lineId: line.id,
      qty: '3.000',
    });
    await run(manager, readyDispatch, { entityId: E, dispatchId: made.dispatchId });
    await run(manager, departDispatch, { entityId: E, dispatchId: made.dispatchId });
    const [count] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from job_cost_entries e
          join stock_movements mv on mv.id = e.ref_id
         where e.ref_type = 'stock_movement' and mv.ref_id = ${made.dispatchId}`,
    );
    expect(count?.n).toBe(0);
  });

  it('write a J6 charge and its reversal as a positive and a negative entry that add to zero', async () => {
    projectId = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme,
                   flow, owner_id, created_by)
          values (${projectId}, ${E}, ${`JC/PRJ/${f.tag}`}, '2098-99', ${orderId}, ${f.account},
                  'commercial_epc', 'none', 'standard', ${exec.id}, ${exec.id})`;
      }),
    );
    const charge = await run<{ id: string }>(exec, addCostLine, {
      entityId: E,
      projectId,
      kind: 'labour',
      quantity: '2.5',
      rate: '1200.00',
      note: 'Fitters',
    });
    await run(exec, reverseCostLine, { entityId: E, lineId: charge.id, note: 'Entered twice' });
    await run(exec, addCostLine, {
      entityId: E,
      projectId,
      kind: 'other_direct',
      quantity: '1',
      rate: '450.00',
    });
    const onProject = (await entriesOf(orderId)).filter((e) => e.projectId === projectId);
    expect(onProject.map((e) => [e.type, e.amount, e.refType])).toEqual([
      ['labour', '3000.00', 'project_cost_line'],
      ['labour', '-3000.00', 'project_cost_line'],
      ['other', '450.00', 'project_cost_line'],
    ]);
    expect(onProject.every((e) => e.soId === null)).toBe(true);
  });

  it('write a warranty replacement and the supplier’s credit on the order that delivered the failed serial', async () => {
    const [failed] = await asMigrator(
      (m) =>
        m<
          { id: string }[]
        >`select id from serials where item_id = ${pumpItem} and serial_no = ${pumpSerial}`,
    );
    if (!failed) throw new Error('no serial');
    const claim = await run<{ id: string }>(manager, raiseWarrantyClaim, {
      entityId: E,
      serialId: failed.id,
      reportedFault: 'The pump trips at start',
    });
    claimId = claim.id;
    await run(manager, identifyWarrantySerial, { entityId: E, claimId, serialId: failed.id });
    const replacementNo = `JP-${f.tag}-2`;
    await gain(pumpItem, '1', '9000.00', replacementNo);
    await run(manager, replaceWarranty, {
      entityId: E,
      claimId,
      fromBinId: s.binA,
      replacementSerialNo: replacementNo,
      faultyBinId: quarantine,
    });
    const warranty = () =>
      entriesOf(orderId).then((rows) => rows.filter((e) => e.type === 'warranty'));
    // The average after the replacement's gain: (0 + 9,000) / 1, the failed pump having left.
    expect((await warranty()).map((e) => [e.amount, e.refType, e.refId, e.soId])).toEqual([
      ['9000.00', 'warranty_replacement', claimId, orderId],
    ]);
    await run(manager, raiseWarrantyRma, {
      entityId: E,
      claimId,
      vendorId: vendor,
      supplierRmaRef: `RMA-${f.tag}`,
    });
    await run(manager, settleWarrantyClaim, {
      entityId: E,
      claimId,
      settlement: 'credit',
      creditAmount: '7000.00',
    });
    expect((await warranty()).map((e) => [e.amount, e.refType])).toEqual([
      ['9000.00', 'warranty_replacement'],
      ['-7000.00', 'warranty_credit'],
    ]);
  });

  it('write none for a claim on a serial the installed-base import brought in', async () => {
    const item = await freshItem(true);
    const failed = newId();
    await asMigrator(
      (m) => m`insert into serials (id, entity_id, item_id, serial_no, state, account_id, site_id,
                                    warranty_until, created_by)
        values (${failed}, ${E}, ${item}, ${`JB-${f.tag}-1`}, 'with_customer', ${f.account}, ${f.site},
                '2099-03-31', ${exec.id})`,
    );
    const claim = await run<{ id: string }>(manager, raiseWarrantyClaim, {
      entityId: E,
      serialId: failed,
      reportedFault: 'No water flow',
    });
    await run(manager, identifyWarrantySerial, {
      entityId: E,
      claimId: claim.id,
      serialId: failed,
    });
    await gain(item, '1', '6000.00', `JB-${f.tag}-2`);
    await run(manager, replaceWarranty, {
      entityId: E,
      claimId: claim.id,
      fromBinId: s.binA,
      replacementSerialNo: `JB-${f.tag}-2`,
      faultyBinId: quarantine,
    });
    const [cost] = await asMigrator(
      (m) => m<{ c: string }[]>`select replacement_cost::text as c from warranty_claim_costs
                                where claim_id = ${claim.id}`,
    );
    expect(cost?.c).toBe('6000.00');
    const [count] = await asMigrator(
      (m) =>
        m<
          { n: number }[]
        >`select count(*)::int as n from job_cost_entries where ref_id = ${claim.id}`,
    );
    expect(count?.n).toBe(0);
  });

  it('write nothing twice: the backfill run again, or a source written again', async () => {
    const before = await entriesOf(orderId);
    const budget = await budgetOf(orderId);
    await asMigrator((m) => m`select app.job_costs_backfill(${[orderId]}::uuid[])`);
    // The claim's costs written again (an update that changes nothing) fire the writer again.
    await asMigrator(
      (m) => m`update warranty_claim_costs set updated_at = updated_at where claim_id = ${claimId}`,
    );
    expect(await entriesOf(orderId)).toEqual(before);
    expect(await budgetOf(orderId)).toEqual(budget);
    // Nobody writes an entry by hand.
    await expect(
      asPrincipal(exec, ({ tx }) =>
        tx.execute(
          sql.raw(`insert into job_cost_entries (id, entity_id, so_id, type, amount, incurred_on,
                     ref_type, ref_id, created_by)
                   values ('${newId()}', ${String(E)}, '${orderId}', 'other', 1, '2098-01-01', 'manual',
                           '${newId()}', '${exec.id}')`),
        ),
      ),
    ).rejects.toThrow();
  });

  it('give every job entries equal to its sources, each once', async () => {
    const entries = (await Promise.all(orders.map((o) => entriesOf(o)))).flat();
    const fromSources = await sourcesOf(orders);
    expect(
      entries
        .map((e) => ({ refType: e.refType, refId: e.refId, amount: e.amount }))
        .sort((a, b) => (a.refType + a.refId).localeCompare(b.refType + b.refId)),
    ).toEqual(fromSources.sort((a, b) => (a.refType + a.refId).localeCompare(b.refType + b.refId)));
    // Each source once.
    expect(new Set(entries.map((e) => `${e.refType}:${e.refId}`)).size).toBe(entries.length);
    // Dated by the source's day in India: the day these were made, or the two a midnight parted.
    const days = [istCalendarDate(begun), istCalendarDate(await databaseNow())];
    expect(entries.filter((e) => !days.includes(e.incurredOn))).toEqual([]);
  });

  describe('the revenue', () => {
    let connector: string;
    const company = () => `JC Tally ${f.tag}`;
    let alter = 0;

    async function voucher(
      type: 'sales' | 'credit_note' | 'receipt',
      amount: string,
      ledger: { ledgerName: string; amount: string }[],
      state = 'linked',
    ): Promise<string> {
      const id = newId();
      alter += 1;
      await asMigrator(
        (
          m,
        ) => m`insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id, type,
                   type_name, voucher_no, voucher_date, amount, is_cancelled, is_optional, payload_json, state,
                   state_changed_at, received_at, updated_at, deleted_at)
          values (${id}, ${E}, ${company()}, ${connector}, ${`${id}-${String(alter)}`}, ${alter}, ${type},
                  ${type}, ${`JC/${String(alter)}`}, '2026-11-20', ${amount}, false, false,
                  ${m.json({ ledgerEntries: ledger, inventoryEntries: [] })}, ${state}, now(), now(), now(),
                  ${state === 'tombstoned' ? new Date() : null})`,
      );
      return id;
    }

    async function link(voucherId: string, undo = false): Promise<void> {
      const id = newId();
      await asMigrator(
        (
          m,
        ) => m`insert into reconciliation_links (id, entity_id, tally_voucher_id, voucher_alter_id,
                   sales_order_id, ref_type, ref_id, method, applied, created_by)
          values (${id}, ${E}, ${voucherId}, 1, ${orderId}, 'sales_order', ${orderId}, 'manual', 0, ${exec.id})`,
      );
      if (undo) {
        await asMigrator(
          (
            m,
          ) => m`insert into reconciliation_links (id, entity_id, tally_voucher_id, voucher_alter_id,
                     sales_order_id, ref_type, ref_id, applied, reverses_id, undo_reason, created_by)
            values (${newId()}, ${E}, ${voucherId}, 2, ${orderId}, 'sales_order', ${orderId}, 0, ${id},
                    'unlinked', ${exec.id})`,
        );
      }
    }

    beforeAll(async () => {
      connector = newId();
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`insert into principals (id, kind, display_name)
            values (${connector}, 'system', ${`JC connector ${f.tag}`})`;
          await tx`insert into tally_connectors (id, name, key_sealed, key_hint, created_by)
            values (${connector}, ${`JC connector ${f.tag}`}, ${tx.json({ v: 1 })}, 'jc01', ${exec.id})`;
        }),
      );
      const party = 'Job cost test customer';
      // A sale of ₹20,000 with CGST and SGST, linked.
      await link(
        await voucher('sales', '23600.00', [
          { ledgerName: party, amount: '23600.00' },
          { ledgerName: 'Sales Solar Pumps 18%', amount: '-20000.00' },
          { ledgerName: 'Output CGST 9%', amount: '-1800.00' },
          { ledgerName: 'Output SGST 9%', amount: '-1800.00' },
        ]),
      );
      // A credit note of ₹2,000 against it, linked.
      await link(
        await voucher('credit_note', '2360.00', [
          { ledgerName: party, amount: '-2360.00' },
          { ledgerName: 'Sales Returns', amount: '2000.00' },
          { ledgerName: 'CGST', amount: '180.00' },
          { ledgerName: 'SGST', amount: '180.00' },
        ]),
      );
      // Out: a tombstoned sale, a sale whose link was undone, and a receipt.
      await link(
        await voucher('sales', '5900.00', [{ ledgerName: party, amount: '5900.00' }], 'tombstoned'),
      );
      await link(
        await voucher('sales', '1180.00', [{ ledgerName: party, amount: '1180.00' }]),
        true,
      );
      await link(await voucher('receipt', '9999.00', [{ ledgerName: party, amount: '9999.00' }]));
      // Visits: the engineer alone, the crew with the mate in it, and a cancelled one by a third
      // engineer, which counts nobody.
      const step = newId();
      const crew = newId();
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`insert into project_milestones (id, entity_id, project_id, position, key)
            values (${step}, ${E}, ${projectId}, 1, 'jc_install')`;
          await tx`insert into crews (id, entity_id, name, lead_id, created_by)
            values (${crew}, ${E}, ${`JC crew ${f.tag}`}, ${crewMate.id}, ${exec.id})`;
          await tx`insert into crew_members (id, entity_id, crew_id, person_id, created_by)
            values (${newId()}, ${E}, ${crew}, ${crewMate.id}, ${exec.id})`;
          await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at,
                     ends_at, proposed_by, created_by) values
            (${newId()}, ${E}, ${projectId}, ${step}, ${engineer.id}, '2098-06-01T04:00:00Z',
             '2098-06-01T06:00:00Z', ${exec.id}, ${exec.id})`;
          await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, crew_id, starts_at,
                     ends_at, proposed_by, created_by) values
            (${newId()}, ${E}, ${projectId}, ${step}, ${crew}, '2098-06-02T04:00:00Z',
             '2098-06-02T06:00:00Z', ${exec.id}, ${exec.id})`;
          await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at,
                     ends_at, state, cancel_reason, proposed_by, created_by) values
            (${newId()}, ${E}, ${projectId}, ${step}, ${standBy.id}, '2098-06-03T04:00:00Z',
             '2098-06-03T06:00:00Z', 'cancelled', 'Rain', ${exec.id}, ${exec.id})`;
        }),
      );
    });

    it('is the taxable value of the standing sales vouchers less the credit notes, on the job sheet', async () => {
      const sheet = await asPrincipal(accounts, (ctx) => getJobCost(ctx, { entityId: E, orderId }));
      expect(sheet.vouchers.map((v) => [v.kind, v.taxableValue])).toEqual([
        ['sales', '20000.00'],
        ['credit_note', '2000.00'],
      ]);
      expect(sheet.rollup).toEqual({
        costs: {
          material: '8300.50',
          labour: '0.00',
          expense: '0.00',
          warranty: '2000.00',
          other: '450.00',
        },
        totalCost: '10750.50',
        budget: '8300.50',
        variance: '0.00',
        revenue: '18000.00',
        margin: '7249.50',
        // 7,249.50 / 18,000 = 40.275 %.
        marginShareBp: 4028,
        noRevenue: false,
        credited: false,
        budgetIncomplete: false,
      } satisfies JobCostSheetDto['rollup']);
      expect(sheet.entries).toHaveLength(7);
      expect(sheet.entriesCut).toBe(false);
      expect(
        sheet.entries
          .filter((e) => e.source === 'stock_movement')
          .every((e) => e.dispatchNo !== null),
      ).toBe(true);
      expect(sheet.entries.find((e) => e.source === 'warranty_credit')?.warrantyClaimNo).toMatch(
        /WC/,
      );
      expect(sheet.entries.filter((e) => e.reversal)).toHaveLength(1);
      expect(sheet.projects.map((p) => p.id)).toEqual([projectId]);
      expect(sheet.engineers.map((e) => e.id).sort()).toEqual([engineer.id, crewMate.id].sort());
      expect(sheet.segment).toBe('commercial_epc');
      // The reader pool reads the same.
      const onReader = await withRequestContext(
        accounts,
        {},
        (ctx) => getJobCost(ctx, { entityId: E, orderId }),
        { reader: true, readOnly: true },
      );
      expect(onReader).toEqual(sheet);
    });

    it('lists the job with its figures, by engineer and segment, and adds it up under each engineer', async () => {
      const page = await asPrincipal(accounts, (ctx) =>
        listJobCosts(ctx, { entityId: E, engineerId: engineer.id }),
      );
      expect(page.items.map((i) => i.orderId)).toEqual([orderId]);
      expect(page.items[0]).toMatchObject({
        projectId,
        segment: 'commercial_epc',
        rollup: { totalCost: '10750.50', revenue: '18000.00', margin: '7249.50' },
      });
      const none = await asPrincipal(accounts, (ctx) =>
        listJobCosts(ctx, { entityId: E, engineerId: 'none', state: 'dispatched' }),
      );
      expect(none.items.map((i) => i.orderId)).not.toContain(orderId);
      const bySegment = await asPrincipal(accounts, (ctx) =>
        listJobCosts(ctx, { entityId: E, segment: 'commercial_epc' }),
      );
      expect(bySegment.items.map((i) => i.orderId)).toContain(orderId);

      const summary = await asPrincipal(accounts, (ctx) =>
        readJobCostSummary(ctx, { entityId: E, by: 'engineer' }),
      );
      const mine = summary.groups.filter((g) => g.key === engineer.id || g.key === crewMate.id);
      expect(mine).toHaveLength(2);
      for (const g of mine) {
        expect(g).toMatchObject({ jobs: 1, totalCost: '10750.50', margin: '7249.50' });
      }
      // The Executive across every company: the job once in its company's row.
      const all = await asPrincipal(exec, (ctx) => readJobCostSummary(ctx, { by: 'company' }));
      expect(all.entityIds).toEqual([1, 2, 3, 4]);
      expect(all.groups.find((g) => g.key === String(E))?.jobs).toBeGreaterThanOrEqual(1);
    });

    it('drops a voucher once it is tombstoned or its link undone', async () => {
      const [sale] = await asMigrator(
        (m) => m<{ id: string }[]>`
          select v.id from tally_vouchers v
            join reconciliation_links l on l.tally_voucher_id = v.id
           where l.sales_order_id = ${orderId} and v.type = 'credit_note'`,
      );
      if (!sale) throw new Error('no credit note');
      const [standing] = await asMigrator(
        (m) => m<{ id: string }[]>`select id from reconciliation_links
                                   where tally_voucher_id = ${sale.id} and reverses_id is null`,
      );
      await asMigrator(
        (
          m,
        ) => m`insert into reconciliation_links (id, entity_id, tally_voucher_id, voucher_alter_id,
                   sales_order_id, ref_type, ref_id, applied, reverses_id, undo_reason, created_by)
          values (${newId()}, ${E}, ${sale.id}, 3, ${orderId}, 'sales_order', ${orderId}, 0,
                  ${standing?.id ?? ''}, 'tombstoned', ${exec.id})`,
      );
      const sheet = await asPrincipal(accounts, (ctx) => getJobCost(ctx, { entityId: E, orderId }));
      expect(sheet.vouchers.map((v) => v.kind)).toEqual(['sales']);
      expect(sheet.rollup.revenue).toBe('20000.00');
    });
  });

  describe('every query', () => {
    const queries = (entityId: number): ((ctx: JobCostReadContext) => Promise<unknown>)[] => [
      (ctx: JobCostReadContext) => getJobCost(ctx, { entityId, orderId }),
      (ctx: JobCostReadContext) => listJobCosts(ctx, { entityId }),
      (ctx: JobCostReadContext) => readJobCostSummary(ctx, { entityId, by: 'segment' }),
    ];

    it('is refused without finance.cost.read and finance.read for the company, before reading', async () => {
      const refused: Principal[] = [
        principalFor('general_manager', [E]),
        principalFor('inventory_manager', [E]),
        principalFor('project_manager', [E]),
        principalFor('tele_caller_lc', [E]),
        principalFor('system:workers', [E]),
        ...AGENT_ROLE_KEYS.map((agent) => principalFor(agent, [E])),
      ];
      const voice = voiceSessionPrincipal(exec, newId(), [E]);
      if (!voice) throw new Error('no voice principal');
      refused.push(voice);
      for (const who of refused) {
        for (const query of queries(E)) {
          await expect(asPrincipal(who, query), who.roleKey).rejects.toMatchObject({
            code: 'forbidden',
          });
        }
      }
      // Accounts of another company, asking for this one or acting in their own.
      const elsewhere = principalFor('accounts', [1]);
      for (const query of queries(E)) {
        await expect(asPrincipal(elsewhere, query)).rejects.toMatchObject({ code: 'forbidden' });
      }
      await expect(
        asPrincipal(elsewhere, (ctx) => getJobCost(ctx, { entityId: 1, orderId })),
      ).rejects.toMatchObject({ code: 'not_found' });
      // Every company at once is for a reader at `all` scope only.
      await expect(
        asPrincipal(accounts, (ctx) => readJobCostSummary(ctx, { by: 'company' })),
      ).rejects.toMatchObject({ code: 'forbidden' });
    });

    it('refuses a period longer than a year', async () => {
      await expect(
        asPrincipal(accounts, (ctx) =>
          listJobCosts(ctx, { entityId: E, from: '2025-01-01', to: '2026-01-02' }),
        ),
      ).rejects.toMatchObject({ code: 'validation_failed' });
    });
  });
});
