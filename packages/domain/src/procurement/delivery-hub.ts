import { schema } from '@shakti/db';
import { and, inArray, isNotNull, isNull, ne, type SQL } from 'drizzle-orm';

/** The kinds of bin goods are received into. */
const RECEIVING_KINDS = ['receiving', 'storage', 'quarantine'];

/** A hub goods can be delivered to: in use, not the hub of goods on the road, and with its state. */
export function takesDeliveries(): SQL | undefined {
  const w = schema.warehouses;
  return and(isNull(w.archivedAt), ne(w.kind, 'transit'), isNotNull(w.stateCode));
}

/** A bin a receipt may go into: in use and of a kind goods are received into. */
export function takesGoodsIn(): SQL | undefined {
  const b = schema.bins;
  return and(isNull(b.archivedAt), inArray(b.kind, RECEIVING_KINDS));
}
