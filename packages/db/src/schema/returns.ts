import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { actorsRequired, timestamps } from './columns';
import { dispatches, dispatchLines } from './dispatch';
import { entities } from './entities';
import { items } from './items';
import { goodsReceiptLines, goodsReceipts } from './procurement';
import { projects } from './projects';
import { bins, serials, stockMovements, warehouses } from './stock';

/** A quantity in the item's stock unit, as the ledger keeps it. */
const quantity = (name: string) => numeric(name, { precision: 12, scale: 3 });

/**
 * A return after dispatch or after receipt (R2, docs/03-roadmap-appendix/phase3.md §9.1): goods a
 * customer sends back from a delivered delivery or collection (`customer`, `dispatch_id`), or goods
 * sent back to the supplier from a posted receipt (`supplier`, `goods_receipt_id`). Numbered per
 * company from 1 with no gaps (`return_no`). Its state is the `stock_return` machine: a customer
 * return `draft` → `received` (into the hub's quarantine bin) → `closed` (every line decided); a
 * supplier return `draft` → `sent`; `cancelled` from `draft`. A supplier return above the e-way bill
 * threshold leaves with its vehicle and e-way bill (`vehicle_no`, `ewb_no`, `ewb_valid_until`).
 * Every row is written only by the return definers; no value or cost is kept here.
 */
export const stockReturns = pgTable(
  'stock_returns',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    returnNo: integer('return_no').notNull(),
    kind: text('kind').notNull(),
    dispatchId: uuid('dispatch_id'),
    goodsReceiptId: uuid('goods_receipt_id'),
    /** The hub the goods come back into (a customer return) or leave from (a supplier return). */
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    state: text('state').notNull().default('draft'),
    stateChangedAt: timestamp('state_changed_at', { withTimezone: true }).notNull().defaultNow(),
    reason: text('reason').notNull(),
    vehicleNo: text('vehicle_no'),
    ewbNo: text('ewb_no'),
    ewbValidUntil: timestamp('ewb_valid_until', { withTimezone: true }),
    receivedAt: timestamp('received_at', { withTimezone: true }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelReason: text('cancel_reason'),
    ...timestamps,
    ...actorsRequired,
  },
  (t) => [
    unique('stock_returns_entity_no_unique').on(t.entityId, t.returnNo),
    unique('stock_returns_id_entity_unique').on(t.id, t.entityId),
    foreignKey({
      name: 'stock_returns_dispatch_fk',
      columns: [t.dispatchId, t.entityId],
      foreignColumns: [dispatches.id, dispatches.entityId],
    }),
    foreignKey({
      name: 'stock_returns_receipt_fk',
      columns: [t.goodsReceiptId, t.entityId],
      foreignColumns: [goodsReceipts.id, goodsReceipts.entityId],
    }),
    check('stock_returns_no_check', sql`${t.returnNo} >= 1`),
    check('stock_returns_kind_check', sql`${t.kind} in ('customer', 'supplier')`),
    check(
      'stock_returns_state_check',
      sql`${t.state} in ('draft', 'received', 'closed', 'sent', 'cancelled')`,
    ),
    // A customer return comes from a dispatch and is received and closed; a supplier return comes
    // from a receipt and is sent.
    check(
      'stock_returns_source_check',
      sql`(${t.kind} = 'customer') = (${t.dispatchId} is not null)
          and (${t.kind} = 'supplier') = (${t.goodsReceiptId} is not null)
          and (${t.kind} = 'customer' or ${t.state} in ('draft', 'sent', 'cancelled'))
          and (${t.kind} = 'supplier' or ${t.state} in ('draft', 'received', 'closed', 'cancelled'))`,
    ),
    check('stock_returns_reason_check', sql`char_length(btrim(${t.reason})) between 3 and 300`),
    // The stamp of each state reached, and only those.
    check(
      'stock_returns_stamps_check',
      sql`(${t.state} in ('received', 'closed')) = (${t.receivedAt} is not null)
          and (${t.state} = 'closed') = (${t.closedAt} is not null)
          and (${t.state} = 'sent') = (${t.sentAt} is not null)
          and (${t.state} = 'cancelled') = (${t.cancelledAt} is not null)
          and (${t.state} = 'cancelled') = (${t.cancelReason} is not null)
          and (${t.cancelReason} is null or char_length(btrim(${t.cancelReason})) between 3 and 300)`,
    ),
    // Only a supplier return travels with a vehicle and an e-way bill.
    check(
      'stock_returns_eway_kind_check',
      sql`${t.kind} = 'supplier' or (${t.vehicleNo} is null and ${t.ewbNo} is null)`,
    ),
    check(
      'stock_returns_eway_check',
      sql`(${t.vehicleNo} is null or ${t.vehicleNo} ~ '^[A-Z0-9]{4,12}$')
          and (${t.ewbNo} is null or ${t.ewbNo} ~ '^[0-9]{12}$')
          and (${t.ewbNo} is null) = (${t.ewbValidUntil} is null)`,
    ),
    // The returns of a company by time, and by kind and state.
    index('stock_returns_entity_kind_state_idx').on(
      t.entityId,
      t.kind,
      t.state,
      t.createdAt.desc(),
      t.id,
    ),
    index('stock_returns_dispatch_idx').on(t.dispatchId),
    index('stock_returns_receipt_idx').on(t.goodsReceiptId),
    index('stock_returns_warehouse_idx').on(t.warehouseId),
  ],
);

/**
 * A line of a return: what of one dispatch line (a customer return) or one receipt line (a
 * supplier return) comes back or goes back, in the stock unit. `bin_id` is where it lies: the
 * hub's quarantine bin once a customer return is received; for a supplier return of an untracked
 * item, the bin it leaves from (a tracked item's serials name their own). A customer line is then
 * decided in parts: to a storage bin, to leftover stock, or written off, together never above
 * `qty`. `answer` says, once it is received, whether the customer is sent the goods again or is
 * credited for them, which ends that part of the order.
 */
export const stockReturnLines = pgTable(
  'stock_return_lines',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    returnId: uuid('return_id').notNull(),
    position: integer('position').notNull(),
    dispatchLineId: uuid('dispatch_line_id').references(() => dispatchLines.id),
    goodsReceiptLineId: uuid('goods_receipt_line_id'),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id),
    qty: quantity('qty').notNull(),
    binId: uuid('bin_id').references(() => bins.id),
    qtyToStorage: quantity('qty_to_storage').notNull().default('0'),
    qtyToSurplus: quantity('qty_to_surplus').notNull().default('0'),
    qtyScrapped: quantity('qty_scrapped').notNull().default('0'),
    answer: text('answer'),
    ...timestamps,
    ...actorsRequired,
  },
  (t) => [
    foreignKey({
      name: 'stock_return_lines_return_fk',
      columns: [t.returnId, t.entityId],
      foreignColumns: [stockReturns.id, stockReturns.entityId],
    }),
    foreignKey({
      name: 'stock_return_lines_receipt_line_fk',
      columns: [t.goodsReceiptLineId],
      foreignColumns: [goodsReceiptLines.id],
    }),
    unique('stock_return_lines_id_return_unique').on(t.id, t.returnId),
    unique('stock_return_lines_position_unique').on(t.returnId, t.position),
    unique('stock_return_lines_source_unique')
      .on(t.returnId, t.dispatchLineId, t.goodsReceiptLineId)
      .nullsNotDistinct(),
    check('stock_return_lines_position_check', sql`${t.position} >= 1`),
    check(
      'stock_return_lines_source_check',
      sql`(${t.dispatchLineId} is null) <> (${t.goodsReceiptLineId} is null)`,
    ),
    check(
      'stock_return_lines_qty_check',
      sql`${t.qty} > 0 and ${t.qtyToStorage} >= 0 and ${t.qtyToSurplus} >= 0 and ${t.qtyScrapped} >= 0
          and ${t.qtyToStorage} + ${t.qtyToSurplus} + ${t.qtyScrapped} <= ${t.qty}
          and (${t.dispatchLineId} is not null
               or ${t.qtyToStorage} + ${t.qtyToSurplus} + ${t.qtyScrapped} = 0)`,
    ),
    check(
      'stock_return_lines_answer_check',
      sql`${t.answer} is null or (${t.answer} in ('again', 'credited') and ${t.dispatchLineId} is not null)`,
    ),
    index('stock_return_lines_dispatch_line_idx').on(t.dispatchLineId),
    index('stock_return_lines_receipt_line_idx').on(t.goodsReceiptLineId),
    index('stock_return_lines_item_idx').on(t.itemId),
    index('stock_return_lines_bin_idx').on(t.binId),
  ],
);

/**
 * A serial of a return line, one row each, with the bin it lies in (once received, or the bin a
 * supplier return takes it from) and, for a customer return, what was decided of it.
 */
export const stockReturnSerials = pgTable(
  'stock_return_serials',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    returnId: uuid('return_id').notNull(),
    returnLineId: uuid('return_line_id').notNull(),
    serialId: uuid('serial_id')
      .notNull()
      .references(() => serials.id),
    binId: uuid('bin_id').references(() => bins.id),
    decision: text('decision'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    ...timestamps,
    ...actorsRequired,
  },
  (t) => [
    foreignKey({
      name: 'stock_return_serials_return_fk',
      columns: [t.returnId, t.entityId],
      foreignColumns: [stockReturns.id, stockReturns.entityId],
    }),
    foreignKey({
      name: 'stock_return_serials_line_fk',
      columns: [t.returnLineId, t.returnId],
      foreignColumns: [stockReturnLines.id, stockReturnLines.returnId],
    }),
    unique('stock_return_serials_serial_unique').on(t.returnId, t.serialId),
    check(
      'stock_return_serials_decision_check',
      sql`(${t.decision} is null or ${t.decision} in ('storage', 'surplus', 'scrapped'))
          and (${t.decision} is null) = (${t.decidedAt} is null)`,
    ),
    index('stock_return_serials_line_idx').on(t.returnLineId),
    index('stock_return_serials_serial_idx').on(t.serialId),
    index('stock_return_serials_bin_idx').on(t.binId),
  ],
);

/**
 * Leftover stock (the surplus pool, question 11 (a)): lots of an item at zero value in a `surplus`
 * bin, apart from free stock, suggested for reuse on a later reservation or pick of the item. A
 * lot is `available`, `held` for a draft dispatch's line (no stock moves), `reused` once that
 * dispatch departed with it, or `scrapped`. A lot used in part is split: the used part becomes a
 * new row naming its parent. The available and held lots of a company, bin and item always equal
 * the bin's balance. `project_id` is Phase 4's (F3); no R2 command writes it. No cost column: the
 * pool is at zero value, and a write-off's value is its movement's, in `stock_movement_costs`.
 */
export const surplusPool = pgTable(
  'surplus_pool',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id),
    serialId: uuid('serial_id').references(() => serials.id),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    binId: uuid('bin_id').notNull(),
    qty: quantity('qty').notNull(),
    /** Where it came from: a dispatch, an order, a return, a count or an adjustment. */
    sourceKind: text('source_kind').notNull(),
    sourceId: uuid('source_id'),
    state: text('state').notNull().default('available'),
    stateChangedAt: timestamp('state_changed_at', { withTimezone: true }).notNull().defaultNow(),
    dispatchLineId: uuid('dispatch_line_id').references(() => dispatchLines.id),
    projectId: uuid('project_id'),
    parentId: uuid('parent_id').references((): AnyPgColumn => surplusPool.id),
    /** The movement that brought it in, and the one that took it out (reused or scrapped). */
    movementId: uuid('movement_id').references(() => stockMovements.id),
    outMovementId: uuid('out_movement_id').references(() => stockMovements.id),
    note: text('note'),
    ...timestamps,
    ...actorsRequired,
  },
  (t) => [
    foreignKey({
      name: 'surplus_pool_bin_fk',
      columns: [t.binId, t.warehouseId],
      foreignColumns: [bins.id, bins.warehouseId],
    }),
    foreignKey({
      name: 'surplus_pool_project_fk',
      columns: [t.projectId, t.entityId],
      foreignColumns: [projects.id, projects.entityId],
    }),
    check('surplus_pool_qty_check', sql`${t.qty} > 0 and (${t.serialId} is null or ${t.qty} = 1)`),
    check(
      'surplus_pool_source_check',
      sql`${t.sourceKind} in ('dispatch', 'order', 'return', 'count', 'adjustment')
          and (${t.sourceKind} in ('count', 'adjustment') or ${t.sourceId} is not null)`,
    ),
    check(
      'surplus_pool_state_check',
      sql`${t.state} in ('available', 'held', 'reused', 'scrapped')
          and (${t.state} in ('held', 'reused')) = (${t.dispatchLineId} is not null)
          and (${t.state} in ('reused', 'scrapped')) = (${t.outMovementId} is not null)`,
    ),
    check(
      'surplus_pool_note_check',
      sql`${t.note} is null or char_length(${t.note}) between 1 and 300`,
    ),
    // Leftover stock by hub, item and state; the suggestions by company, item and state.
    index('surplus_pool_entity_state_idx').on(t.entityId, t.state, t.createdAt, t.id),
    index('surplus_pool_hub_item_idx').on(
      t.entityId,
      t.warehouseId,
      t.itemId,
      t.state,
      t.createdAt,
      t.id,
    ),
    index('surplus_pool_suggest_idx').on(t.entityId, t.itemId, t.state),
    index('surplus_pool_bin_item_idx')
      .on(t.binId, t.itemId, t.createdAt, t.id)
      .where(sql`${t.state} = 'available'`),
    index('surplus_pool_serial_idx').on(t.serialId),
    index('surplus_pool_dispatch_line_idx').on(t.dispatchLineId),
    index('surplus_pool_source_idx').on(t.sourceKind, t.sourceId),
    index('surplus_pool_parent_idx').on(t.parentId),
    index('surplus_pool_project_idx').on(t.projectId),
    index('surplus_pool_movement_idx').on(t.movementId),
    index('surplus_pool_out_movement_idx').on(t.outMovementId),
  ],
);
