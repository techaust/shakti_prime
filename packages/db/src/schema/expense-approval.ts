import { sql } from 'drizzle-orm';
import {
  check,
  date,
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
} from 'drizzle-orm/pg-core';
import { entities } from './entities';
import { principals } from './principals';
import { projects } from './projects';
import { salesOrders } from './sales-orders';

// FN5 expense approval and reimbursement (docs/03-roadmap-appendix/phase5.md §5, §8.1, DATABASE
// §6.7). Both tables are written by FN5's definers alone and never changed; the policies, grants
// and definers are in the custom migration beside this table's.

const money = (name: string) => numeric(name, { precision: 14, scale: 2 });

/**
 * A company's monthly reimbursement of its approved expense claims (PRD FIN-07): the claims it
 * paid name it (`expense_claims.reimbursement_id`). One per company and month, made once by
 * `app.expense_reimburse_month()` once the month is over in India. Read with
 * `finance.payment.write` for the company.
 */
export const expenseReimbursements = pgTable(
  'expense_reimbursements',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    /** The month's last day (IST): the run takes the claims approved before the next one began. */
    monthEnd: date('month_end', { mode: 'string' }).notNull(),
    claimCount: integer('claim_count').notNull(),
    total: money('total').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => principals.id),
  },
  (t) => [
    unique('expense_reimbursements_id_entity_unique').on(t.id, t.entityId),
    // One run per company and month; also the company's list of runs, newest first.
    unique('expense_reimbursements_entity_month_unique').on(t.entityId, t.monthEnd),
    check(
      'expense_reimbursements_month_end_check',
      sql`${t.monthEnd} = (date_trunc('month', ${t.monthEnd}) + interval '1 month' - interval '1 day')::date`,
    ),
    check('expense_reimbursements_count_check', sql`${t.claimCount} > 0`),
    check('expense_reimbursements_total_check', sql`${t.total} >= 0`),
  ],
);

/**
 * A direct cost of a project or a sales order (DATABASE §6.7, restricted by `finance.cost.read`):
 * FN5 writes an approved expense line's (`expense`, `ref_type` `expense_line`); FN6 adds material,
 * labour, warranty and other costs. Each source is costed once (`ref_type`, `ref_id`); never
 * changed or removed.
 */
export const jobCostEntries = pgTable(
  'job_cost_entries',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    projectId: uuid('project_id'),
    soId: uuid('so_id'),
    type: text('type').notNull(),
    amount: money('amount').notNull(),
    /** The day the cost was incurred (an expense line's `spent_on`). */
    incurredOn: date('incurred_on', { mode: 'string' }).notNull(),
    refType: text('ref_type').notNull(),
    refId: uuid('ref_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => principals.id),
  },
  (t) => [
    foreignKey({
      name: 'job_cost_entries_project_fk',
      columns: [t.projectId, t.entityId],
      foreignColumns: [projects.id, projects.entityId],
    }),
    foreignKey({
      name: 'job_cost_entries_so_fk',
      columns: [t.soId, t.entityId],
      foreignColumns: [salesOrders.id, salesOrders.entityId],
    }),
    // A source is costed once.
    unique('job_cost_entries_ref_unique').on(t.refType, t.refId),
    index('job_cost_entries_project_idx').on(t.projectId, t.incurredOn),
    index('job_cost_entries_so_idx').on(t.soId, t.incurredOn),
    check(
      'job_cost_entries_type_check',
      sql`${t.type} in ('material', 'labour', 'expense', 'warranty', 'other')`,
    ),
    // A cost is a project's or an order's, never both.
    check('job_cost_entries_target_check', sql`num_nonnulls(${t.projectId}, ${t.soId}) = 1`),
    check('job_cost_entries_ref_type_check', sql`${t.refType} ~ '^[a-z][a-z_]{0,39}$'`),
    // FN6: an entry is signed (a reversal, a return or a supplier's credit counts down), never zero.
    check('job_cost_entries_amount_check', sql`${t.amount} <> 0`),
  ],
);
