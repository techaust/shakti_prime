import { newId, type Principal } from '@shakti/contracts';
import { asMigrator, asPrincipal, inLetters } from '@shakti/db/testing';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { cancelStockCount, startStockCount } from '../../src/commands/inventory/counts';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { stockMove } from '../../src/stock/move';

// H4's fixture (docs/runs/phase3/h4-inventory-home.md): one godown of one company with storage,
// quarantine, receiving and dispatch bins, a second godown, three items (a cable counted in
// metres, a serial-tracked pump, a pipe), stock at a cost, a reorder rule below its level, a
// reorder draft, a draft, an order overdue with a receipt today, three dispatches (to pick,
// ready, on the road with an e-way bill lapsing within the hour), two warranty claims, and a
// live count of the first storage bin. Written as the table owner where no command makes the row
// (orders, dispatches, claims), through the ledger's definer where stock moves. Every code
// carries the run's tag, since the suites never clean the shared tables; values are test data,
// never copy.

export interface InventoryHomeData {
  entityId: number;
  tag: string;
  hub: string;
  otherHub: string;
  binA: string;
  binB: string;
  quarantine: string;
  receiving: string;
  dispatchBin: string;
  otherBin: string;
  cable: string;
  pump: string;
  pipe: string;
  /** The pump's serials: the first sits in the counted bin, the second in the other. */
  serials: [string, string];
  vendor: string;
  account: string;
  orders: string[];
  dispatches: string[];
  claims: string[];
  rule: string;
  /** The live count of bin A, started by `manager`. */
  count: string;
  /** Movements written by the definer, for the teardown. */
  movements: string[];
}

export function serialNoOf(tag: string, n: 1 | 2): string {
  return `PMP-${tag}-${String(n)}Z`;
}

/** The fixture, made by the Executive (stock) and the Inventory Manager (the count). */
export async function seedInventoryHome(
  entityId: number,
  exec: Principal,
  manager: Principal,
): Promise<InventoryHomeData> {
  const tag = inLetters(newId().slice(-8)).toUpperCase();
  const d: InventoryHomeData = {
    entityId,
    tag,
    hub: newId(),
    otherHub: newId(),
    binA: newId(),
    binB: newId(),
    quarantine: newId(),
    receiving: newId(),
    dispatchBin: newId(),
    otherBin: newId(),
    cable: newId(),
    pump: newId(),
    pipe: newId(),
    serials: [newId(), newId()],
    vendor: newId(),
    account: newId(),
    orders: [newId(), newId(), newId()],
    dispatches: [newId(), newId(), newId()],
    claims: [newId(), newId()],
    rule: newId(),
    count: '',
    movements: [],
  };
  const by = exec.id;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by) values
        (${d.hub}, ${`IH${tag}`}, ${`Home hub ${tag}`}, 'godown', '08', '302001', ${by}),
        (${d.otherHub}, ${`IO${tag}`}, ${`Home other hub ${tag}`}, 'godown', '08', '302002', ${by})`;
      await tx`insert into bins (id, warehouse_id, code, kind, created_by) values
        (${d.binA}, ${d.hub}, 'A1', 'storage', ${by}),
        (${d.binB}, ${d.hub}, 'B1', 'storage', ${by}),
        (${d.quarantine}, ${d.hub}, 'Q1', 'quarantine', ${by}),
        (${d.receiving}, ${d.hub}, 'RECEIVING', 'receiving', ${by}),
        (${d.dispatchBin}, ${d.hub}, 'DISPATCH', 'dispatch', ${by}),
        (${d.otherBin}, ${d.otherHub}, 'A1', 'storage', ${by})`;
      await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked) values
        (${d.cable}, ${`HC-${tag}`}, ${`Home cable ${tag}`}, 'cable', '8544', 'metre', false),
        (${d.pump}, ${`HP-${tag}`}, ${`Home pump ${tag}`}, 'pump', '8413', 'nos', true),
        (${d.pipe}, ${`HQ-${tag}`}, ${`Home pipe ${tag}`}, 'pipe', '3917', 'metre', false)`;
      await tx`insert into vendors (id, name, created_by) values (${d.vendor}, ${`Home vendor ${tag}`}, ${by})`;
      await tx`insert into accounts (id, type, name, created_by)
        values (${d.account}, 'farm', ${`Home customer ${tag}`}, ${by})`;
      await tx`insert into account_entities (id, account_id, entity_id, created_by)
        values (${newId()}, ${d.account}, ${entityId}, ${by})`;
      await tx`insert into reorder_rules (id, entity_id, item_id, warehouse_id, reorder_level, reorder_qty, created_by)
        values (${d.rule}, ${entityId}, ${d.cable}, ${d.hub}, 1000, 500, ${by})`;
    }),
  );
  // Stock at a cost: the cable in both storage bins and quarantine, the pump's two serials, the
  // pipe at the other hub.
  d.movements = await asPrincipal(exec, ({ tx }) =>
    stockMove(tx, [
      {
        reason: 'adjust_gain',
        entityId,
        itemId: d.cable,
        toBinId: d.binA,
        qty: '10',
        unitCost: '40.0000',
      },
      {
        reason: 'adjust_gain',
        entityId,
        itemId: d.cable,
        toBinId: d.binB,
        qty: '5',
        unitCost: '40.0000',
      },
      {
        reason: 'adjust_gain',
        entityId,
        itemId: d.cable,
        toBinId: d.quarantine,
        qty: '2',
        unitCost: '40.0000',
      },
      {
        reason: 'adjust_gain',
        entityId,
        itemId: d.pump,
        toBinId: d.binA,
        qty: '1',
        serialNo: serialNoOf(tag, 1),
        unitCost: '18000.0000',
      },
      {
        reason: 'adjust_gain',
        entityId,
        itemId: d.pump,
        toBinId: d.binB,
        qty: '1',
        serialNo: serialNoOf(tag, 2),
        unitCost: '18000.0000',
      },
      {
        reason: 'adjust_gain',
        entityId,
        itemId: d.pipe,
        toBinId: d.otherBin,
        qty: '30',
        unitCost: '12.0000',
      },
    ]),
  );
  const [serialA, serialB] = await asMigrator(
    (m) => m<{ id: string }[]>`
      select id from serials where item_id = ${d.pump} and serial_no like 'PMP-%' order by serial_no`,
  );
  d.serials = [serialA?.id ?? '', serialB?.id ?? ''];
  const [reorderDraft, draft, overdue] = d.orders;
  const [toPick, ready, onTheRoad] = d.dispatches;
  const [openClaim, supplierClaim] = d.claims;
  const lines = [newId(), newId(), newId()];
  const receipt = newId();
  const receiptLine = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id, state, source,
                                            drafted_by, approved_by, approved_at, sent_at, sent_via, expected_at,
                                            place_of_supply_state_code, created_by) values
        (${reorderDraft ?? ''}, ${entityId}, ${`H${tag}/PO/1`}, ${d.vendor}, ${d.hub}, 'draft', 'reorder',
         ${by}, null, null, null, null, null, '08', ${by}),
        (${draft ?? ''}, ${entityId}, ${`H${tag}/PO/2`}, ${d.vendor}, ${d.hub}, 'draft', 'manual',
         ${by}, null, null, null, null, null, '08', ${manager.id}),
        (${overdue ?? ''}, ${entityId}, ${`H${tag}/PO/3`}, ${d.vendor}, ${d.hub}, 'partially_received', 'manual',
         ${by}, ${by}, now(), now(), 'by_hand', '2020-01-15', '08', ${by})`;
      await tx`insert into po_lines (id, po_id, entity_id, line_no, item_id, qty, purchase_unit, unit_factor, hsn, qty_received, created_by) values
        (${lines[0] ?? ''}, ${reorderDraft ?? ''}, ${entityId}, 1, ${d.cable}, 500, 'metre', 1, '8544', 0, ${by}),
        (${lines[1] ?? ''}, ${draft ?? ''}, ${entityId}, 1, ${d.cable}, 100, 'metre', 1, '8544', 0, ${by}),
        (${lines[2] ?? ''}, ${overdue ?? ''}, ${entityId}, 1, ${d.cable}, 50, 'metre', 1, '8544', 20, ${by})`;
      await tx`insert into po_line_rates (po_line_id, entity_id, unit_rate, amount, created_by) values
        (${lines[2] ?? ''}, ${entityId}, 41.5, 2075.00, ${by})`;
      await tx`insert into goods_receipts (id, entity_id, grn_no, po_id, warehouse_id, received_at, received_by, created_by)
        values (${receipt}, ${entityId}, ${`H${tag}/GRN/1`}, ${overdue ?? ''}, ${d.hub}, now(), ${by}, ${by})`;
      await tx`insert into goods_receipt_lines (id, receipt_id, entity_id, po_line_id, item_id, bin_id, qty, stock_qty, is_serial_tracked, created_by)
        values (${receiptLine}, ${receipt}, ${entityId}, ${lines[2] ?? ''}, ${d.cable}, ${d.receiving}, 20, 20, false, ${by})`;
      await tx`insert into goods_receipt_line_rates (receipt_line_id, entity_id, unit_rate)
        values (${receiptLine}, ${entityId}, 41.5)`;
      for (const [id, state] of [
        [toPick, 'draft'],
        [ready, 'ready'],
        [onTheRoad, 'in_transit'],
      ] as const) {
        await tx`insert into dispatches (id, entity_id, dispatch_no, kind, from_warehouse_id, to_warehouse_id, state,
                                         departed_at, created_by)
          values (${id ?? ''}, ${entityId},
                  (select coalesce(max(x.dispatch_no), 0) + 1 from dispatches x where x.entity_id = ${entityId}),
                  'transfer', ${d.hub}, ${d.otherHub}, ${state},
                  ${state === 'in_transit' ? new Date() : null}, ${by})`;
      }
      await tx`insert into eway_bills (id, entity_id, dispatch_id, ewb_no, valid_from, valid_until, vehicle_no,
                                       linked_ref_type, linked_ref, recorded_by)
        values (${newId()}, ${entityId}, ${onTheRoad ?? ''}, '281234567890', now(), now() + interval '1 hour',
                'RJ14AB1234', 'challan', ${`DC-${tag}`}, ${by})`;
      await tx`insert into warranty_claims (id, entity_id, claim_no, account_id, reported_fault, state, created_by) values
        (${openClaim ?? ''}, ${entityId}, ${`HW${tag}/1`}, ${d.account}, 'No water flow', 'raised', ${by})`;
      // The claim with the supplier names the customer's serial and the replacement given.
      const [claimed, replacement] = [newId(), newId()];
      await tx`insert into serials (id, entity_id, item_id, serial_no, state, account_id, warranty_until, created_by) values
        (${claimed}, ${entityId}, ${d.pump}, ${`CLM-${tag}-1`}, 'with_customer', ${d.account}, '2099-12-31', ${by}),
        (${replacement}, ${entityId}, ${d.pump}, ${`CLM-${tag}-2`}, 'with_customer', ${d.account}, '2099-12-31', ${by})`;
      await tx`insert into warranty_claims (id, entity_id, claim_no, account_id, item_id, serial_id, reported_fault, state,
                                            replacement_serial_id, vendor_id, supplier_rma_ref, created_by) values
        (${supplierClaim ?? ''}, ${entityId}, ${`HW${tag}/2`}, ${d.account}, ${d.pump}, ${claimed}, 'Motor hums',
         'rma_raised', ${replacement}, ${d.vendor}, ${`RMA-${tag}`}, ${by})`;
    }),
  );
  const count = (await asPrincipal(manager, (context) =>
    runCommand(
      startStockCount,
      { context, audit, outbox },
      {
        entityId,
        hubId: d.hub,
        scope: 'bins',
        binIds: [d.binA],
      },
    ),
  )) as { id: string };
  d.count = count.id;
  return d;
}

/** Ends the live count and archives the hubs, so no later count or hub is held up by them. */
export async function endInventoryHome(d: InventoryHomeData, manager: Principal): Promise<void> {
  await asPrincipal(manager, (context) =>
    runCommand(
      cancelStockCount,
      { context, audit, outbox },
      {
        countId: d.count,
        cancelReason: 'Test over',
      },
    ),
  ).catch(() => undefined);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from eway_bills where dispatch_id = any(${d.dispatches}::uuid[])`;
      await tx`delete from dispatches where id = any(${d.dispatches}::uuid[])`;
      await tx`delete from warranty_claims where id = any(${d.claims}::uuid[])`;
      await tx`update warehouses set archived_at = now() where id = any(${[d.hub, d.otherHub]}::uuid[])`;
    }),
  );
}
