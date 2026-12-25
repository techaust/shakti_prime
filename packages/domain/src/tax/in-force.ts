import { and, gt, isNull, lte, or, type AnyColumn, type SQL } from 'drizzle-orm';

/**
 * A row in force on a day by its own dates, `[effective_from, effective_to)`: `effectiveOn()` as a
 * condition of the database, for GST rates, splits of goods and services, and price lists.
 */
export function inForceOn(
  row: { effectiveFrom: AnyColumn; effectiveTo: AnyColumn },
  day: string,
): SQL | undefined {
  return and(lte(row.effectiveFrom, day), or(isNull(row.effectiveTo), gt(row.effectiveTo, day)));
}
