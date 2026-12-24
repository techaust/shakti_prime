import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { NAME_SIMILARITY } from '../name-match';
import { containsPattern, matchesBySimilarity, phoneDigits, reversedDigits } from '../search-text';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * The ⌘K search for customers, dealers included (docs/08-design-system.md §6): those the caller
 * reads whose name, a contact's name or a village holds the typed text or resembles it in
 * spelling (`NAME_SIMILARITY`), or one of whose phones ends with the digits typed, four or more;
 * for whoever opens the customers screens (`crm.account.read`). A lead is found as its customer,
 * whose page lists it: whoever reads a lead reads its customer (account_entities_read).
 *
 * The candidates come, best match first, from the definer `app.customer_search_ranked()`, which
 * the trigram indexes serve and which keeps to the customers the caller may read; this query then
 * reads those rows under the policies, in the definer's order. A customer of several companies is
 * one hit, in the company whose lead of theirs changed last, or the first of the companies when
 * they have none. The village shown is one that holds the text, when there is one.
 */
export function customerSearchQuery(ctx: Ctx, input: { q: string; limit: number }): SQL {
  checkPermission(ctx.principal, 'crm.account.read', 'own');
  const digits = phoneDigits(input.q);
  const similarity = matchesBySimilarity(input.q) ? NAME_SIMILARITY : null;
  return sql`
    select a.id, co.entity_id as "entityId", a.name, a.type, s.village
      from app.customer_search_ranked(
             ${input.q}::text, ${similarity}::real,
             ${digits === undefined ? null : reversedDigits(digits)}::text,
             ${input.limit}::integer) with ordinality as found(id, n)
      join accounts a on a.id = found.id and a.archived_at is null
      join lateral (
        select ae.entity_id from account_entities ae
         where ae.account_id = a.id
           and ae.entity_id = any(${`{${ctx.entityIds.join(',')}}`}::smallint[])
         order by (select max(o.updated_at) from opportunities o
                    where o.account_id = ae.account_id and o.entity_id = ae.entity_id
                      and o.archived_at is null) desc nulls last, ae.entity_id
         limit 1) co on true
      left join lateral (
        select cs.village from customer_sites cs
         where cs.account_id = a.id and cs.archived_at is null and cs.village is not null
         order by cs.village ilike ${containsPattern(input.q)} desc, cs.created_at, cs.id
         limit 1) s on true
     order by found.n
     limit ${input.limit}`;
}
