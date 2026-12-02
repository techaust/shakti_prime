import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  integer,
  numeric,
  pgTable,
  smallint,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { entities } from './entities';
import { salesOrders } from './sales-orders';

// FN6 job costing and project profit (docs/03-roadmap-appendix/phase5.md §8.2, DATABASE §6.7). The
// policies, grants, the writers of `job_cost_entries` and the backfill are in the custom migration
// beside this table's.

/**
 * A sales order's budget (restricted, `finance.cost.read`): its bill of materials at cost, taken
 * once when the order first reaches `confirmed` and never changed. Each stocked item of the order's
 * lines (a kit's components as they stood) at the company's moving average, else its last average
 * above zero; `uncosted_items` counts the items that had neither, and the budget is then
 * incomplete. Orders confirmed before FN6 were given theirs at the averages of the migration's
 * day, which `taken_at` shows. Written only by the trigger on `sales_orders`.
 */
export const jobBudgets = pgTable(
  'job_budgets',
  {
    salesOrderId: uuid('sales_order_id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    uncostedItems: integer('uncosted_items').notNull(),
    takenAt: timestamp('taken_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'job_budgets_order_fk',
      columns: [t.salesOrderId, t.entityId],
      foreignColumns: [salesOrders.id, salesOrders.entityId],
    }),
    check('job_budgets_amount_check', sql`${t.amount} >= 0`),
    check('job_budgets_uncosted_check', sql`${t.uncostedItems} >= 0`),
  ],
);
