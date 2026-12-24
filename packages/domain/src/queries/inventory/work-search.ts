import { sql, type SQL } from 'drizzle-orm';
import { containsPattern } from '../search-text';

/**
 * What the search of the lists of returns, leftover stock and warranty claims looks for
 * (vs-returns). A list is narrowed by it and keeps its order; the rows, the customers' names and the
 * serials are read under the policies, so a search finds nothing by a name or a serial number that
 * is not the reader's to read, or that a live count hides from them.
 */
export interface WorkSearch {
  /** The text anywhere in a name. */
  name: string;
  /** The text anywhere in a serial number, from three characters: two stand in far too many. */
  serial: string | undefined;
  /** The number the text is, bare or behind the word the screen writes before it. */
  number: number | undefined;
}

/** What to look for, or undefined for a list that is not searched. */
export function workSearch(q: string | undefined, word: string): WorkSearch | undefined {
  if (q === undefined) return undefined;
  const digits = new RegExp(`^(?:${word}\\s*)?0*(\\d{1,9})$`, 'i').exec(q)?.[1];
  return {
    // One letter is in every name.
    name: q.length < 2 ? '' : q,
    serial: q.length < 3 ? undefined : containsPattern(q),
    number: digits === undefined ? undefined : Number(digits),
  };
}

/** Whether a column's text holds what is looked for; nothing for a text too short to look for. */
export const holds = (column: SQL, find: WorkSearch): SQL =>
  find.name === '' ? sql`false` : sql`${column} ilike ${containsPattern(find.name)}`;

/** Whether one of the serials with these ids has the number that is looked for. */
export const serialHolds = (ids: SQL, find: WorkSearch): SQL =>
  find.serial === undefined
    ? sql`false`
    : sql`exists (select 1 from serials f where f.id in (${ids}) and f.serial_no ilike ${find.serial})`;

/** The dispatches or the orders whose customer the text names, as the rows of a list name them. */
export const fromCustomer = (kind: 'dispatch' | 'order', id: SQL, find: WorkSearch): SQL =>
  find.name === ''
    ? sql`false`
    : sql`${id} in (select x.source_id from app.returned_from_customer(${find.name}) x
                     where x.source_kind = ${kind})`;
