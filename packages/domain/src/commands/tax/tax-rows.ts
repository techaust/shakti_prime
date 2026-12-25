import { sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';

/**
 * Makes the changes to the rates of one code or item, or to the splits of one business line, take
 * turns, so two people never plan from the same picture of its periods. Held until the transaction
 * ends and taken before the periods are read.
 */
export async function lockTaxPeriods(ctx: CommandContext, target: string): Promise<void> {
  await ctx.tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`tax_periods:${target}`}, 0))`,
  );
}
