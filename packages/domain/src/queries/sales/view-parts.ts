import { DomainError } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { customerMatches, SALES_SEARCH_CAP } from './customer-matches';

/** What the views of `/quotes` and `/orders` share: their filters, their search and their counts. */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** What a typed search found: the customers, and the documents by their number. */
export interface SalesMatches {
  accounts: readonly string[];
  numbers: readonly string[];
}

/** The search of a view, its number candidates from `byNumber` (ids, at most the cap). */
export async function salesMatches(ctx: Ctx, text: string, byNumber: SQL): Promise<SalesMatches> {
  const accounts = await customerMatches(ctx, text);
  const numbers = (await ctx.tx.execute(
    sql`select id from ${byNumber} as found(id)`,
  )) as unknown as { id: string }[];
  return { accounts, numbers: numbers.map((n) => n.id) };
}

export const matchesCapped = (matches: SalesMatches | null): boolean =>
  matches !== null &&
  (matches.accounts.length >= SALES_SEARCH_CAP || matches.numbers.length >= SALES_SEARCH_CAP);

/** Ids as one array value, so a search of 200 customers is one parameter and one plan. */
const uuidList = (ids: readonly string[]) => sql`${`{${ids.join(',')}}`}::uuid[]`;

/**
 * The filters every view shares, over the document's alias `d`: the companies, the maker and the
 * search. A document whose customer the caller no longer reads (its lead was put away) does not
 * open, so it is neither listed nor counted; that is looked up by key for each document, since
 * written as a join the planner pairs every customer of the company with every document (1.7 s at
 * 20,000).
 */
export function viewFilters(
  d: SQL,
  ctx: Pick<Ctx, 'entityIds'>,
  input: { entityId?: number | undefined; madeBy?: string | undefined },
  matches: SalesMatches | null,
): SQL {
  const { entityId, madeBy } = input;
  if (entityId !== undefined && !ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
  const companies = entityId === undefined ? ctx.entityIds : [entityId];
  const terms = [
    sql`${d}.entity_id = any(${`{${companies.join(',')}}`}::int[])`,
    sql`(select true from account_entities ae
          where ae.account_id = ${d}.account_id and ae.entity_id = ${d}.entity_id)`,
  ];
  if (madeBy !== undefined) terms.push(sql`${d}.created_by = ${madeBy}::uuid`);
  if (matches !== null) {
    terms.push(sql`(${d}.account_id = any(${uuidList(matches.accounts)})
                    or ${d}.id = any(${uuidList(matches.numbers)}))`);
  }
  return sql.join(terms, sql` and `);
}

/** The counts of several reads, one per company, added up. */
export function addCounts<V extends string>(
  views: readonly V[],
  parts: readonly (Readonly<Record<V, number>> | null)[],
): Record<V, number> {
  return Object.fromEntries(
    views.map((view) => [view, parts.reduce((sum, part) => sum + (part?.[view] ?? 0), 0)]),
  ) as Record<V, number>;
}
