import { schema } from '@shakti/db';
import { and, isNotNull, isNull, type SQL } from 'drizzle-orm';
import { inForceOn } from '../../tax/in-force';

/** An approved price list that prices the day, as a condition on `price_lists`. */
export function pricesOn(day: string): SQL | undefined {
  const pl = schema.priceLists;
  return and(isNull(pl.archivedAt), isNotNull(pl.approvedAt), inForceOn(pl, day));
}
