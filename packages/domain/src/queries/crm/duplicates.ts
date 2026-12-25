import {
  AccountDuplicatesDto,
  CustomerMergeMovedDto,
  CustomerMergePreviewDto,
  DomainError,
  DuplicatePageDto,
  DuplicateRowDto,
  hasGrant,
  ListAccountDuplicatesInput,
  ListDuplicatesInput,
  PreviewCustomerMergeInput,
  type DuplicateSideDto,
  type PermissionKey,
  type Principal,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { checkPermission, isAgent } from '../../command/run-command';
import {
  companyScope,
  readAcrossCompanies,
  readsTeamsApart,
  type CompanyRead,
} from '../across-companies';
import { mergeParts, type MergeOrder, type RowPlace } from '../keyset-sort';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;
type CandidateRow = typeof schema.duplicateCandidates.$inferSelect;

/**
 * The duplicate screens (PRD CRM-03, docs/03-roadmap-appendix/phase1.md §7.4): `/duplicates` for a team lead
 * and above, and the cards on Account 360. Everything is read under the caller's own policies: a
 * candidate shows only to someone who sees both of its customers, or both of its leads. A pair
 * whose customer or lead was merged away (archived) is left out. Phones show their last four
 * digits only. For people only: an agent reads no customer's details (SECURITY §3.3).
 */

function checkPerson(ctx: Ctx): void {
  if (isAgent(ctx.principal) || ctx.principal.kind !== 'user') {
    throw new DomainError('forbidden', 'the duplicate screens are for people');
  }
}

const Cursor = z.object({ c: z.number().int(), t: z.string().max(40), id: z.uuid() }).strict();

const PG_TIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?[+-]\d{2}(:\d{2})?$/;

/** What a card and its two sides are read under. */
const CARD_READ: readonly PermissionKey[] = ['crm.account.read', 'crm.lead.read'];

/** The order of the cards: the surest first, then the newest (`duplicate_candidates_open_idx`). */
const CARD_ORDER: MergeOrder = {
  key: { type: 'integer', nullable: false },
  direction: 'desc',
  then: ['timestamptz'],
};

/** One candidate with its place in the order. */
interface ListedCandidate {
  place: RowPlace;
  row: CandidateRow;
}

const listed = ({ row, createdText }: { row: CandidateRow; createdText: string }) => ({
  place: { value: String(row.confidence), id: row.id, then: [createdText] },
  row,
});

/** Neither side of the pair was merged away. */
function bothLive(): SQL {
  const d = schema.duplicateCandidates;
  return sql`not exists (select 1 from ${schema.accounts} a
                          where a.id in (${d.accountId}, ${d.otherAccountId})
                            and a.archived_at is not null)
         and not exists (select 1 from ${schema.opportunities} o
                          where o.id in (${d.opportunityId}, ${d.otherOpportunityId})
                            and o.archived_at is not null)`;
}

/** The leads the lead candidates of a page name. */
async function leadsOf(ctx: Ctx, rows: readonly CandidateRow[]) {
  const o = schema.opportunities;
  const leadIds = rows.flatMap((r) =>
    r.kind === 'lead' && r.opportunityId !== null && r.otherOpportunityId !== null
      ? [r.opportunityId, r.otherOpportunityId]
      : [],
  );
  if (leadIds.length === 0) return [];
  return ctx.tx
    .select({
      id: o.id,
      accountId: o.accountId,
      state: o.state,
      pipelineName: schema.pipelines.name,
      stageName: schema.pipelineStages.name,
      ownerName: schema.principals.displayName,
    })
    .from(o)
    .innerJoin(schema.pipelines, eq(schema.pipelines.id, o.pipelineId))
    .innerJoin(schema.pipelineStages, eq(schema.pipelineStages.id, o.stageId))
    .leftJoin(schema.principals, eq(schema.principals.id, o.ownerId))
    .where(inArray(o.id, leadIds));
}

type CandidateLead = Awaited<ReturnType<typeof leadsOf>>[number];

/** The customers a page's candidates name, by themselves or through their leads. */
const customersOf = (rows: readonly CandidateRow[], leads: readonly CandidateLead[]): string[] => [
  ...new Set([
    ...rows.flatMap((r) =>
      r.kind === 'customer' && r.accountId !== null && r.otherAccountId !== null
        ? [r.accountId, r.otherAccountId]
        : [],
    ),
    ...leads.map((l) => l.accountId),
  ]),
];

/** What the sides of the cards say about some customers, read under the caller's policies. */
async function customerFacts(ctx: Ctx, accountIds: readonly string[]) {
  const a = schema.accounts;
  const ac = schema.accountContacts;
  const ph = schema.contactPhones;
  const cs = schema.customerSites;
  const ae = schema.accountEntities;
  const o = schema.opportunities;
  const q = schema.quotes;
  const so = schema.salesOrders;
  const by = schema.principals;
  const ids = [...accountIds];
  const [accounts, phones, villages, relationships, leadCounts, quoteCounts, orderCounts] =
    ids.length === 0
      ? [[], [], [], [], [], [], []]
      : await Promise.all([
          ctx.tx
            .select({
              id: a.id,
              name: a.name,
              type: a.type,
              addedAt: a.createdAt,
              addedByName: sql<
                string | null
              >`case when ${by.kind} = 'user' then ${by.displayName} end`,
            })
            .from(a)
            .leftJoin(by, eq(by.id, a.createdBy))
            .where(inArray(a.id, ids)),
          ctx.tx
            .select({ accountId: ac.accountId, e164: ph.e164 })
            .from(ac)
            .innerJoin(ph, and(eq(ph.contactId, ac.contactId), eq(ph.isPrimary, true)))
            .where(and(inArray(ac.accountId, ids), eq(ac.role, 'owner'))),
          ctx.tx
            .selectDistinctOn([cs.accountId], { accountId: cs.accountId, village: cs.village })
            .from(cs)
            .where(and(inArray(cs.accountId, ids), isNull(cs.archivedAt), isNotNull(cs.village)))
            .orderBy(cs.accountId, asc(cs.createdAt)),
          ctx.tx
            .select({ accountId: ae.accountId, entityId: ae.entityId, ownerId: ae.ownerId })
            .from(ae)
            .where(inArray(ae.accountId, ids))
            .orderBy(asc(ae.entityId)),
          // What each customer holds: its leads, quotes and orders the caller may read.
          ctx.tx
            .select({ accountId: o.accountId, n: count() })
            .from(o)
            .where(and(inArray(o.accountId, ids), isNull(o.archivedAt)))
            .groupBy(o.accountId),
          ctx.tx
            .select({ accountId: q.accountId, n: count() })
            .from(q)
            .where(inArray(q.accountId, ids))
            .groupBy(q.accountId),
          ctx.tx
            .select({ accountId: so.accountId, n: count() })
            .from(so)
            .where(inArray(so.accountId, ids))
            .groupBy(so.accountId),
        ]);
  return { accounts, phones, villages, relationships, leadCounts, quoteCounts, orderCounts };
}

type CustomerFacts = Awaited<ReturnType<typeof customerFacts>>;

/**
 * The facts of one read, or of one read per company put together: a customer reads the same in each
 * company, and a relationship, a lead, a quote and an order each belong to one, so the companies'
 * counts add up and a shared customer names both.
 */
function joinFacts(parts: readonly CustomerFacts[]): CustomerFacts {
  return {
    accounts: parts.flatMap((p) => p.accounts),
    phones: parts.flatMap((p) => p.phones),
    villages: parts.flatMap((p) => p.villages),
    relationships: parts.flatMap((p) => p.relationships),
    leadCounts: parts.flatMap((p) => p.leadCounts),
    quoteCounts: parts.flatMap((p) => p.quoteCounts),
    orderCounts: parts.flatMap((p) => p.orderCounts),
  };
}

/**
 * Each candidate as its card shows it, its two sides from what was read of them; one with a side
 * the caller may not read is left out. `apart` is the team reader of several companies, whose
 * merge of a pair another company shares is a manager's work (`managersMerge()`).
 */
function cardsOf(
  rows: readonly CandidateRow[],
  leads: readonly CandidateLead[],
  facts: CustomerFacts,
  apart?: Principal,
): DuplicateRowDto[] {
  const leadById = new Map(leads.map((l) => [l.id, l]));
  const accountById = new Map(facts.accounts.map((x) => [x.id, x]));
  const phoneOf = new Map(facts.phones.map((x) => [x.accountId, x.e164]));
  const villageOf = new Map(facts.villages.map((x) => [x.accountId, x.village]));
  const countOf = (counts: readonly { accountId: string; n: number }[], accountId: string) =>
    counts.reduce((sum, x) => (x.accountId === accountId ? sum + x.n : sum), 0);

  const side = (accountId: string, leadId: string | null): DuplicateSideDto | undefined => {
    const account = accountById.get(accountId);
    if (account === undefined) return undefined;
    const lead = leadId === null ? undefined : leadById.get(leadId);
    const phone = phoneOf.get(accountId);
    return {
      accountId,
      accountName: account.name,
      accountType: account.type as DuplicateSideDto['accountType'],
      phoneLast4: phone === undefined ? null : phone.slice(-4),
      village: villageOf.get(accountId) ?? null,
      entityIds: facts.relationships
        .filter((r) => r.accountId === accountId)
        .map((r) => r.entityId),
      addedAt: account.addedAt.toISOString(),
      addedByName: account.addedByName,
      holds: {
        leads: countOf(facts.leadCounts, accountId),
        quotes: countOf(facts.quoteCounts, accountId),
        orders: countOf(facts.orderCounts, accountId),
      },
      opportunityId: lead?.id ?? null,
      pipelineName: lead?.pipelineName ?? null,
      stageName: lead?.stageName ?? null,
      opportunityState: (lead?.state ?? null) as DuplicateSideDto['opportunityState'],
      ownerName: lead?.ownerName ?? null,
    };
  };

  return rows.flatMap((r) => {
    let first: DuplicateSideDto | undefined;
    let second: DuplicateSideDto | undefined;
    if (r.kind === 'customer' && r.accountId !== null && r.otherAccountId !== null) {
      first = side(r.accountId, null);
      second = side(r.otherAccountId, null);
    } else if (r.opportunityId !== null && r.otherOpportunityId !== null) {
      const l1 = leadById.get(r.opportunityId);
      const l2 = leadById.get(r.otherOpportunityId);
      first = l1 === undefined ? undefined : side(l1.accountId, l1.id);
      second = l2 === undefined ? undefined : side(l2.accountId, l2.id);
    }
    if (first === undefined || second === undefined) return [];
    return [
      DuplicateRowDto.parse({
        id: r.id,
        entityId: r.entityId,
        kind: r.kind,
        reason: r.reason,
        signals: r.signalsJson,
        confidence: r.confidence,
        state: r.state,
        createdAt: r.createdAt.toISOString(),
        first,
        second,
        mergeByManager:
          apart !== undefined &&
          r.kind === 'customer' &&
          managersMerge(
            apart,
            r.entityId,
            [first.accountId, second.accountId],
            facts.relationships,
          ),
      }),
    ];
  });
}

/** The two sides of each candidate as its card shows them, read in the one request. */
async function withSides(ctx: Ctx, rows: readonly CandidateRow[]): Promise<DuplicateRowDto[]> {
  if (rows.length === 0) return [];
  const leads = await leadsOf(ctx, rows);
  return cardsOf(rows, leads, await customerFacts(ctx, customersOf(rows, leads)));
}

/**
 * The same for a team reader of several companies: the leads come with their candidates, each read
 * in its company, and what the cards say of the customers is read in every company and put
 * together, so a card says what the companies say one by one.
 */
async function withSidesAcross(
  principal: Principal,
  read: CompanyRead,
  rows: readonly CandidateRow[],
  leads: readonly CandidateLead[],
): Promise<DuplicateRowDto[]> {
  if (rows.length === 0) return [];
  const accountIds = customersOf(rows, leads);
  const facts = await readAcrossCompanies(principal, CARD_READ, undefined, read, (ctx) =>
    customerFacts(ctx, accountIds),
  );
  return cardsOf(rows, leads, joinFacts(facts), principal);
}

/** A customer's relationship with a company, as far as a merge asks about it. */
interface Relationship {
  accountId: string;
  entityId: number;
  ownerId: string | null;
}

/** Whether both customers are only with the company of the card, as far as the caller reads. */
const onlyWith = (entityId: number, relationships: readonly Relationship[]): boolean =>
  relationships.every((r) => r.entityId === entityId);

/**
 * Whether merging the pair is a General Manager's or an Executive's work for a team reader of
 * several companies: one customer is with another company than the card's, so the merge runs with
 * every company, where the reader holds no team, and not every relationship is their own.
 */
function managersMerge(
  principal: Principal,
  entityId: number,
  accountIds: readonly string[],
  relationships: readonly Relationship[],
): boolean {
  const theirs = relationships.filter((r) => accountIds.includes(r.accountId));
  return !onlyWith(entityId, theirs) && theirs.some((r) => r.ownerId !== principal.id);
}

/**
 * `/duplicates`: the open candidates of the request's companies the caller sees, surest first and
 * then newest, keyset-paginated by `(confidence, created_at, id)` off `duplicate_candidates_open_idx`.
 * Needs `crm.lead.merge` (a team lead and above).
 */
export async function listDuplicates(ctx: Ctx, rawInput: unknown = {}): Promise<DuplicatePageDto> {
  const input = parseQueryInput(ListDuplicatesInput, rawInput, 'crm.duplicates.list');
  const { rows, more } = await openCandidates(ctx, input);
  return DuplicatePageDto.parse({
    items: await withSides(
      ctx,
      rows.map((r) => r.row),
    ),
    nextCursor: cardCursor(more, rows.at(-1)),
  });
}

/**
 * The list of a whole request (`/duplicates`): for a team reader of several companies, the cards
 * each company shows them (`readAcrossCompanies()`) and those of the whole request, a pair of their
 * own customers with one in each company, each card once.
 */
export async function listDuplicatesAcross(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown = {},
): Promise<DuplicatePageDto> {
  if (!readsTeamsApart(principal, CARD_READ)) {
    return read({}, (ctx) => listDuplicates(ctx, rawInput));
  }
  const input = parseQueryInput(ListDuplicatesInput, rawInput, 'crm.duplicates.list');
  const parts = await readPairs(principal, read, async (ctx) => {
    const page = await openCandidates(ctx, input);
    const leads = await leadsOf(
      ctx,
      page.rows.map((r) => r.row),
    );
    return { ...page, leads };
  });
  const { rows, more } = mergeParts(CARD_ORDER, parts, input.limit);
  return DuplicatePageDto.parse({
    items: await withSidesAcross(
      principal,
      read,
      rows.map((r) => r.row),
      parts.flatMap((p) => p.leads),
    ),
    nextCursor: cardCursor(more, rows.at(-1)),
  });
}

function cardCursor(more: boolean, last: ListedCandidate | undefined): string | null {
  return more && last !== undefined
    ? encodeCursor({ c: last.row.confidence, t: last.place.then?.[0], id: last.row.id })
    : null;
}

/**
 * Reads pairs for a whole request: one read, or for a team reader of several companies one of each
 * company and then one of the whole request, which alone shows a pair of their own customers with
 * one in each company. The parts share pairs, so the caller counts each id once.
 */
export async function readPairs<T>(
  principal: Principal,
  read: CompanyRead,
  fn: (ctx: Ctx) => Promise<T>,
): Promise<T[]> {
  const parts = await readAcrossCompanies(principal, CARD_READ, undefined, read, fn);
  // After the companies, so a page never holds more connections than there are companies.
  return readsTeamsApart(principal, CARD_READ) ? [...parts, await read({}, fn)] : parts;
}

/**
 * One pair in its company as its card shows it, open or answered, with its place in the order of
 * the list and the scope it is read in; undefined when the reader sees none.
 */
export async function loadPairCard(
  principal: Principal,
  read: CompanyRead,
  pair: { entityId: number; candidateId: string },
): Promise<
  { card: DuplicateRowDto; place: RowPlace; scope: { entityIds?: readonly number[] } } | undefined
> {
  const d = schema.duplicateCandidates;
  const find = async (ctx: Ctx) => {
    checkPerson(ctx);
    checkPermission(ctx.principal, 'crm.lead.merge', 'team');
    const found = await ctx.tx
      .select({ row: d, createdText: sql<string>`${d.createdAt}::text` })
      .from(d)
      .where(and(eq(d.id, pair.candidateId), eq(d.entityId, pair.entityId)))
      .limit(1);
    const rows = found.map((x) => x.row);
    const leads = await leadsOf(ctx, rows);
    const apart = readsTeamsApart(principal, CARD_READ);
    return {
      found: found.map(listed).at(0),
      leads,
      cards: apart ? [] : await withSides(ctx, rows),
    };
  };
  const narrowed = companyScope(principal, CARD_READ, pair.entityId);
  for (const scope of narrowed.entityIds === undefined ? [{}] : [narrowed, {}]) {
    const { found, leads, cards } = await read(scope, find);
    if (found === undefined) continue;
    const [card] =
      narrowed.entityIds === undefined
        ? cards
        : await withSidesAcross(principal, read, [found.row], leads);
    if (card !== undefined) return { card, place: found.place, scope };
  }
  return undefined;
}

/** The open pairs of the request's companies that the reader sees. */
const openPairs = (ctx: Ctx): SQL | undefined => {
  const d = schema.duplicateCandidates;
  return and(eq(d.state, 'open'), inArray(d.entityId, [...ctx.entityIds]), bothLive());
};

/** The query of every open pair's place in one request context, so its plan can be read. */
export function openPairPlacesQuery(ctx: Ctx) {
  const d = schema.duplicateCandidates;
  return ctx.tx
    .select({
      id: d.id,
      entityId: d.entityId,
      confidence: d.confidence,
      createdText: sql<string>`${d.createdAt}::text`,
    })
    .from(d)
    .where(openPairs(ctx))
    .orderBy(desc(d.confidence), desc(d.createdAt), desc(d.id));
}

/** Every open pair a reader's list shows, in its order, each once: its place and its company. */
export async function openPairPlaces(
  principal: Principal,
  read: CompanyRead,
): Promise<{ place: RowPlace; entityId: number }[]> {
  const parts = await readPairs(principal, read, async (ctx) => {
    checkPerson(ctx);
    checkPermission(ctx.principal, 'crm.lead.merge', 'team');
    const rows = await openPairPlacesQuery(ctx);
    return {
      rows: rows.map((r) => ({
        place: { value: String(r.confidence), id: r.id, then: [r.createdText] },
        entityId: r.entityId,
      })),
      more: false,
    };
  });
  return mergeParts(CARD_ORDER, parts, Number.MAX_SAFE_INTEGER).rows;
}

/** Whether the first place comes before the second in the list's order. */
export const comesFirst = (a: RowPlace, b: RowPlace): boolean =>
  mergeParts(CARD_ORDER, [{ rows: [{ place: a }, { place: b }], more: false }], 1).rows[0]?.place
    .id === a.id;

/** One request context's page of open candidates after the cursor, in order. */
async function openCandidates(
  ctx: Ctx,
  input: z.output<typeof ListDuplicatesInput>,
): Promise<{ rows: ListedCandidate[]; more: boolean }> {
  checkPerson(ctx);
  checkPermission(ctx.principal, 'crm.lead.merge', 'team');
  const after = input.cursor === undefined ? undefined : decodeCursor(Cursor, input.cursor);
  if (after !== undefined && !PG_TIME.test(after.t)) {
    throw new DomainError('validation_failed', 'cursor is not valid', { cursor: input.cursor });
  }
  const d = schema.duplicateCandidates;
  const rows = await ctx.tx
    .select({ row: d, createdText: sql<string>`${d.createdAt}::text` })
    .from(d)
    .where(
      and(
        openPairs(ctx),
        input.kind === undefined ? undefined : eq(d.kind, input.kind),
        after === undefined
          ? undefined
          : sql`(${d.confidence}, ${d.createdAt}, ${d.id}) < (${after.c}::smallint, ${after.t}::text::timestamptz, ${after.id}::uuid)`,
      ),
    )
    .orderBy(desc(d.confidence), desc(d.createdAt), desc(d.id))
    .limit(input.limit + 1);
  return { rows: rows.slice(0, input.limit).map(listed), more: rows.length > input.limit };
}

/**
 * The duplicate cards of Account 360: the open candidates of the company that name the customer or
 * one of its leads there, and the merges into the customer that can still be undone. Anyone who
 * reads the customer sees the cards they may see; merging, undoing and dismissing need
 * `crm.lead.merge`.
 */
export async function listAccountDuplicates(
  ctx: Ctx,
  rawInput: unknown,
): Promise<AccountDuplicatesDto> {
  const input = parseQueryInput(ListAccountDuplicatesInput, rawInput, 'crm.duplicates.account');
  const { candidates, merges } = await accountCards(ctx, input);
  const rows = candidates.rows.map((c) => c.row);
  return AccountDuplicatesDto.parse({
    candidates: await withSides(ctx, rows),
    merges: merges.rows.map((m) => m.item),
    canMerge: mayMerge(ctx.principal),
  });
}

/**
 * The cards of one customer for a whole request: for a team reader of several companies, those the
 * company shows them and those of the whole request (a pair of their own customers with one in each
 * company), each once.
 */
export async function listAccountDuplicatesAcross(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown,
): Promise<AccountDuplicatesDto> {
  if (!readsTeamsApart(principal, CARD_READ)) {
    return read({}, (ctx) => listAccountDuplicates(ctx, rawInput));
  }
  const input = parseQueryInput(ListAccountDuplicatesInput, rawInput, 'crm.duplicates.account');
  const cards = async (ctx: Ctx) => {
    const page = await accountCards(ctx, input);
    const leads = await leadsOf(
      ctx,
      page.candidates.rows.map((c) => c.row),
    );
    return { ...page, leads };
  };
  const parts = await Promise.all([read({ entityIds: [input.entityId] }, cards), read({}, cards)]);
  const candidates = mergeParts(
    CARD_ORDER,
    parts.map((p) => p.candidates),
    ACCOUNT_CARDS,
  );
  return AccountDuplicatesDto.parse({
    candidates: await withSidesAcross(
      principal,
      read,
      candidates.rows.map((c) => c.row),
      parts.flatMap((p) => p.leads),
    ),
    merges: mergeParts(
      MERGE_ORDER,
      parts.map((p) => p.merges),
      ACCOUNT_CARDS,
    ).rows.map((m) => m.item),
    canMerge: mayMerge(principal),
  });
}

/** The most cards, and the most merges to undo, one customer's page shows. */
const ACCOUNT_CARDS = 20;

/** The merges of a customer's page: the newest first. */
const MERGE_ORDER: MergeOrder = {
  key: { type: 'timestamptz', nullable: false },
  direction: 'desc',
};

/** Whether the reader may join customers at all: the pair decides whether they may join these two. */
export const mayMerge = (principal: Principal): boolean =>
  hasGrant(principal.permissions, 'crm.lead.merge', 'team') &&
  hasGrant(principal.permissions, 'crm.account.write', 'own');

/** One request context's open candidates that name the customer, and the merges into it. */
async function accountCards(ctx: Ctx, input: z.output<typeof ListAccountDuplicatesInput>) {
  checkPerson(ctx);
  if (!hasGrant(ctx.principal.permissions, 'crm.account.read', 'own')) {
    checkPermission(ctx.principal, 'crm.lead.read', 'own');
  }
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const d = schema.duplicateCandidates;
  const o = schema.opportunities;
  // The open candidates naming the customer, or one of its leads in the company: one indexed
  // lookup per column that can name it (`duplicate_candidates_account_idx`, `_other_account_idx`,
  // `_lead_pair_unique`, `_other_opportunity_idx`), so the read stays a few index probes however
  // many decided candidates the company keeps. A lead pair of the customer is named twice; the
  // `in` reads it once.
  const naming = sql`(
    select c.id from ${d} c
     where c.kind = 'customer' and c.account_id = ${input.accountId}::uuid
       and c.entity_id = ${input.entityId}::smallint and c.state = 'open'
    union all
    select c.id from ${d} c
     where c.kind = 'customer' and c.other_account_id = ${input.accountId}::uuid
       and c.entity_id = ${input.entityId}::smallint and c.state = 'open'
    union all
    select c.id from ${o} l join ${d} c on c.kind = 'lead' and c.opportunity_id = l.id
     where l.account_id = ${input.accountId}::uuid and l.entity_id = ${input.entityId}::smallint
       and c.entity_id = ${input.entityId}::smallint and c.state = 'open'
    union all
    select c.id from ${o} l join ${d} c on c.kind = 'lead' and c.other_opportunity_id = l.id
     where l.account_id = ${input.accountId}::uuid and l.entity_id = ${input.entityId}::smallint
       and c.entity_id = ${input.entityId}::smallint and c.state = 'open'
  )`;
  const m = schema.customerMerges;
  const merged = schema.accounts;
  const keptSide = alias(schema.accounts, 'kept_side');
  const [candidates, merges] = await Promise.all([
    ctx.tx
      .select({ row: d, createdText: sql<string>`${d.createdAt}::text` })
      .from(d)
      .where(
        and(
          eq(d.entityId, input.entityId),
          eq(d.state, 'open'),
          sql`${d.id} in ${naming}`,
          bothLive(),
        ),
      )
      .orderBy(desc(d.confidence), desc(d.createdAt), desc(d.id))
      .limit(ACCOUNT_CARDS),
    ctx.tx
      .select({
        id: m.id,
        entityId: m.entityId,
        mergedAccountId: m.mergedAccountId,
        // The name an erasure removed is empty: the card then names no one.
        mergedAccountName: sql<string | null>`nullif(${merged.name}, '')`,
        erased: sql<boolean>`coalesce(${merged.erasureReachedAt}, ${merged.anonymisedAt},
          ${keptSide.erasureReachedAt}, ${keptSide.anonymisedAt}) is not null`,
        moved: m.movedJson,
        mergedAt: m.createdAt,
        mergedText: sql<string>`${m.createdAt}::text`,
      })
      .from(m)
      .leftJoin(merged, eq(merged.id, m.mergedAccountId))
      .leftJoin(keptSide, eq(keptSide.id, m.keptAccountId))
      .where(and(eq(m.keptAccountId, input.accountId), isNull(m.undoneAt)))
      .orderBy(desc(m.createdAt), desc(m.id))
      .limit(ACCOUNT_CARDS),
  ]);
  return {
    candidates: { rows: candidates.map(listed), more: false },
    merges: {
      rows: merges.map((x) => ({
        place: { value: x.mergedText, id: x.id },
        item: {
          id: x.id,
          entityId: x.entityId,
          mergedAccountId: x.mergedAccountId,
          mergedAccountName: x.mergedAccountName,
          undoable: !x.erased,
          moved: countsOf(x.moved),
          mergedAt: x.mergedAt.toISOString(),
        },
      })),
      more: false,
    },
  };
}

/** How many of each kind a merge moved, from its record; a list it cannot read counts none. */
function countsOf(value: unknown): CustomerMergeMovedDto {
  const record = typeof value === 'object' && value !== null ? value : {};
  const count = (key: string) => {
    const list = (record as Record<string, unknown>)[key];
    return Array.isArray(list) ? list.length : 0;
  };
  return CustomerMergeMovedDto.parse({
    contacts: count('contacts'),
    sites: count('sites'),
    relationships: count('relationships'),
    leads: count('leads'),
    tasks: count('tasks'),
    tags: count('tags'),
    consents: count('consents'),
    activities: count('activities'),
    orders: count('allOrders'),
    payments: count('payments'),
    loans: count('loans'),
    projects: count('projects'),
    documents: count('documents'),
    identityDocuments: count('identityDocuments'),
    products: count('serials'),
    claims: count('warrantyClaims'),
  });
}

/**
 * What folding `mergedAccountId` into `keptAccountId` would move, counted under the caller's own
 * policies, for the merge dialog to show before anyone confirms. The merge itself is refused when
 * a relationship or a lead it would move lies outside the caller's scope; a project, a paper or a
 * product moves whether or not the caller may read it, and is counted only for one who may, so the
 * dialog says whose numbers these are. An archived lead moves too, but no card counts it, so it is
 * counted apart.
 */
export async function countMergeMoves(
  ctx: Ctx,
  rawInput: unknown,
): Promise<CustomerMergePreviewDto> {
  const input = parseQueryInput(PreviewCustomerMergeInput, rawInput, 'crm.duplicates.preview');
  checkPerson(ctx);
  checkPermission(ctx.principal, 'crm.lead.merge', 'team');
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const kept = input.keptAccountId;
  const from = input.mergedAccountId;
  const [row] = (await ctx.tx.execute(sql`
    with moving_contacts as (
      select ac.contact_id from account_contacts ac
       where ac.account_id = ${from}::uuid
         and not exists (select 1 from account_contacts k
                          where k.account_id = ${kept}::uuid and k.contact_id = ac.contact_id))
    select
      (select count(*) from moving_contacts)::int as contacts,
      (select count(*) from customer_sites cs where cs.account_id = ${from}::uuid)::int as sites,
      (select count(*) from account_entities ae
        where ae.account_id = ${from}::uuid
          and not exists (select 1 from account_entities k
                           where k.account_id = ${kept}::uuid and k.entity_id = ae.entity_id))::int
        as relationships,
      (select count(*) from opportunities o
        where o.account_id = ${from}::uuid and o.archived_at is null)::int as leads,
      (select count(*) from opportunities o
        where o.account_id = ${from}::uuid and o.archived_at is not null)::int as "archivedLeads",
      (select count(*) from tasks t where t.account_id = ${from}::uuid)::int as tasks,
      (select count(*) from opportunity_tags ot where ot.account_id = ${from}::uuid)::int as tags,
      (select count(*) from consents c
        where c.contact_id in (select contact_id from moving_contacts))::int as consents,
      (select count(*) from quotes q where q.account_id = ${from}::uuid)::int as quotes,
      (select count(*) from sales_orders so where so.account_id = ${from}::uuid)::int as orders,
      (select count(*) from projects p where p.account_id = ${from}::uuid)::int as projects,
      (select count(*) from documents d where d.account_id = ${from}::uuid)::int as documents,
      (select count(*) from serials s where s.account_id = ${from}::uuid)::int as products,
      (select count(*) from warranty_claims w where w.account_id = ${from}::uuid)::int as claims,
      (select count(*) from activities a where a.account_id = ${from}::uuid)::int as activities
  `)) as unknown as Record<string, number>[];
  return CustomerMergePreviewDto.parse(row ?? {});
}

/** Where a change to a pair runs. */
export interface PairScope {
  scope: { entityIds?: readonly number[] };
  /** The caller is a team reader of several companies, so the scope was worked out from the pair. */
  apart: boolean;
  /** Merging the pair is a General Manager's or an Executive's work (`managersMerge()`). */
  byManager: boolean;
}

/** What the pair's changes are allowed under: any of these held for a team makes the scope matter. */
const PAIR_WRITE: readonly PermissionKey[] = [
  ...CARD_READ,
  'crm.lead.merge',
  'crm.account.write',
  'crm.lead.write',
];

/**
 * The scope of a change to a pair of customers: the merge, what it would move, and its undo
 * (`mergeId`, when the pair is that merge's). A team belongs to one company, so the whole request of
 * a team reader of several carries none, and a teammate's customers could not be merged in it. When
 * both customers are only with the company of the card, as far as the reader sees in each company,
 * the change runs narrowed to it, with their team there; otherwise in the whole request, as
 * everyone else's does, since it must see each company of both. The merge definers decide in either,
 * so the scope adds no right.
 */
export async function customerPairScope(
  principal: Principal,
  read: CompanyRead,
  pair: { entityId: number } & ({ accountIds: readonly string[] } | { mergeId: string }),
): Promise<PairScope> {
  if (!principal.entityIds.includes(pair.entityId) || !readsTeamsApart(principal, PAIR_WRITE)) {
    return { scope: {}, apart: false, byManager: false };
  }
  const ae = schema.accountEntities;
  const m = schema.customerMerges;
  let accountIds = 'accountIds' in pair ? [...pair.accountIds] : [];
  if ('mergeId' in pair) {
    const inCompany = async (ctx: Ctx) =>
      ctx.tx
        .select({ kept: m.keptAccountId, merged: m.mergedAccountId })
        .from(m)
        .where(and(eq(m.id, pair.mergeId), eq(m.entityId, pair.entityId)));
    const [merge] = await read({ entityIds: [pair.entityId] }, inCompany);
    if (merge === undefined) return { scope: {}, apart: true, byManager: false };
    accountIds = [merge.kept, merge.merged];
  }
  const parts = await readAcrossCompanies(principal, PAIR_WRITE, undefined, read, (ctx) =>
    ctx.tx
      .select({ accountId: ae.accountId, entityId: ae.entityId, ownerId: ae.ownerId })
      .from(ae)
      .where(inArray(ae.accountId, accountIds)),
  );
  const relationships = parts.flat();
  return onlyWith(pair.entityId, relationships)
    ? { scope: { entityIds: [pair.entityId] }, apart: true, byManager: false }
    : {
        scope: {},
        apart: true,
        byManager: managersMerge(principal, pair.entityId, accountIds, relationships),
      };
}

/** The scope of a merge of two leads, which are always one company's: narrowed to it alike. */
export function leadPairScope(principal: Principal, entityId: number): PairScope['scope'] {
  return companyScope(principal, PAIR_WRITE, entityId);
}

/**
 * The scope a card is dismissed in: narrowed to its company for a team reader of several, where
 * they see the card there, and the whole request for a card only that shows (a pair of their own
 * customers with one in each company) and for everyone else.
 */
export async function dismissScope(
  principal: Principal,
  read: CompanyRead,
  card: { entityId: number; candidateId: string },
): Promise<PairScope['scope']> {
  if (!principal.entityIds.includes(card.entityId) || !readsTeamsApart(principal, PAIR_WRITE)) {
    return {};
  }
  const d = schema.duplicateCandidates;
  const [seen] = await read({ entityIds: [card.entityId] }, (ctx) =>
    ctx.tx.select({ id: d.id }).from(d).where(eq(d.id, card.candidateId)),
  );
  return seen === undefined ? {} : { entityIds: [card.entityId] };
}
