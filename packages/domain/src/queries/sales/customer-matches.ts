import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { NAME_SIMILARITY } from '../name-match';
import { matchesBySimilarity, phoneDigits, reversedDigits } from '../search-text';

/** The most customers, and the most numbers, a sales list's search takes. */
export const SALES_SEARCH_CAP = 200;

/**
 * The customers a sales list's search reads the documents of: at most `SALES_SEARCH_CAP`, the best
 * match first, from the ⌘K search's definer `app.customer_search_ranked()`, which keeps to the
 * customers the caller may read. The documents themselves are read under their own policies.
 */
export async function customerMatches(
  ctx: Pick<RequestContext, 'tx'>,
  text: string,
): Promise<string[]> {
  const digits = phoneDigits(text);
  const rows = (await ctx.tx.execute(sql`
    select id from app.customer_search_ranked(
      ${text}::text, ${matchesBySimilarity(text) ? NAME_SIMILARITY : null}::real,
      ${digits === undefined ? null : reversedDigits(digits)}::text,
      ${SALES_SEARCH_CAP}::integer) as found(id)`)) as unknown as { id: string }[];
  return rows.map((r) => r.id);
}

/** Ids as one array value, so a search of 200 customers is one parameter and one plan. */
export const uuidList = (ids: readonly string[]) => sql`${`{${ids.join(',')}}`}::uuid[]`;
