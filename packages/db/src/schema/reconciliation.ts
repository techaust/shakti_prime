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
import { paymentMilestones } from './finance';
import { principals } from './principals';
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
