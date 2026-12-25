import { schema, type RequestTx } from '@shakti/db';
import { and, eq, exists, isNull, sql, type SQL } from 'drizzle-orm';
import { inForceOn } from '../../tax/in-force';

// What the commands ask of an item before they take it, as conditions on `items`: the commands and
// the page that says what is still missing ask the same.

const i = schema.items;

/** An item that can be quoted and sold: active and not archived. */
export const itemOnSale = (): SQL | undefined => and(eq(i.isActive, true), isNull(i.archivedAt));

/** An item a purchase order takes into stock. */
export const itemBought = (): SQL | undefined => and(itemOnSale(), eq(i.isStocked, true));

/**
 * An item with a GST rate on the day: a row of its own, else its HSN code's (`resolveRate()`). Two
 * questions and not one with an "or" inside, so that a whole catalogue is asked by two hash joins.
 */
export function itemHasRate(tx: RequestTx, day: string): SQL {
  const tr = schema.taxRates;
  const rate = (of: SQL | undefined) =>
    exists(
      tx
        .select({ one: sql`1` })
        .from(tr)
        .where(and(of, inForceOn(tr, day))),
    );
  return sql`(${rate(eq(tr.itemId, i.id))} or ${rate(and(isNull(tr.itemId), eq(tr.hsn, i.hsn)))})`;
}

/** An item with a head-flow curve, which a sizing can be checked against. */
export function itemHasCurve(tx: RequestTx): SQL {
  const pc = schema.pumpCurves;
  return exists(tx.select({ one: pc.id }).from(pc).where(eq(pc.itemId, i.id)));
}
