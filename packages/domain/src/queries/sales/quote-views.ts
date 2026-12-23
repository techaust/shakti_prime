import {
  DomainError,
  ListQuoteViewInput,
  QUOTE_VIEWS,
  type QuoteViewCountsDto,
  QuoteViewPageDto,
  QuoteViewRowDto,
  type Principal,
  type QuoteView,
  type QuoteViewOrder,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { z } from 'zod';
import { checkPermission, checkPerson } from '../../command/run-command';
import { QUOTE_EXPIRY_NOTICE_MS } from '../../notifications/push-plan';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { readAcrossCompanies, type CompanyRead } from '../across-companies';
import { quoteLapsingWhere } from '../home/home';
import {
  afterCursor,
  keysetOrder,
  mergeParts,
  nextCursor,
  orderTerms,
  sortText,
  type SortKeys,
} from '../keyset-sort';
import { parseQueryInput } from '../parse-input';
import { customerMatches, SALES_SEARCH_CAP, uuidList } from './customer-matches';
import { toQuoteRow } from './quote-dto';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;
type Filter = z.output<typeof ListQuoteViewInput>;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Aliased, since the lapsing rule Home counts by is written over `q`. */
const q = alias(schema.quotes, 'q');

const SORT_KEYS: SortKeys<QuoteViewOrder> = {
  runs_out: { expr: q.validUntil, type: 'timestamptz', nullable: false },
  newest: { expr: q.createdAt, type: 'timestamptz', nullable: false },
};

function orderOf(input: Pick<Filter, 'view' | 'order'>) {
  const open = input.view !== 'accepted' && input.view !== 'all';
  const column = input.order ?? (open ? 'runs_out' : 'newest');
  return keysetOrder(SORT_KEYS, q.id, undefined, {
    column,
    direction: column === 'runs_out' ? 'asc' : 'desc',
  });
}

const iso = (at: Date) => sql`${at.toISOString()}::timestamptz`;

/** What each view holds, over the alias `q`; the list and the counts read the same lines. */
function viewWhere(view: QuoteView, now: Date): SQL {
  switch (view) {
    case 'follow_up': {
      const since = new Date(now.getTime() - WORKSHOP_DEFAULTS.quote.validityDays * DAY_MS);
      // The first line bounds the rows by their own columns, before any look-up of the second kind.
      return sql`(q.state in ('draft', 'sent', 'expired') and q.valid_until >= ${iso(since)}
        and q.valid_until <= ${iso(new Date(now.getTime() + QUOTE_EXPIRY_NOTICE_MS))}
        and ((${quoteLapsingWhere(now)})
          or (q.valid_until < ${iso(now)}
              and exists (select 1 from opportunities o
                           where o.id = q.opportunity_id and o.state = 'open'
                             and o.archived_at is null)
              and not exists (select 1 from quotes newer
                               where newer.opportunity_id = q.opportunity_id
                                 and (newer.created_at, newer.id) > (q.created_at, q.id)))))`;
    }
    case 'not_sent':
      return sql`(q.state = 'draft' and q.valid_until >= ${iso(now)})`;
    case 'waiting':
      return sql`(q.state = 'sent' and q.valid_until >= ${iso(now)})`;
    case 'accepted':
      return sql`(q.state = 'accepted')`;
    case 'all':
      return sql`true`;
  }
}

/**
 * `customerReadIn()` over `q` as a value looked up by key for each quote: written as a join, the
 * planner joins every customer of the company with every quote (1.7 s at 20,000).
 */
const customerOpens = sql`(select true from account_entities ae
  where ae.account_id = q.account_id and ae.entity_id = q.entity_id)`;

/** What a typed search found: the customers, and the quotes by their number. */
export interface SalesMatches {
  accounts: readonly string[];
  numbers: readonly string[];
}

async function quoteMatches(ctx: Ctx, text: string): Promise<SalesMatches> {
  const accounts = await customerMatches(ctx, text);
  const numbers = (await ctx.tx.execute(
    sql`select id from app.quote_search_ids(${text}, ${SALES_SEARCH_CAP}) as found(id)`,
  )) as unknown as { id: string }[];
  return { accounts, numbers: numbers.map((n) => n.id) };
}

/** The filters every view shares: the companies, the maker and the search. */
function filtersWhere(
  ctx: Pick<Ctx, 'entityIds'>,
  input: Filter,
  matches: SalesMatches | null,
): SQL {
  if (input.entityId !== undefined && !ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const companies = input.entityId === undefined ? ctx.entityIds : [input.entityId];
  // A quote whose customer the caller no longer reads (its lead was put away) does not open, so it
  // is neither listed nor counted.
  const terms = [sql`q.entity_id = any(${`{${companies.join(',')}}`}::int[])`, customerOpens];
  if (input.madeBy !== undefined) terms.push(sql`q.created_by = ${input.madeBy}::uuid`);
  if (matches !== null) {
    terms.push(sql`(q.account_id = any(${uuidList(matches.accounts)})
                    or q.id = any(${uuidList(matches.numbers)}))`);
  }
  return sql.join(terms, sql` and `);
}

/**
 * The query of one page of a view, unexecuted, so its plan can be read
 * (`tests/spike/quotes-explain.ts`). A quote is read with its lead (RLS). The names and the lines are
 * looked up by key for the rows of the page alone, after the limit, so the quotes lead the plan.
 */
export function quoteViewQuery(ctx: Ctx, input: Filter, matches: SalesMatches | null, now: Date) {
  const order = orderOf(input);
  return ctx.tx
    .select({
      id: q.id,
      entityId: q.entityId,
      quoteNo: q.quoteNo,
      opportunityId: q.opportunityId,
      accountId: q.accountId,
      customerName: sql<string>`(select a.name from accounts a where a.id = q.account_id)`,
      state: q.state,
      grandTotal: q.grandTotal,
      validUntil: q.validUntil,
      createdAt: q.createdAt,
      sentAt: q.sentAt,
      madeByName: sql<
        string | null
      >`(select p.display_name from principals p where p.id = q.created_by)`,
      items: sql<{ first: string | null; lines: number }>`(
        select jsonb_build_object('first', (array_agg(l.description order by l.position))[1],
                                  'lines', count(*))
          from quote_lines l where l.quote_id = q.id)`,
      sortValue: sortText(order),
    })
    .from(q)
    .where(
      and(
        filtersWhere(ctx, input, matches),
        viewWhere(input.view, now),
        afterCursor(order, input.cursor),
      ),
    )
    .orderBy(...orderTerms(order))
    .limit(input.limit + 1);
}

/** The counts of the five views under the same filters, in one pass over the caller's quotes. */
export function quoteViewCountsQuery(
  ctx: Pick<Ctx, 'entityIds'>,
  input: Filter,
  matches: SalesMatches | null,
  now: Date,
): SQL {
  const counts = QUOTE_VIEWS.map(
    (view) => sql`count(*) filter (where ${viewWhere(view, now)})::int as ${sql.identifier(view)}`,
  );
  return sql`select ${sql.join(counts, sql`, `)} from quotes q where ${filtersWhere(ctx, input, matches)}`;
}

/** One request context's page after the cursor and, with the first page, its counts. */
async function readView(ctx: Ctx, input: Filter, now: Date) {
  checkPerson(ctx.principal, 'sales.quote.views');
  checkPermission(ctx.principal, 'crm.lead.read', 'own');
  const matches = input.q === undefined ? null : await quoteMatches(ctx, input.q);
  const rows = await quoteViewQuery(ctx, input, matches, now);
  const [counts] =
    input.cursor === undefined
      ? ((await ctx.tx.execute(
          quoteViewCountsQuery(ctx, input, matches, now),
        )) as unknown as QuoteViewCountsDto[])
      : [];
  return {
    rows: rows
      .slice(0, input.limit)
      .map((row) => ({ row, place: { value: row.sortValue, id: row.id } })),
    more: rows.length > input.limit,
    counts: counts ?? null,
    capped:
      matches !== null &&
      (matches.accounts.length >= SALES_SEARCH_CAP || matches.numbers.length >= SALES_SEARCH_CAP),
  };
}

/**
 * The quotes of a view for `/quotes`: by default the ones that need a follow-up, soonest to run out
 * first. A team reader's page of several companies is read company by company
 * (`readAcrossCompanies()`), its counts added and its rows merged.
 */
export async function listQuoteView(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<QuoteViewPageDto> {
  const input = parseQueryInput(ListQuoteViewInput, rawInput, 'sales.quote.views');
  const parts = await readAcrossCompanies(
    principal,
    ['crm.lead.read'],
    input.entityId,
    read,
    (ctx) => readView(ctx, input, now),
  );
  const order = orderOf(input);
  const { rows, more } = mergeParts(order, parts, input.limit);
  return QuoteViewPageDto.parse({
    items: rows.map(({ row }) =>
      QuoteViewRowDto.parse({
        ...toQuoteRow(row, now),
        firstItem: row.items.first,
        moreItems: Math.max(row.items.lines - 1, 0),
        madeByName: row.madeByName,
        sentAt: row.sentAt?.toISOString() ?? null,
      }),
    ),
    nextCursor: nextCursor(order, more, rows.at(-1)?.place),
    searchCapped: parts.some((p) => p.capped),
    counts:
      input.cursor === undefined
        ? addCounts(
            QUOTE_VIEWS,
            parts.map((p) => p.counts),
          )
        : null,
  });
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
