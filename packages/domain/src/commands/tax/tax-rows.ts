import { type CompositeRuleRow, DomainError, type TaxRateRow } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { lastDayBefore } from '../../tax/last-day';
import { planTakeBack, type TakeBackPlan, type TaxPeriod } from '../../tax/periods';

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

/** A row of either table with a person's last day in the place of the first day without it. */
export function withLastDay<T extends Pick<TaxRateRow | CompositeRuleRow, 'effectiveTo'>>(
  row: T,
): Omit<T, 'effectiveTo'> & { lastDay: string | null } {
  const { effectiveTo, ...rest } = row;
  return { ...rest, lastDay: lastDayBefore(effectiveTo) };
}

/** Runs a definer that removes a row no paper carries; false when one does. */
async function remove(ctx: CommandContext, statement: SQL): Promise<boolean> {
  const rows = (await ctx.tx.execute(statement)) as unknown as { removed: boolean }[];
  return rows[0]?.removed === true;
}

export function takenBackAlready(id: string): DomainError {
  return new DomainError('not_found', `tax row ${id} is gone`, { reason: 'tax_row_gone' });
}

/**
 * Removes `taken` and answers what goes on in its place, for the caller to write: the period before
 * it, with the piece that carried on after `taken` removed too when nobody has used that either.
 */
export async function takeBackRow<T extends TaxPeriod>(
  ctx: CommandContext,
  periods: readonly T[],
  taken: T,
  table: {
    /** The definer's call, answering `removed`. */
    remove: (id: string) => SQL;
    /** The reason a row on a paper is refused with. */
    used: string;
    sameTerms: (a: T, b: T) => boolean;
  },
): Promise<TakeBackPlan<T>> {
  if (!(await remove(ctx, table.remove(taken.id)))) {
    throw new DomainError('conflict', `tax row ${taken.id} is on a paper`, {
      reason: table.used,
    });
  }
  const plan = planTakeBack(periods, taken, table.sameTerms, () => true);
  if (plan.joined === null || (await remove(ctx, table.remove(plan.joined.id)))) return plan;
  return planTakeBack(periods, taken, table.sameTerms, () => false);
}
