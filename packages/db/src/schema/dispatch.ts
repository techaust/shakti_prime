import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { actorsRequired, timestamps } from './columns';
import { entities } from './entities';
import { files } from './files';
import { items } from './items';
import { principals } from './principals';
import { reservations } from './reservations';
import { salesOrderLines, salesOrders } from './sales-orders';
import { bins, serials, stockMovements, warehouses } from './stock';

/** A quantity in the item's stock unit, as the ledger keeps it. */
const quantity = (name: string) => numeric(name, { precision: 12, scale: 3 });
const money = (name: string) => numeric(name, { precision: 14, scale: 2 });

/**
 * One consignment from one hub (D2, docs/03-roadmap-appendix/phase3.md §8.1): a delivery of a
 * sales order to its customer, a customer collecting at the hub, or a transfer between two hubs
 * (no order). Its state is the `dispatch` machine. `consignment_value` is a sale's value: the
 * lines' value with GST by the order's own prices (`consignmentValue()` of the domain), set by `app.dispatch_ready()` and read by the
 * e-way bill gate of `app.dispatch_depart()`. A transfer's value is a cost (the moving average of
 * what was picked), so it is never here: it lives in `dispatch_costs`, which only a holder of
 * `finance.cost.read` reads. Every row and child row is written only by the dispatch definers (no
 * request role may insert or update).
 */
export const dispatches = pgTable(
  'dispatches',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    /** A company's dispatches in the order they were made, from 1, with no gaps. */
    dispatchNo: integer('dispatch_no').notNull(),
    kind: text('kind').notNull(),
    salesOrderId: uuid('sales_order_id'),
    fromWarehouseId: uuid('from_warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    toWarehouseId: uuid('to_warehouse_id').references(() => warehouses.id),
    state: text('state').notNull().default('draft'),
    stateChangedAt: timestamp('state_changed_at', { withTimezone: true }).notNull().defaultNow(),
    vehicleNo: text('vehicle_no'),
    driverName: text('driver_name'),
    driverPhone: text('driver_phone'),
    consignmentValue: money('consignment_value'),
    departedAt: timestamp('departed_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    arrivalPhotoFileId: uuid('arrival_photo_file_id'),
    cancelReason: text('cancel_reason'),
    /**
     * The e-way bill watch's last alert on this dispatch: the bill it was for and its stage
     * (`lapsing` within the warning hours, `lapsed`), so each stage is told once per bill.
     */
    ewayAlertBillId: uuid('eway_alert_bill_id'),
    ewayAlertStage: text('eway_alert_stage'),
    ...timestamps,
    ...actorsRequired,
  },
  (t) => [
    unique('dispatches_entity_no_unique').on(t.entityId, t.dispatchNo),
    unique('dispatches_id_entity_unique').on(t.id, t.entityId),
    foreignKey({
      name: 'dispatches_order_fk',
      columns: [t.salesOrderId, t.entityId],
      foreignColumns: [salesOrders.id, salesOrders.entityId],
    }),
    foreignKey({
      name: 'dispatches_arrival_photo_fk',
      columns: [t.arrivalPhotoFileId, t.entityId],
      foreignColumns: [files.id, files.entityId],
    }),
    check('dispatches_no_check', sql`${t.dispatchNo} >= 1`),
    check('dispatches_kind_check', sql`${t.kind} in ('delivery', 'collect', 'transfer')`),
    check(
      'dispatches_state_check',
      sql`${t.state} in ('draft', 'ready', 'in_transit', 'delivered', 'cancelled')`,
    ),
    // A transfer carries no order and names the hub it goes to; a delivery or a collection the
    // reverse.
    check(
      'dispatches_transfer_check',
      sql`(${t.kind} = 'transfer') = (${t.salesOrderId} is null)
          and (${t.kind} = 'transfer') = (${t.toWarehouseId} is not null)
          and ${t.toWarehouseId} is distinct from ${t.fromWarehouseId}`,
    ),
    // What each state carries: a sale's value from `ready` on (a dispatch cancelled when ready
    // keeps its), never a transfer's (a cost, in dispatch_costs), a departure once it left, the
    // arrival and its photo once delivered, a reason once cancelled.
    check(
      'dispatches_value_check',
      sql`(${t.kind} = 'transfer' and ${t.consignmentValue} is null)
          or (${t.kind} <> 'transfer'
              and (${t.state} = 'cancelled'
                   or (${t.state} in ('ready', 'in_transit', 'delivered')) = (${t.consignmentValue} is not null))
              and (${t.consignmentValue} is null or ${t.consignmentValue} >= 0))`,
    ),
    check(
      'dispatches_departed_check',
      sql`(${t.state} in ('in_transit', 'delivered')) = (${t.departedAt} is not null)`,
    ),
    check(
      'dispatches_delivered_check',
      sql`(${t.state} = 'delivered') = (${t.deliveredAt} is not null)
          and (${t.state} = 'delivered') = (${t.arrivalPhotoFileId} is not null)`,
    ),
    check(
      'dispatches_cancel_check',
      sql`(${t.state} = 'cancelled') = (${t.cancelReason} is not null)
          and (${t.cancelReason} is null or char_length(btrim(${t.cancelReason})) between 3 and 300)`,
    ),
    check(
      'dispatches_vehicle_check',
      sql`(${t.vehicleNo} is null or ${t.vehicleNo} ~ '^[A-Z0-9]{4,12}$')
          and (${t.driverName} is null or char_length(btrim(${t.driverName})) between 1 and 120)
          and (${t.driverPhone} is null or ${t.driverPhone} ~ '^\\+91[6-9][0-9]{9}$')`,
    ),
    check(
      'dispatches_eway_alert_check',
      sql`(${t.ewayAlertStage} is null or ${t.ewayAlertStage} in ('lapsing', 'lapsed'))
          and (${t.ewayAlertStage} is null) = (${t.ewayAlertBillId} is null)`,
    ),
    // The dispatch list of a company by state, newest first.
    index('dispatches_entity_state_idx').on(t.entityId, t.state, t.createdAt.desc(), t.id),
    index('dispatches_order_idx').on(t.salesOrderId),
    index('dispatches_from_hub_idx').on(t.fromWarehouseId),
    index('dispatches_to_hub_idx').on(t.toWarehouseId),
    index('dispatches_arrival_photo_idx').on(t.arrivalPhotoFileId),
    // Delivered on any day, read backwards for the newest first (the Dispatch list, Home's days).
    index('dispatches_delivered_idx')
      .on(t.entityId, t.deliveredAt, t.id)
      .where(sql`${t.state} = 'delivered'`),
    // The e-way bill watch: what is in transit, oldest departure first.
    index('dispatches_in_transit_idx')
      .on(t.entityId, t.departedAt)
      .where(sql`${t.state} = 'in_transit'`),
  ],
);

/**
 * A transfer's consignment value (D2): what was picked at the company's moving average, a cost.
 * Restricted: read only with `finance.cost.read` for the company, on both pools; written once, by
 * `app.dispatch_ready()` alone, and read by the e-way bill gate (`app.dispatch_gate()`) and the
 * sheet of a holder of the grant. No DTO, event, audit value, notice or agent input carries it.
 */
export const dispatchCosts = pgTable(
  'dispatch_costs',
  {
    dispatchId: uuid('dispatch_id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    consignmentValue: money('consignment_value').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'dispatch_costs_dispatch_fk',
      columns: [t.dispatchId, t.entityId],
      foreignColumns: [dispatches.id, dispatches.entityId],
    }),
    check('dispatch_costs_value_check', sql`${t.consignmentValue} > 0`),
  ],
);

/**
 * What a dispatch carries of one item (a kit line, each component): the order line's reserved
 * quantity at the hub when the dispatch was made (`qty`), and what was picked (`qty_picked`); the
 * rest of a partly reserved line stays on the order. What it is worth is set on `ready` for a
 * delivery, by `consignmentShares()` of the domain, in one of two ways: `value`, its own share of
 * the order line's total with GST, by the parts' prices when the order was made; or `kit_value`,
 * where a part of its kit had no price: the worth of the whole kits it can belong to, the same on
 * each line of that kit and counted once in `consignment_value`. A transfer's lines carry neither.
 */
export const dispatchLines = pgTable(
  'dispatch_lines',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    dispatchId: uuid('dispatch_id').notNull(),
    position: integer('position').notNull(),
    salesOrderLineId: uuid('sales_order_line_id').references(() => salesOrderLines.id),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id),
    qty: quantity('qty').notNull(),
    qtyPicked: quantity('qty_picked').notNull().default('0'),
    value: money('value'),
    kitValue: money('kit_value'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => principals.id),
    ...timestamps,
  },
  (t) => [
    foreignKey({
      name: 'dispatch_lines_dispatch_fk',
      columns: [t.dispatchId, t.entityId],
      foreignColumns: [dispatches.id, dispatches.entityId],
    }).onDelete('cascade'),
    unique('dispatch_lines_id_dispatch_unique').on(t.id, t.dispatchId),
    unique('dispatch_lines_position_unique').on(t.dispatchId, t.position),
    unique('dispatch_lines_item_unique')
      .on(t.dispatchId, t.salesOrderLineId, t.itemId)
      .nullsNotDistinct(),
    check('dispatch_lines_position_check', sql`${t.position} >= 1`),
    check(
      'dispatch_lines_qty_check',
      sql`${t.qty} > 0 and ${t.qtyPicked} >= 0 and ${t.qtyPicked} <= ${t.qty}`,
    ),
    check('dispatch_lines_value_check', sql`${t.value} is null or ${t.value} >= 0`),
    check(
      'dispatch_lines_kit_value_check',
      sql`${t.kitValue} is null or (${t.kitValue} >= 0 and ${t.value} is null)`,
    ),
    index('dispatch_lines_order_line_idx').on(t.salesOrderLineId),
    index('dispatch_lines_item_idx').on(t.itemId),
  ],
);

/**
 * Each pick of a dispatch line: the stock movement that took it from a storage bin to the hub's
 * dispatch bin (`pick`), the reservation it consumed (none for a transfer), the serial for a
 * tracked item, and the reversal that put it back when the dispatch was cancelled.
 */
export const dispatchPicks = pgTable(
  'dispatch_picks',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    dispatchId: uuid('dispatch_id').notNull(),
    dispatchLineId: uuid('dispatch_line_id').notNull(),
    reservationId: uuid('reservation_id').references(() => reservations.id),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id),
    fromBinId: uuid('from_bin_id')
      .notNull()
      .references(() => bins.id),
    serialId: uuid('serial_id').references(() => serials.id),
    qty: quantity('qty').notNull(),
    movementId: uuid('movement_id')
      .notNull()
      .references(() => stockMovements.id),
    putBackMovementId: uuid('put_back_movement_id').references(() => stockMovements.id),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => principals.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'dispatch_picks_dispatch_fk',
      columns: [t.dispatchId, t.entityId],
      foreignColumns: [dispatches.id, dispatches.entityId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'dispatch_picks_line_fk',
      columns: [t.dispatchLineId, t.dispatchId],
      foreignColumns: [dispatchLines.id, dispatchLines.dispatchId],
    }).onDelete('cascade'),
    unique('dispatch_picks_movement_unique').on(t.movementId),
    check(
      'dispatch_picks_qty_check',
      sql`${t.qty} > 0 and (${t.serialId} is null or ${t.qty} = 1)`,
    ),
    index('dispatch_picks_dispatch_idx').on(t.dispatchId),
    index('dispatch_picks_line_idx').on(t.dispatchLineId),
    index('dispatch_picks_reservation_idx').on(t.reservationId),
    index('dispatch_picks_serial_idx').on(t.serialId),
    index('dispatch_picks_from_bin_idx').on(t.fromBinId),
    index('dispatch_picks_item_idx').on(t.itemId),
    index('dispatch_picks_put_back_idx').on(t.putBackMovementId),
  ],
);

/** The serials a dispatch carries, one row each: what the challan lists and the warranty starts on. */
export const dispatchSerials = pgTable(
  'dispatch_serials',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    dispatchId: uuid('dispatch_id').notNull(),
    dispatchLineId: uuid('dispatch_line_id').notNull(),
    serialId: uuid('serial_id')
      .notNull()
      .references(() => serials.id),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => principals.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'dispatch_serials_dispatch_fk',
      columns: [t.dispatchId, t.entityId],
      foreignColumns: [dispatches.id, dispatches.entityId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'dispatch_serials_line_fk',
      columns: [t.dispatchLineId, t.dispatchId],
      foreignColumns: [dispatchLines.id, dispatchLines.dispatchId],
    }).onDelete('cascade'),
    unique('dispatch_serials_serial_unique').on(t.dispatchId, t.serialId),
    index('dispatch_serials_line_idx').on(t.dispatchLineId),
    index('dispatch_serials_serial_idx').on(t.serialId),
  ],
);

/**
 * The packages of a dispatch, numbered from 1, each with its weight and the dispatch lines and
 * quantities in it (`lines`, a list of `{ lineId, qty }`), written on `ready`; their labels come
 * from Q1's templates.
 */
export const dispatchPackages = pgTable(
  'dispatch_packages',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    dispatchId: uuid('dispatch_id').notNull(),
    packageNo: integer('package_no').notNull(),
    weightKg: numeric('weight_kg', { precision: 9, scale: 2 }),
    lines: jsonb('lines').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => principals.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'dispatch_packages_dispatch_fk',
      columns: [t.dispatchId, t.entityId],
      foreignColumns: [dispatches.id, dispatches.entityId],
    }).onDelete('cascade'),
    unique('dispatch_packages_no_unique').on(t.dispatchId, t.packageNo),
    check('dispatch_packages_no_check', sql`${t.packageNo} between 1 and 999`),
    check('dispatch_packages_weight_check', sql`${t.weightKg} is null or ${t.weightKg} > 0`),
    check(
      'dispatch_packages_lines_check',
      sql`jsonb_typeof(${t.lines}) = 'array' and jsonb_array_length(${t.lines}) >= 1`,
    ),
  ],
);

/**
 * A dispatch's delivery challan, numbered on `ready` from the company's `challan` series with no
 * gaps (ADR 0006); its PDF, rendered by the worker, is a `challan_pdf` file. A dispatch cancelled
 * after that has a second one, marked cancelled, beside the first.
 */
export const deliveryChallans = pgTable(
  'delivery_challans',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    dispatchId: uuid('dispatch_id').notNull(),
    challanNo: text('challan_no').notNull(),
    /** The series' financial year and the number in it. */
    fy: text('fy').notNull(),
    seq: integer('seq').notNull(),
    pdfFileId: uuid('pdf_file_id'),
    cancelledPdfFileId: uuid('cancelled_pdf_file_id'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => principals.id),
    ...timestamps,
  },
  (t) => [
    foreignKey({
      name: 'delivery_challans_dispatch_fk',
      columns: [t.dispatchId, t.entityId],
      foreignColumns: [dispatches.id, dispatches.entityId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'delivery_challans_pdf_fk',
      columns: [t.pdfFileId, t.entityId],
      foreignColumns: [files.id, files.entityId],
    }),
    foreignKey({
      name: 'delivery_challans_cancelled_pdf_fk',
      columns: [t.cancelledPdfFileId, t.entityId],
      foreignColumns: [files.id, files.entityId],
    }),
    unique('delivery_challans_dispatch_unique').on(t.dispatchId),
    unique('delivery_challans_entity_no_unique').on(t.entityId, t.challanNo),
    unique('delivery_challans_series_unique').on(t.entityId, t.fy, t.seq),
    check('delivery_challans_seq_check', sql`${t.seq} >= 1`),
    check('delivery_challans_fy_check', sql`${t.fy} ~ '^[0-9]{4}-[0-9]{2}$'`),
    check('delivery_challans_no_check', sql`char_length(${t.challanNo}) between 1 and 60`),
    index('delivery_challans_pdf_idx').on(t.pdfFileId),
    index('delivery_challans_cancelled_pdf_idx').on(t.cancelledPdfFileId),
    // ⌘K finds a dispatch by any part of its challan's number, through `app.dispatch_search_ids()`.
    index('delivery_challans_challan_no_trgm_idx')
      .using('gin', t.challanNo.op('gin_trgm_ops'))
      .with({ fastupdate: false }),
  ],
);

/**
 * The e-way bills recorded on a dispatch (INV-05), append-only: an extension is a new row and the
 * dispatch reads the latest. Recorded by Accounts or the Inventory Manager
 * (`inventory.eway.write`), generated in Tally or on the portal.
 */
export const ewayBills = pgTable(
  'eway_bills',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    dispatchId: uuid('dispatch_id').notNull(),
    ewbNo: text('ewb_no').notNull(),
    validFrom: timestamp('valid_from', { withTimezone: true }).notNull(),
    validUntil: timestamp('valid_until', { withTimezone: true }).notNull(),
    /** The vehicle (the bill's part B); a bill recorded before the vehicle is known names none. */
    vehicleNo: text('vehicle_no'),
    linkedRefType: text('linked_ref_type').notNull(),
    linkedRef: text('linked_ref').notNull(),
    recordedBy: uuid('recorded_by')
      .notNull()
      .references(() => principals.id),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'eway_bills_dispatch_fk',
      columns: [t.dispatchId, t.entityId],
      foreignColumns: [dispatches.id, dispatches.entityId],
    }).onDelete('cascade'),
    check('eway_bills_no_check', sql`${t.ewbNo} ~ '^[0-9]{12}$'`),
    check('eway_bills_validity_check', sql`${t.validUntil} > ${t.validFrom}`),
    check(
      'eway_bills_vehicle_check',
      sql`${t.vehicleNo} is null or ${t.vehicleNo} ~ '^[A-Z0-9]{4,12}$'`,
    ),
    check('eway_bills_ref_type_check', sql`${t.linkedRefType} in ('invoice', 'challan')`),
    check('eway_bills_ref_check', sql`char_length(btrim(${t.linkedRef})) between 1 and 60`),
    // The latest bill of a dispatch.
    index('eway_bills_dispatch_idx').on(t.dispatchId, t.recordedAt.desc(), t.id.desc()),
    index('eway_bills_recorded_by_idx').on(t.recordedBy),
    // A number already recorded on another dispatch of the company (app.dispatch_record_eway()).
    index('eway_bills_entity_ewb_idx').on(t.entityId, t.ewbNo),
  ],
);
