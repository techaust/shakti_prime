import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { z } from 'zod';

/**
 * The timestamp a keyset cursor carries. A JavaScript `Date` holds milliseconds only, while
 * Postgres keeps microseconds (`now()` stamps them): a cursor or an in-memory merge built on a
 * `Date` puts rows of one millisecond out of the database's order, and a page boundary among them
 * repeats or skips rows. So a list selects its sort time as this text beside the row, carries it in
 * the cursor as it came, and compares it cast back exactly.
 */

/** The column as fixed-width UTC text to the microsecond: it sorts as its text does. */
export function microsecondText(column: SQLWrapper): SQL<string> {
  return sql<string>`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
}

/** A cursor's time: the form above, or the millisecond form of a cursor made before it. */
export const CursorTimeSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/)
  .refine((at) => !Number.isNaN(new Date(at).getTime()));

/** A cursor's time back as `timestamptz`, sent as text so no microsecond is lost. */
export function cursorTime(at: string): SQL {
  return sql`${at}::text::timestamptz`;
}
