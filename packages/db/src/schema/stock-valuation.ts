import { sql } from 'drizzle-orm';
import {
  check,
  date,
  foreignKey,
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

const money = (name: string) => numeric(name, { precision: 14, scale: 2 });

/**
 * A company's monthly stock valuation check (docs/03-roadmap-appendix/phase5.md §7.3, §14): the
 * BOS's value of its stock at the close of a month's last day (`readStockValuation`, read and
 * fixed when the check is first recorded) beside Tally's closing stock value for the same day,
 * entered by Accounts or, once a connector sends Tally's stock summary, taken from it
 * (`tally_source`). Read and written only with `finance.cost.read`. One check per company and
 * month: a correction is a new version with its reason, the BOS value carried over, and every
 * earlier version kept. Never changed. Adjustments are made in Tally (BLUEPRINT §8.8).
 */
export const stockValuationChecks = pgTable(
  'stock_valuation_checks',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    /** The month's last day (IST), the day both values are taken at its close. */
    monthEnd: date('month_end').notNull(),
    version: integer('version').notNull(),
    bosValue: money('bos_value').notNull(),
    tallyValue: money('tally_value').notNull(),
    /** Where Tally's figure came from: typed in by Accounts, or the connector's stock summary. */
    tallySource: text('tally_source').notNull(),
    /** The BOS value less Tally's, worked out by the database so it never disagrees with them. */
    difference: money('difference')
      .notNull()
      .generatedAlwaysAs(sql`bos_value - tally_value`),
    note: text('note'),
    /** Why a later version corrects the one before it; null on the first. */
    reviseReason: text('revise_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid('created_by').notNull(),
  },
  (t) => [
    foreignKey({
      name: 'stock_valuation_checks_created_by_fk',
      columns: [t.createdBy],
      foreignColumns: [principals.id],
    }),
    // One check per company and month, by version; also the lookups of the list and the history.
    unique('stock_valuation_checks_version_unique').on(t.entityId, t.monthEnd, t.version),
    check('stock_valuation_checks_version_check', sql`${t.version} >= 1`),
    // The day after a month's last day is the 1st (date arithmetic, so the check is immutable).
    check(
      'stock_valuation_checks_month_end_check',
      sql`extract(day from ${t.monthEnd} + 1) = 1`,
    ),
    check(
      'stock_valuation_checks_values_check',
      sql`${t.bosValue} >= 0 and ${t.tallyValue} >= 0`,
    ),
    check(
      'stock_valuation_checks_tally_source_check',
      sql`${t.tallySource} in ('entered', 'connector')`,
    ),
    check(
      'stock_valuation_checks_note_check',
      sql`${t.note} is null or length(btrim(${t.note})) between 1 and 500`,
    ),
    // The first version has no reason; every later one says why.
    check(
      'stock_valuation_checks_reason_check',
      sql`(${t.version} = 1) = (${t.reviseReason} is null)
       and (${t.reviseReason} is null or length(btrim(${t.reviseReason})) between 1 and 300)`,
    ),
  ],
);
