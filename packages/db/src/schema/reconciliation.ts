import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  date,
  foreignKey,
  index,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { accounts } from './accounts';
import { entities } from './entities';
import { actorsRequired, timestamps } from './columns';
import { paymentMilestones } from './finance';
import { principals } from './principals';
import { stockReturns } from './returns';
import { salesOrders } from './sales-orders';
import { tallyVouchers } from './tally';

const money = (name: string) => numeric(name, { precision: 14, scale: 2 });

/**
 * TC3 reconciliation (docs/03-roadmap-appendix/phase5.md §5, §7.1, question 5 (a)): a Tally voucher
 * (a sale, a receipt or a credit note) linked to the order it belongs to, directly, through the
 * order's proforma or through its project. The platform links on a unique match
 * (`finance.recon.match`), Accounts from the review queue (`finance.recon.write`). Append-only: a
 * link is undone by a second row that names it in `reverses_id` and says why, so a voucher has at
 * most one live link, the one no row reverses. `applied` is what the link paid on the order's
 * milestones (a receipt's or credit note's amount; nothing for a sale). Written only through the
 * definers of the TC3 migration; read with `finance.read` over the order.
 */
export const reconciliationLinks = pgTable(
  'reconciliation_links',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    tallyVoucherId: uuid('tally_voucher_id')
      .notNull()
      .references(() => tallyVouchers.id),
    /** The voucher's AlterID when it was linked or the link undone. */
    voucherAlterId: bigint('voucher_alter_id', { mode: 'number' }).notNull(),
    /** The order the link resolves to, whatever it names. */
    salesOrderId: uuid('sales_order_id').notNull(),
    refType: text('ref_type').notNull(),
    refId: uuid('ref_id').notNull(),
    /** How the link was made; null on the row that undoes one. */
    method: text('method'),
    applied: money('applied').notNull(),
    /**
     * What a receipt brought beyond what its order owed, all of it for an order cancelled before it
     * came: it pays nothing and is owed back (`order_money_back`). `applied` and this are the
     * receipt's sum.
     */
    over: money('over').notNull().default('0'),
    /**
     * What a credit note takes off goods already paid for: more than the order owes, so it is owed back
     * (`order_money_back`). Only for an order whose goods came back and were credited.
     */
    creditOver: money('credit_over').notNull().default('0'),
    /**
     * For a match of what another match left over to one more order of the same customer: that match.
     * It pays its order and takes as much off what is owed back of the first.
     */
    partOfId: uuid('part_of_id').references((): AnyPgColumn => reconciliationLinks.id),
    /** The link this row undoes, and why. */
    reversesId: uuid('reverses_id').references((): AnyPgColumn => reconciliationLinks.id),
    undoReason: text('undo_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => principals.id),
  },
  (t) => [
    foreignKey({
      name: 'reconciliation_links_order_entity_fk',
      columns: [t.salesOrderId, t.entityId],
      foreignColumns: [salesOrders.id, salesOrders.entityId],
    }),
    // A link is undone once.
    uniqueIndex('reconciliation_links_reverses_unique').on(t.reversesId),
    // A voucher's links and their undoing, newest last.
    index('reconciliation_links_voucher_idx').on(t.tallyVoucherId, t.createdAt),
    // An order's links (its Payments tab, the invoice and close checks).
    index('reconciliation_links_order_idx').on(t.salesOrderId, t.createdAt),
    index('reconciliation_links_entity_created_idx').on(t.entityId, t.createdAt.desc()),
    // Money to give back (order_money_back): the matches that left something over, and what took it.
    index('reconciliation_links_over_idx')
      .on(t.entityId, t.salesOrderId)
      .where(sql`${t.over} > 0`),
    index('reconciliation_links_credit_over_idx')
      .on(t.entityId, t.salesOrderId)
      .where(sql`${t.creditOver} > 0`),
    index('reconciliation_links_part_of_idx')
      .on(t.partOfId)
      .where(sql`${t.partOfId} is not null`),
    check(
      'reconciliation_links_ref_type_check',
      sql`${t.refType} in ('sales_order', 'proforma', 'project')`,
    ),
    check(
      'reconciliation_links_method_check',
      sql`${t.method} is null or ${t.method} in ('buyer_order_no', 'gstin', 'phone', 'manual')`,
    ),
    check(
      'reconciliation_links_undo_reason_check',
      sql`${t.undoReason} is null or ${t.undoReason} in ('unlinked', 'altered', 'tombstoned')`,
    ),
    // A link says how it was made; the row that undoes it names it and says why, never how.
    check(
      'reconciliation_links_kind_check',
      sql`(${t.reversesId} is null) = (${t.method} is not null)
       and (${t.reversesId} is null) = (${t.undoReason} is null)`,
    ),
    check('reconciliation_links_applied_check', sql`${t.applied} >= 0`),
    // Only a match leaves something over, and what was left over leaves nothing over again.
    check(
      'reconciliation_links_over_check',
      sql`${t.over} >= 0
       and (${t.over} = 0 or (${t.reversesId} is null and ${t.partOfId} is null))
       and (${t.partOfId} is null or (${t.reversesId} is null and ${t.applied} > 0))`,
    ),
    check(
      'reconciliation_links_credit_over_check',
      sql`${t.creditOver} >= 0
       and (${t.creditOver} = 0 or (${t.over} = 0 and ${t.reversesId} is null and ${t.partOfId} is null))`,
    ),
    check('reconciliation_links_alter_id_check', sql`${t.voucherAlterId} >= 0`),
  ],
);

/**
 * TC3 payments (docs/03-roadmap-appendix/phase5.md §5, §7.1, question 4 (a)): append-only, one row
 * per milestone a linked Tally receipt or credit note paid, applied to the order's milestones in
 * order (a credit note from the last). A payment exists only from a Tally voucher; there is no
 * payment gateway. Undone by a row of the opposite amount that names it in `reverses_id`, so a
 * milestone's `paid_amount` is the sum of its rows. Written only through the definers of the TC3
 * migration; read with `finance.read` over the order.
 */
export const payments = pgTable(
  'payments',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id),
    salesOrderId: uuid('sales_order_id').notNull(),
    paymentMilestoneId: uuid('payment_milestone_id')
      .notNull()
      .references(() => paymentMilestones.id),
    tallyVoucherId: uuid('tally_voucher_id')
      .notNull()
      .references(() => tallyVouchers.id),
    reconciliationLinkId: uuid('reconciliation_link_id')
      .notNull()
      .references(() => reconciliationLinks.id),
    source: text('source').notNull(),
    /** Positive when applied; the row that undoes one carries its negative. */
    amount: money('amount').notNull(),
    /** The voucher's date in Tally. */
    paidOn: date('paid_on').notNull(),
    reversesId: uuid('reverses_id').references((): AnyPgColumn => payments.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => principals.id),
  },
  (t) => [
    // A payment is its order's customer's, and follows the order when a customer merge moves it
    // (`app.merge_customers()`).
    foreignKey({
      name: 'payments_order_entity_account_fk',
      columns: [t.salesOrderId, t.entityId, t.accountId],
      foreignColumns: [salesOrders.id, salesOrders.entityId, salesOrders.accountId],
    }).onUpdate('cascade'),
    // A payment is undone once.
    unique('payments_reverses_unique').on(t.reversesId),
    // A link pays each milestone once.
    uniqueIndex('payments_link_milestone_unique')
      .on(t.reconciliationLinkId, t.paymentMilestoneId)
      .where(sql`${t.reversesId} is null`),
    index('payments_order_idx').on(t.salesOrderId, t.createdAt),
    index('payments_milestone_idx').on(t.paymentMilestoneId),
    index('payments_voucher_idx').on(t.tallyVoucherId),
    index('payments_link_idx').on(t.reconciliationLinkId),
    index('payments_account_idx').on(t.accountId, t.entityId),
    index('payments_entity_paid_idx').on(t.entityId, t.paidOn.desc()),
    check('payments_source_check', sql`${t.source} in ('tally_receipt', 'tally_credit_note')`),
    check(
      'payments_amount_check',
      sql`${t.amount} <> 0 and (${t.reversesId} is null) = (${t.amount} > 0)`,
    ),
  ],
);

/**
 * What Accounts did with money an order has no use for (docs/runs/phase7/fu-goods-and-money.md): what
 * was paid on an order that was then cancelled, or beyond what an order owed. Append-only: how much,
 * and how in the words of the person who did it, never by a named way, since what may become of such
 * money is the CA's to say; it writes nothing to Tally. A row settled by mistake is taken back by one
 * of the opposite sum that names it. Written only by `app.order_money_settle()` and
 * `app.order_money_unsettle()`; read with `finance.read` over the order.
 */
export const orderMoneySettlements = pgTable(
  'order_money_settlements',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    salesOrderId: uuid('sales_order_id').notNull(),
    /** Positive when settled; the row that takes one back carries its negative. */
    amount: money('amount').notNull(),
    note: text('note').notNull(),
    reversesId: uuid('reverses_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => principals.id),
  },
  (t) => [
    foreignKey({
      name: 'order_money_settlements_order_entity_fk',
      columns: [t.salesOrderId, t.entityId],
      foreignColumns: [salesOrders.id, salesOrders.entityId],
    }),
    // Named here: the generated name passes Postgres's 63 characters.
    foreignKey({
      name: 'order_money_settlements_reverses_fk',
      columns: [t.reversesId],
      foreignColumns: [t.id],
    }),
    // One is taken back once.
    unique('order_money_settlements_reverses_unique').on(t.reversesId),
    index('order_money_settlements_order_idx').on(t.salesOrderId, t.createdAt),
    check(
      'order_money_settlements_amount_check',
      sql`${t.amount} <> 0 and (${t.reversesId} is null) = (${t.amount} > 0)`,
    ),
    check('order_money_settlements_note_check', sql`length(btrim(${t.note})) between 3 and 300`),
  ],
);

/**
 * A customer's goods that came back and were credited (docs/runs/phase7/fu-goods-and-money.md, point
 * 3), one row a return: what they were sold for, GST included, as their dispatch was valued. Accounts
 * write a credit note for them in Tally, or say that they were never invoiced, which takes their value
 * off what the order pays; `over` is what of it the customer had paid already, which is owed back. No
 * cost is kept here. Written only by the return definers and `app.order_goods_never_invoiced()`; read
 * with `finance.read` over the order.
 */
export const orderGoodsCredited = pgTable(
  'order_goods_credited',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    salesOrderId: uuid('sales_order_id').notNull(),
    returnId: uuid('return_id').notNull(),
    amount: money('amount').notNull(),
    neverInvoicedAt: timestamp('never_invoiced_at', { withTimezone: true }),
    neverInvoicedBy: uuid('never_invoiced_by').references(() => principals.id),
    /** Why there is nothing to correct in Tally, in the words of the person who said so. */
    note: text('note'),
    over: money('over').notNull().default('0'),
    ...timestamps,
    ...actorsRequired,
  },
  (t) => [
    foreignKey({
      name: 'order_goods_credited_order_entity_fk',
      columns: [t.salesOrderId, t.entityId],
      foreignColumns: [salesOrders.id, salesOrders.entityId],
    }),
    foreignKey({
      name: 'order_goods_credited_return_entity_fk',
      columns: [t.returnId, t.entityId],
      foreignColumns: [stockReturns.id, stockReturns.entityId],
    }),
    unique('order_goods_credited_return_unique').on(t.returnId),
    index('order_goods_credited_order_idx').on(t.salesOrderId, t.createdAt),
    // What still waits for a credit note, or for the word that none is needed.
    index('order_goods_credited_waiting_idx')
      .on(t.entityId, t.createdAt)
      .where(sql`${t.neverInvoicedAt} is null`),
    check('order_goods_credited_amount_check', sql`${t.amount} >= 0`),
    check(
      'order_goods_credited_over_check',
      sql`${t.over} >= 0 and ${t.over} <= ${t.amount}
       and (${t.over} = 0 or ${t.neverInvoicedAt} is not null)`,
    ),
    check(
      'order_goods_credited_never_invoiced_check',
      sql`(${t.neverInvoicedAt} is null) = (${t.neverInvoicedBy} is null)
       and (${t.neverInvoicedAt} is null) = (${t.note} is null)
       and (${t.note} is null or length(btrim(${t.note})) between 3 and 300)`,
    ),
  ],
);
