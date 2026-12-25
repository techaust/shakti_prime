// Orders delivered and purchase orders received, for the returns and leftover stock tests (R2),
// beside H1's stock fixture and H2's reservation fixture. Every code carries the run's tag, since
// the suites never clean the shared tables. Values are test data, never copy or client figures.
import { newId, type Principal } from '@shakti/contracts';
import { asMigrator, asPrincipal } from '@shakti/db/testing';
import { databaseAuditSink as audit } from '../../src/audit/sink';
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
  approvePurchaseOrder,
  createPurchaseOrder,
  sendPurchaseOrder,
} from '../../src/commands/procurement/orders';
import { postGoodsReceipt } from '../../src/commands/procurement/receipts';
import { confirmSalesOrder } from '../../src/commands/sales/confirm-order';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { stockMove } from '../../src/stock/move';
import { orderSeen, receivedSeen } from '../fixtures/seen';
import type { ReservationFixture } from './reservation-fixture';
import type { StockFixture } from './stock-fixture';
import { asShown } from '../sales-shown';

export async function run<T = Record<string, unknown>>(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
): Promise<T> {
  const pressed = await asShown(principal, {}, command, input);
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, pressed),
  ) as Promise<T>;
}

export interface ReturnsWorld {
  E: number;
  s: StockFixture;
  f: ReservationFixture;
  /** The fixture hub's quarantine and surplus bins. */
  quarantine: string;
  surplus: string;
  manager: Principal;
  lc: Principal;
  exec: Principal;
  /** A second Inventory Manager who approves the first one's purchase orders. */
  checker: Principal;
  vendor: string;
}

let seq = 0;

/** A new item of this run, untracked or tracked by serial, with a GST rate for its purchases. */
export async function freshItem(w: ReturnsWorld, tracked = false): Promise<string> {
  const id = newId();
  seq += 1;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked, is_active,
                                  is_stocked, warranty_months)
        values (${id}, ${`RT-${w.f.tag}-${String(seq)}`}, ${`Return item ${w.f.tag} ${String(seq)}`},
                'pump', '8413', 'nos', ${tracked}, true, true, ${tracked ? 12 : null})`;
      await tx`insert into tax_rates (id, item_id, rate_pct, effective_from)
        values (${newId()}, ${id}, 12, '2020-01-01')`;
    }),
  );
  return id;
}

/** Stock in by an adjustment gain at the unit cost given (serials one each). */
export async function gain(
  w: ReturnsWorld,
  binId: string,
  itemId: string,
  qty: string,
  unitCost: string,
  serialNos: readonly string[] = [],
): Promise<string[]> {
  return asPrincipal(w.exec, ({ tx }) =>
    stockMove(
      tx,
      serialNos.length === 0
        ? [{ reason: 'adjust_gain', entityId: w.E, itemId, toBinId: binId, qty, unitCost }]
        : serialNos.map((serialNo) => ({
            reason: 'adjust_gain' as const,
            entityId: w.E,
            itemId,
            toBinId: binId,
            qty: '1',
            serialNo,
            unitCost,
          })),
    ),
  );
}

let orderSeq = 0;

/** A confirmed order of the fixture's customer, its payments in, its lines reserved. */
export async function confirmedOrder(
  w: ReturnsWorld,
  lines: readonly { itemId: string; qty: string; total: string }[],
): Promise<{ orderId: string; lineIds: string[] }> {
  const orderId = newId();
  const lineIds = lines.map(() => newId());
  const no = (orderSeq += 1);
  const grand = lines.reduce((sum, l) => sum + Number(l.total), 0).toFixed(2);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id, tier_id,
                 place_of_supply_state, supply_kind, subtotal, cgst, sgst, igst, tax_total, round_off,
                 grand_total, created_by)
        values (${orderId}, ${w.E}, ${`R${w.f.tag}/${String(no)}`}, '2098-99', ${w.f.account}, 'farm',
                ${w.f.site}, ${w.f.tierId}, '08', 'intra', ${grand}, 0, 0, 0, 0, 0, ${grand}, ${w.lc.id})`;
      for (const [i, line] of lines.entries()) {
        await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku,
                   description, unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value, cgst,
                   sgst, igst, line_total)
          values (${lineIds[i] ?? ''}, ${w.E}, ${orderId}, ${i + 1}, ${line.itemId}, ${`RL-${w.f.tag}`},
                  'return test line', 'nos', ${line.qty}, 0, '8413', ${w.f.taxRate}, 12.00,
                  ${line.total}, 0, 0, 0, ${line.total})`;
      }
    }),
  );
  await run(w.lc, confirmSalesOrder, { entityId: w.E, orderId });
  await asMigrator(
    (m) => m`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                                             paid_amount, due_rule, state, created_by)
      values (${newId()}, ${w.E}, ${orderId}, 1, 'advance', 'Advance', ${grand}, ${grand},
              'on_confirmation', 'paid', ${w.lc.id})`,
  );
  return { orderId, lineIds };
}

/** A ready arrival photo the person uploaded. */
export async function photo(by: Principal, entityId: number): Promise<string> {
  const id = newId();
  await asMigrator(
    (
      m,
    ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                status, created_by)
      values (${id}, ${entityId}, 'arrival_photo', 'test', ${`test/${id}`}, 'arrival.jpg', 'image/jpeg',
              1, ${'c'.repeat(64)}, 'ready', ${by.id})`,
  );
  return id;
}

export interface DispatchLineRow {
  id: string;
  itemId: string;
  qty: string;
  qtyPicked: string;
}

export async function dispatchLinesOf(dispatchId: string): Promise<DispatchLineRow[]> {
  return asMigrator(
    (m) => m<DispatchLineRow[]>`
      select id, item_id as "itemId", qty::text as qty, qty_picked::text as "qtyPicked"
        from dispatch_lines where dispatch_id = ${dispatchId} order by position`,
  );
}

/** What is not picked of a dispatch, as the question before Mark ready names it. */
export async function notPicked(dispatchId: string): Promise<{ lineId: string; qty: string }[]> {
  return asMigrator(
    (m) => m<{ lineId: string; qty: string }[]>`
      select id as "lineId", (qty - qty_picked)::text as qty
        from dispatch_lines where dispatch_id = ${dispatchId} and qty_picked < qty`,
  );
}

/** A draft dispatch of the order from the fixture hub. */
export async function draftDispatch(w: ReturnsWorld, orderId: string): Promise<string> {
  const made = await run<{ dispatchId: string }>(w.manager, createDispatch, {
    entityId: w.E,
    kind: 'delivery',
    salesOrderId: orderId,
    hubId: w.s.hub,
  });
  return made.dispatchId;
}

/** Picks each line of a draft dispatch whole (the serials given for a tracked item), readies it,
 * sends it and delivers it. */
export async function completeDispatch(
  w: ReturnsWorld,
  dispatchId: string,
  serials: Readonly<Record<string, readonly string[]>> = {},
): Promise<void> {
  /** How many of an item's numbers its lines before took. */
  const taken = new Map<string, number>();
  for (const line of await dispatchLinesOf(dispatchId)) {
    const open = Number(line.qty) - Number(line.qtyPicked);
    if (open <= 0) continue;
    const from = taken.get(line.itemId) ?? 0;
    taken.set(line.itemId, from + open);
    const serialNos = serials[line.itemId]?.slice(from, from + open);
    await run(w.manager, pickDispatch, {
      entityId: w.E,
      dispatchId,
      lineId: line.id,
      ...(serialNos === undefined ? { qty: open.toFixed(3) } : { serialNos }),
    });
  }
  await run(w.manager, readyDispatch, { entityId: w.E, dispatchId });
  await run(w.manager, departDispatch, { entityId: w.E, dispatchId });
  await run(w.manager, deliverDispatch, {
    entityId: w.E,
    dispatchId,
    arrivalPhotoFileId: await photo(w.manager, w.E),
  });
}

/** An order of the lines given, its stock gained at the cost given, wholly delivered. */
export async function deliveredOrder(
  w: ReturnsWorld,
  lines: readonly {
    itemId: string;
    qty: string;
    unitCost: string;
    serialNos?: readonly string[];
  }[],
): Promise<{ orderId: string; lineIds: string[]; dispatchId: string }> {
  for (const l of lines) await gain(w, w.s.binA, l.itemId, l.qty, l.unitCost, l.serialNos ?? []);
  const { orderId, lineIds } = await confirmedOrder(
    w,
    lines.map((l) => ({ itemId: l.itemId, qty: l.qty, total: '1000.00' })),
  );
  const dispatchId = await draftDispatch(w, orderId);
  await completeDispatch(
    w,
    dispatchId,
    Object.fromEntries(
      lines
        .filter((l) => l.serialNos)
        .map(({ itemId }) => [
          itemId,
          lines.flatMap((l) => (l.itemId === itemId ? (l.serialNos ?? []) : [])),
        ]),
    ),
  );
  return { orderId, lineIds, dispatchId };
}

/**
 * A purchase order of the lines given to the fixture vendor, approved, sent and received whole,
 * each line into the bin given (the hub's first storage bin by default).
 */
export async function receivedOrder(
  w: ReturnsWorld,
  lines: readonly {
    itemId: string;
    qty: string;
    rate: string;
    serialNos?: readonly string[];
    binId?: string;
  }[],
): Promise<{ poId: string; receiptId: string; receiptLines: Record<string, string> }> {
  const po = await run<{ id: string }>(w.manager, createPurchaseOrder, {
    entityId: w.E,
    vendorId: w.vendor,
    deliverToWarehouseId: w.s.hub,
    lines: lines.map((l) => ({ itemId: l.itemId, qty: l.qty, rate: l.rate })),
  });
  await run(w.checker, approvePurchaseOrder, await orderSeen(w.checker, po.id));
  await run(w.manager, sendPurchaseOrder, { purchaseOrderId: po.id, via: 'by_hand' });
  const poLines = await asMigrator(
    (m) =>
      m<{ id: string; item_id: string }[]>`select id, item_id from po_lines where po_id = ${po.id}`,
  );
  const lineOf = Object.fromEntries(poLines.map((r) => [r.item_id, r.id]));
  const receipt = await run<{ id: string }>(w.manager, postGoodsReceipt, {
    purchaseOrderId: po.id,
    seen: await receivedSeen(po.id),
    lines: lines.map((l) => ({
      poLineId: lineOf[l.itemId],
      qty: l.qty,
      binId: l.binId ?? w.s.binA,
      ...(l.serialNos === undefined ? {} : { serialNos: l.serialNos }),
    })),
  });
  const rlines = await asMigrator(
    (m) => m<{ id: string; item_id: string }[]>`
      select id, item_id from goods_receipt_lines where receipt_id = ${receipt.id}`,
  );
  return {
    poId: po.id,
    receiptId: receipt.id,
    receiptLines: Object.fromEntries(rlines.map((r) => [r.item_id, r.id])),
  };
}

/** Every balance of the item in the company equals the sum of its movements (INV-02). */
export async function ledgerMismatches(entityId: number, itemId: string): Promise<unknown[]> {
  return asMigrator(
    (m) => m<{ bin_id: string }[]>`
      with moved as (
        select bin_id, sum(q) as q from (
          select to_bin_id as bin_id, qty as q from stock_movements
           where entity_id = ${entityId} and item_id = ${itemId} and to_bin_id is not null
          union all
          select from_bin_id, -qty from stock_movements
           where entity_id = ${entityId} and item_id = ${itemId} and from_bin_id is not null) x
         group by bin_id)
      select b.bin_id, b.qty_on_hand, coalesce(m.q, 0) as moved
        from stock_balances b
        full join moved m on m.bin_id = b.bin_id
       where (b.entity_id = ${entityId} and b.item_id = ${itemId} or b.bin_id is null)
         and coalesce(b.qty_on_hand, 0) <> coalesce(m.q, 0)`,
  );
}

/**
 * Leftover stock equals the surplus bins' balances: per company, bin and item, the available and
 * held lots against the balance, every surplus bin of every company.
 */
export async function poolMismatches(): Promise<unknown[]> {
  return asMigrator(
    (m) => m<{ bin_id: string }[]>`
      with pool as (
        select entity_id, bin_id, item_id, sum(qty) as q from surplus_pool
         where state in ('available', 'held') group by entity_id, bin_id, item_id),
      bal as (
        select sb.entity_id, sb.bin_id, sb.item_id, sb.qty_on_hand as q
          from stock_balances sb join bins b on b.id = sb.bin_id
         where b.kind = 'surplus' and sb.qty_on_hand > 0)
      select coalesce(p.bin_id, b.bin_id) as bin_id, p.q as pool, b.q as balance
        from pool p
        full join bal b on b.entity_id = p.entity_id and b.bin_id = p.bin_id and b.item_id = p.item_id
       where coalesce(p.q, 0) <> coalesce(b.q, 0)`,
  );
}

/** A company's moving average and last positive average of an item. */
export async function averageOf(
  entityId: number,
  itemId: string,
): Promise<{ avg: string | null; last: string | null }> {
  const [row] = await asMigrator(
    (m) => m<{ avg: string | null; last: string | null }[]>`
      select moving_avg_cost::text as avg, last_positive_avg_cost::text as last
        from item_costs where entity_id = ${entityId} and item_id = ${itemId}`,
  );
  return row ?? { avg: null, last: null };
}

/** The unit cost of each movement of a return or a dispatch, by reason, as the owner reads it. */
export async function costsOf(
  refType: string,
  refId: string,
): Promise<{ reason: string; serialId: string | null; qty: string; cost: string }[]> {
  return asMigrator(
    (m) => m<{ reason: string; serialId: string | null; qty: string; cost: string }[]>`
      select m.reason, m.serial_id as "serialId", m.qty::text as qty, c.unit_cost::text as cost
        from stock_movements m join stock_movement_costs c on c.movement_id = m.id
       where m.ref_type = ${refType} and m.ref_id = ${refId}
       order by m.id`,
  );
}

/** A serial's state, bin and customer, by its number. */
export async function serialOf(
  itemId: string,
  serialNo: string,
): Promise<{ id: string; state: string; binId: string | null; accountId: string | null }> {
  const [row] = await asMigrator(
    (m) => m<{ id: string; state: string; binId: string | null; accountId: string | null }[]>`
      select id, state, bin_id as "binId", account_id as "accountId" from serials
       where item_id = ${itemId} and lower(serial_no) = lower(${serialNo})`,
  );
  if (!row) throw new Error(`no serial ${serialNo}`);
  return row;
}

/** The lots of leftover stock of an item, oldest first. */
export async function lotsOf(
  itemId: string,
): Promise<
  { id: string; qty: string; state: string; sourceKind: string; parentId: string | null }[]
> {
  return asMigrator(
    (m) => m<
      { id: string; qty: string; state: string; sourceKind: string; parentId: string | null }[]
    >`
      select id, qty::text as qty, state, source_kind as "sourceKind", parent_id as "parentId"
        from surplus_pool where item_id = ${itemId} order by created_at, id`,
  );
}
