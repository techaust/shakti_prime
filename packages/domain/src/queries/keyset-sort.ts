import { DomainError, IdSchema, type SortDirection } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { and, isNull, or, sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { z } from 'zod';
import { decodeCursor, encodeCursor } from './parse-input';

/**
 * One column a list can be sorted by: the expression, the Postgres type its text form is read
 * back as, and whether it can be empty.
 */
export interface SortKey {
  expr: SQLWrapper;
  type: 'text' | 'timestamptz' | 'numeric' | 'integer' | 'boolean';
  nullable: boolean;
}

/** A list's sortable columns by the key the contract names them. */
export type SortKeys<K extends string> = Readonly<Record<K, SortKey>>;

/** The order one page is read in, and the tie-breaking id column. */
export interface KeysetOrder {
  name: string;
  key: SortKey;
  direction: SortDirection;
  id: SQLWrapper;
}

/**
 * The position after the last row of a page: the sort it was read in (`s`), the row's sort value
 * as Postgres text, so no microsecond of a timestamp or digit of an amount is lost, and its id.
 */
const SortCursorSchema = z
  .object({ s: z.string().max(80), v: z.string().max(1000).nullable(), id: IdSchema })
  .strict();

/** The asked-for sort, or the list's own order when none is asked for. */
export function keysetOrder<K extends string>(
  keys: SortKeys<K>,
  id: SQLWrapper,
  sort: { column: K; direction: SortDirection } | undefined,
  fallback: { column: K; direction: SortDirection },
): KeysetOrder {
  const chosen = sort ?? fallback;
  return { name: chosen.column, key: keys[chosen.column], direction: chosen.direction, id };
}

const sortName = (order: KeysetOrder) => `${order.name}.${order.direction}`;

/**
 * The text forms a cursor value may take for each type, so a forged cursor is refused as one
 * rather than failing in the database. A timestamp is Postgres's own text form (microseconds
 * kept) or an ISO 8601 one.
 */
const VALUE_FORMS: Record<SortKey['type'], RegExp> = {
  text: /^[\s\S]*$/,
  timestamptz: /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/,
  numeric: /^-?\d{1,14}(\.\d{1,4})?$/,
  integer: /^-?\d{1,10}$/,
  boolean: /^(true|false)$/,
};

/** The sort value of a row as Postgres text, selected beside the row for its cursor. */
export function sortText(order: KeysetOrder): SQL<string | null> {
  return sql<string | null>`(${order.key.expr})::text`;
}

/**
 * The `order by` terms: the column, then the id in the same direction, so every row has one
 * place. An empty value comes last in either direction (as `sortRows` puts it); a column that
 * is never empty keeps Postgres's own null order, so its btree index serves both directions.
 */
export function orderTerms(order: KeysetOrder): SQL[] {
  const dir = order.direction === 'asc' ? sql`asc` : sql`desc`;
  const nulls = order.key.nullable ? sql` nulls last` : sql``;
  return [sql`${order.key.expr} ${dir}${nulls}`, sql`${order.id} ${dir}`];
}

/**
 * The rows after a cursor: the `(value, id)` pair compared as a tuple in the sort's direction,
 * then, for a column that can be empty, the empty ones that come last; after an empty value,
 * only empty ones with a later id. A cursor read in another sort is refused.
 */
export function afterCursor(order: KeysetOrder, cursor: string | undefined): SQL | undefined {
  if (cursor === undefined) return undefined;
  const after = readCursor(order, cursor);
  const { expr, type, nullable } = order.key;
  const cmp = order.direction === 'asc' ? sql`>` : sql`<`;
  const idAfter = sql`${order.id} ${cmp} ${after.id}::uuid`;
  if (after.v === null) return and(isNull(expr), idAfter);
  // Sent as text and cast in SQL: the driver would otherwise encode the text by the inferred
  // type (the text "true" becomes a false boolean, a timestamp loses its microseconds).
  const value = sql`${after.v}::text::${sql.raw(type)}`;
  const beyond = sql`(${expr}, ${order.id}) ${cmp} (${value}, ${after.id}::uuid)`;
  return nullable ? or(beyond, isNull(expr)) : beyond;
}

/** The place a cursor names in the order, refused when it was read in another. */
function readCursor(order: KeysetOrder, cursor: string) {
  const after = decodeCursor(SortCursorSchema, cursor);
  if (after.s !== sortName(order)) {
    throw new DomainError('validation_failed', 'cursor belongs to another sort', { cursor });
  }
  if (after.v !== null && !VALUE_FORMS[order.key.type].test(after.v)) {
    throw new DomainError('validation_failed', 'cursor is not valid', { cursor });
  }
  return after;
}

/** The sort value a cursor stands at, as Postgres text; undefined at the first page. */
export const cursorValue = (order: KeysetOrder, cursor: string | undefined): string | undefined =>
  cursor === undefined ? undefined : (readCursor(order, cursor).v ?? undefined);

/** The cursor after `last`, or null when no page follows. */
export function nextCursor(
  order: KeysetOrder,
  more: boolean,
  last: { value: string | null; id: string } | undefined,
): string | null {
  if (!more || last === undefined) return null;
  return encodeCursor({ s: sortName(order), v: last.value, id: last.id });
}

/** One row's place in a list's order: its sort value as Postgres text, and its id. */
export interface RowPlace {
  value: string | null;
  id: string;
  /** The values of the order's further columns (`MergeOrder.then`), in their order. */
  then?: readonly string[];
}

/**
 * What merging needs of an order: its first column's type and its direction, as `KeysetOrder` has
 * them. A list of its own cursor names them itself, with the types of the columns it sorts by after
 * the first, before the id, in the same direction.
 */
export interface MergeOrder {
  key: Pick<SortKey, 'type' | 'nullable'>;
  direction: SortDirection;
  then?: readonly SortKey['type'][];
}

/**
 * Two sort values of one column as `order by` compares them. Only for the types whose text form
 * orders here as in the database: a timestamp's text (`YYYY-MM-DD HH:MM:SS[.ffffff]+00`, every read
 * in the one session time zone) sorts as text, with or without its fraction; a text column's
 * order is its collation's, which this cannot repeat (`placesByText()` asks the database).
 */
function compareValues(type: SortKey['type'], a: string, b: string): number {
  switch (type) {
    case 'integer':
      return Number(a) - Number(b);
    case 'timestamptz':
      return a < b ? -1 : a > b ? 1 : 0;
    default:
      throw new DomainError('internal', `rows sorted by a ${type} are not merged`);
  }
}

/**
 * Where each row of a list sorted by a text column stands among them all, by its id: the database
 * puts the texts in order by its own collation, as the list's `order by` does, and no text is
 * compared here. It reads no table, so it answers nothing about a row the caller did not give it.
 */
export async function placesByText(
  ctx: Pick<RequestContext, 'tx'>,
  order: Pick<MergeOrder, 'direction'>,
  places: readonly RowPlace[],
): Promise<ReadonlyMap<string, number>> {
  const dir = order.direction === 'asc' ? sql`asc` : sql`desc`;
  const rows = (await ctx.tx.execute(sql`
    select t.id from jsonb_to_recordset(${JSON.stringify(
      places.map(({ value, id }) => ({ value, id })),
    )}::jsonb) as t(value text, id uuid)
     order by t.value ${dir}, t.id ${dir}`)) as unknown as { id: string }[];
  return new Map(rows.map((r, place) => [r.id, place]));
}

/**
 * One page of a list read in parts (one read per company), each part already in `order` and holding
 * its first `limit` rows after the same cursor: the first `limit` rows of them all, and whether more
 * follow. Every row a part left out comes after that part's last, so the page misses none. A row
 * two parts hold is one row, the first part's. A list sorted by a text column gives the places the
 * database put its rows in (`placesByText()`).
 */
export function mergeParts<T extends { place: RowPlace }>(
  order: MergeOrder,
  parts: readonly { rows: readonly T[]; more: boolean }[],
  limit: number,
  byText?: ReadonlyMap<string, number>,
): { rows: T[]; more: boolean } {
  const { type, nullable } = order.key;
  if (nullable) throw new DomainError('internal', 'rows with empty sort values are not merged');
  const sign = order.direction === 'asc' ? 1 : -1;
  const types = [type, ...(order.then ?? [])];
  const valuesOf = (place: RowPlace) => [place.value ?? '', ...(place.then ?? [])];
  const byPlace = (a: RowPlace, b: RowPlace): number => {
    if (byText !== undefined) {
      const [x, y] = [byText.get(a.id), byText.get(b.id)];
      if (x === undefined || y === undefined) {
        throw new DomainError('internal', 'a row to merge has no place');
      }
      return x - y;
    }
    const [x, y] = [valuesOf(a), valuesOf(b)];
    for (const [i, t] of types.entries()) {
      const byValue = compareValues(t, x[i] ?? '', y[i] ?? '');
      if (byValue !== 0) return sign * byValue;
    }
    return a.id === b.id ? 0 : sign * (a.id < b.id ? -1 : 1);
  };
  const unique = new Map<string, T>();
  for (const row of parts.flatMap((p) => [...p.rows])) {
    if (!unique.has(row.place.id)) unique.set(row.place.id, row);
  }
  const rows = [...unique.values()].sort((a, b) => byPlace(a.place, b.place));
  return {
    rows: rows.slice(0, limit),
    more: rows.length > limit || parts.some((p) => p.more),
  };
}
