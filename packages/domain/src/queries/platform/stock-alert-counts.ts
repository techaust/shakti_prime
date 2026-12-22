import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { z } from 'zod';

const Count = z.number().int().nonnegative();

/** What `app.stock_alert_counts()` answers: per company its id and code, counts and ages only. */
const Answer = z
  .object({
    companies: z.array(
      z
        .object({
          entityId: z.number().int().positive(),
          code: z.string(),
          ewayLapsed: Count,
          ewayOldestHours: Count.nullable(),
          reservationsLapsing: Count,
          backordersOld: Count,
          backorderOldestDays: Count.nullable(),
        })
        .strict(),
    ),
  })
  .strict();

/** The database's part of the Phase 3 alerts (docs/runs/phase3/g3-phase3-exit.md point 2). */
export type StockAlertCounts = z.output<typeof Answer>;

/**
 * The counts the hourly jobs check raises the Phase 3 alerts on, through
 * `app.stock_alert_counts()`, which only the workers principal may call
 * (`platform.jobs.check:all`, ADR 0020): per company, its dispatches in transit whose latest e-way
 * bill has lapsed and the oldest lapse in hours, its active holds ending within `lapsingDays`
 * days, and its backorders queued `backorderDays` days ago or more with the oldest's wait in days.
 * Nothing in it names an item, a customer, a quantity of stock or a value.
 */
export function readStockAlertCounts(windows: { lapsingDays: number; backorderDays: number }) {
  return async function stockAlertCounts(
    context: Pick<RequestContext, 'tx'>,
  ): Promise<StockAlertCounts> {
    const rows = (await context.tx.execute(sql`
      select app.stock_alert_counts(${windows.lapsingDays}::int, ${windows.backorderDays}::int)
               as counts`)) as unknown as { counts: unknown }[];
    return Answer.parse(rows[0]?.counts);
  };
}

/** Per company with any, how many of its bins and items H1's ledger check found out of step. */
export interface StockLedgerMismatch {
  entityId: number;
  rows: number;
}

/**
 * The nightly ledger check (docs/03-roadmap-appendix/phase3.md §9.2): H1's
 * `app.stock_balance_check()` (`platform.jobs.check:all`), which answers each company, bin and item
 * whose balance differs from the sum of its movements, counted per company (the workers principal
 * acts in no company, so the codes come from `readStockAlertCounts`). Only the counts leave the
 * database: the quantities the check answers never do. Empty when the ledger and the balances
 * agree. H1 grants the check to `app_user` alone, so it runs on that pool (`pool: 'app_user'`), never
 * on the reader's.
 */
export async function checkStockLedger(
  context: Pick<RequestContext, 'tx'>,
  options: {
    statementMs?: number;
    /** Only these bins (G3's audit rehearsal checks its own); every bin when left out. */
    binIds?: readonly string[];
  } = {},
): Promise<StockLedgerMismatch[]> {
  // A time limit of the check's own, for this transaction only, so a caller with a deadline (the
  // jobs check) stops the database's work with it rather than leaving it running.
  if (options.statementMs !== undefined) {
    await context.tx.execute(
      sql`select set_config('statement_timeout', ${String(Math.max(1, Math.floor(options.statementMs)))}, true)`,
    );
  }
  const rows = (await context.tx.execute(sql`
    select c.entity_id::int as "entityId", count(*)::int as rows
      from app.stock_balance_check() c
     where ${options.binIds === undefined}
        or c.bin_id = any(${`{${(options.binIds ?? []).join(',')}}`}::uuid[])
     group by c.entity_id
     order by c.entity_id`)) as unknown as StockLedgerMismatch[];
  return rows.map((r) => ({ entityId: r.entityId, rows: r.rows }));
}
