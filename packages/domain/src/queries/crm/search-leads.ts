import {
  LeadSearchHitDto,
  OpportunityStateSchema,
  SearchInput,
  type LeadSearchHitDto as LeadSearchHit,
  type Principal,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { readAcrossCompanies, type CompanyRead } from '../across-companies';
import { useNameSimilarity } from '../name-match';
import { parseQueryInput } from '../parse-input';
import { mergeHits } from '../search/records';
import { matchesBySimilarity, phoneDigits, reversedDigits } from '../search-text';
import { scopeFilter } from './list-leads';

type SearchContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * The ⌘K search for leads (docs/08-design-system.md §6, Command palette): the leads the caller can see whose
 * customer name, a contact's name or the site's village holds the typed text or, for three
 * characters or more, resembles it in spelling (pg_trgm word similarity, `NAME_SIMILARITY`), so
 * "Rmesh" finds "Ramesh" (docs/08-design-system.md §9); or, when the text is digits, one of whose contacts'
 * phones ends with them. The same own, team and company narrowing as the leads list
 * (`scopeFilter`, AUDIT M33); RLS still decides every row. Bounded by `limit` (at most 20): a
 * name or village that is the text comes first, then one that starts with it, then the closest
 * in spelling, then the newest change.
 *
 * Under the policies Postgres will not use `ilike` or pg_trgm's operators (not leakproof) as an
 * index condition, so on its own this query would test every lead in the caller's scope (1.3 s
 * for an Executive at 50,000 leads, docs/04-architecture-appendix/lists.md). The leads therefore
 * come from `app.lead_search_ids()` (0052, reworked in `lead_search_scored`), a security-definer lookup that
 * finds the matches through the indexes on the customer, contact and village names and on the
 * phone written backwards (`contact_phones.e164_reversed`, 0051), keeps to the leads and
 * customers the caller may read as the policies do, and returns the ids of the first `limit`
 * matches in the search's order (never more than 200). This query reads those leads under the
 * policies, in the lookup's order, so what the caller sees is exactly what RLS allows.
 *
 * The match is not tested again here: with the contacts' and phones' policies its subqueries
 * cost more to plan than the lookup takes to run (about 30 ms of planning on every search at
 * 50,000 leads, lists.md "Search at volume"). `search-equivalence.test.ts` holds the lookup and
 * this query together to the plain query over the policies, which tests every condition and orders
 * the leads itself, for every kind of caller.
 */
export async function searchLeads(ctx: SearchContext, rawInput: unknown): Promise<LeadSearchHit[]> {
  const { query } = await leadSearchQuery(ctx, rawInput);
  const rows = await query;
  return rows.map((r) =>
    LeadSearchHitDto.parse({
      ...r,
      askedBy: r.askedBy === '' ? null : r.askedBy,
      state: OpportunityStateSchema.parse(r.state),
    }),
  );
}

/**
 * `searchLeads()` for a whole request (the calling workspace's box): a team reader of several
 * companies is answered company by company (`readAcrossCompanies()`), so they find what they find in
 * each, the best first. Everyone else's search stays one read.
 */
export async function searchLeadsAcross(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown,
): Promise<LeadSearchHit[]> {
  const input = parseQueryInput(SearchInput, rawInput, 'crm.lead.search');
  const parts = await readAcrossCompanies(principal, ['crm.lead.read'], undefined, read, (ctx) =>
    searchLeads(ctx, input),
  );
  const [only] = parts;
  return parts.length === 1 && only !== undefined
    ? only
    : mergeHits(input, parts, (hit) => hit.customerName);
}

/**
 * The query `searchLeads` runs, unexecuted, so the security suite can read its plan. Checks the
 * input and the permission first, as `searchLeads` does.
 */
export async function leadSearchQuery(ctx: SearchContext, rawInput: unknown) {
  const input = parseQueryInput(SearchInput, rawInput, 'crm.lead.search');
  checkPermission(ctx.principal, 'crm.lead.read', 'own');
  const q = input.q;
  const digits = phoneDigits(q);
  const bySpelling = matchesBySimilarity(q);
  if (bySpelling) await useNameSimilarity(ctx.tx);

  const o = schema.opportunities;
  const a = schema.accounts;
  const cs = schema.customerSites;
  const pl = schema.pipelines;
  const asker = schema.contacts;

  // The lookup's leads with their place in the search's order (`n`).
  const phoneReversed = digits === undefined ? null : reversedDigits(digits);
  const candidate = sql`app.lead_search_ids(${q}::text, ${bySpelling}::boolean, ${phoneReversed}::text, ${input.limit}::integer) with ordinality as candidate(id, n)`;

  const query = ctx.tx
    .select({
      id: o.id,
      entityId: o.entityId,
      state: o.state,
      pipelineKey: pl.key,
      customerName: a.name,
      askedBy: asker.name,
      village: cs.village,
    })
    .from(candidate)
    .innerJoin(o, sql`${o.id} = candidate.id`)
    // A lead's customer is always readable to whoever reads the lead (AUDIT M25).
    .innerJoin(a, eq(a.id, o.accountId))
    .innerJoin(pl, eq(pl.id, o.pipelineId))
    .leftJoin(cs, eq(cs.id, o.siteId))
    .leftJoin(asker, eq(asker.id, o.contactId))
    .where(and(isNull(o.archivedAt), inArray(o.entityId, [...ctx.entityIds]), scopeFilter(ctx)))
    .orderBy(sql`candidate.n`)
    .limit(input.limit);
  // Wrapped: a query builder is thenable, so returning it bare would run it.
  return { query };
}
