import {
  BoardKindsDto,
  BoardLeadDto,
  BoardStagePageDto,
  CountBoardKindsInput,
  DomainError,
  LeadBoardDto,
  ListBoardLeadsInput,
  ListBoardStageLeadsInput,
  OpportunityStateSchema,
  SegmentSchema,
  type BoardStageCursorDto,
  type OpportunityState,
  type Principal,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, desc, eq, inArray, isNull, lte, sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { readAcrossCompanies, type CompanyRead } from '../across-companies';
import { sizesOf, stageMovesOf } from './lead-facts';
import { coversLead } from './lead-parts';
import { leadSoldSql } from './lead-sold';
import { leadsAmong } from './lead-views';
import { leadWaits, waitingLeads } from './lead-waits';
import {
  afterCursor,
  keysetOrder,
  mergeParts,
  nextCursor,
  orderTerms,
  sortText,
  type KeysetOrder,
  type RowPlace,
  type SortKeys,
} from '../keyset-sort';
import { parseQueryInput } from '../parse-input';
import { scopeFilter } from './list-leads';
import { openLeadsByStage } from './open-leads';

type BoardContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * A board reads each stage newest change first by `(updated_at, id)`, the order of the leads
 * list, so its cursors take the same text form (`keyset-sort.ts`): rows changed in one
 * transaction share a timestamp to the microsecond, and the id keeps their order.
 */
const BOARD_SORT_KEYS: SortKeys<'updated'> = {
  updated: { expr: schema.opportunities.updatedAt, type: 'timestamptz', nullable: false },
};
const boardOrder = () =>
  keysetOrder(BOARD_SORT_KEYS, schema.opportunities.id, undefined, {
    column: 'updated',
    direction: 'desc',
  });

/** What one card is read from, and its place in the stage's order. */
interface CardRow {
  id: string;
  entityId: number;
  stageId: string;
  state: string;
  accountId: string;
  siteId: string | null;
  ownerId: string | null;
  teamId: string | null;
  stateChangedAt: Date;
  createdAt: Date;
  updatedAt: Date;
  sortValue: string | null;
}

/** What a board or one of its stages is asked for: `boardFilter` of the contracts. */
interface BoardFilter {
  entityId?: number | undefined;
  pipelineKey: string;
  states: OpportunityState[];
  ownerId?: string | undefined;
  q?: string | undefined;
}

interface BoardScope {
  pipelineId: string;
  entityIds: readonly number[];
  /** The conditions of the words and the person alone, for the count of each stage. */
  among: SQL | undefined;
  where: SQL | undefined;
  searchCapped: boolean;
}

/**
 * The leads a board shows: the permission, the company, the pipeline, the statuses, the person and
 * the words as one filter; undefined where the companies have no such pipeline. RLS decides the
 * rows; `scopeFilter` only lets the owner and team indexes serve an own or team reader (AUDIT M33).
 */
async function boardScope(ctx: BoardContext, input: BoardFilter): Promise<BoardScope | undefined> {
  checkPermission(ctx.principal, 'crm.lead.read', 'own');
  if (input.entityId !== undefined && !ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const entityIds = input.entityId === undefined ? [...ctx.entityIds] : [input.entityId];

  const p = schema.pipelines;
  const [pipeline] = await ctx.tx
    .select({ id: p.id, entityId: p.entityId })
    .from(p)
    .where(and(eq(p.key, input.pipelineKey), eq(p.isActive, true), isNull(p.archivedAt)))
    .limit(1);
  if (
    pipeline === undefined ||
    (pipeline.entityId !== null && !entityIds.includes(pipeline.entityId))
  ) {
    return undefined;
  }

  const o = schema.opportunities;
  const { where: among, searchCapped } = await leadsAmong(ctx, {
    ownerId: input.ownerId,
    q: input.q,
  });
  return {
    pipelineId: pipeline.id,
    entityIds,
    among,
    searchCapped,
    where: and(
      isNull(o.archivedAt),
      eq(o.pipelineId, pipeline.id),
      inArray(o.entityId, entityIds),
      inArray(o.state, input.states),
      scopeFilter(ctx),
      among,
    ),
  };
}

const pipelineMissing = (key: string) =>
  new DomainError('not_found', `pipeline ${key} is not visible`, {
    reason: 'lead_pipeline_missing',
  });

/** One card and its place in its stage; no card when the customer is hidden. */
interface PlacedCard {
  stageId: string;
  place: RowPlace;
  item: BoardLeadDto | undefined;
}

interface BoardPart {
  pipelineId: string;
  counts: ReadonlyMap<string, number>;
  cards: readonly PlacedCard[];
  /** The stages that hold more than the cards read. */
  more: ReadonlySet<string>;
  searchCapped: boolean;
}

/**
 * The leads board of one pipeline (docs/08-design-system.md §6): per stage, how many leads the caller can see
 * under the filter, the newest `limit` of them (`BOARD_PAGE_SIZE` unless asked) with only
 * what a card shows, and for each stage with more, the cursor its "Load more" continues from
 * (`listBoardStageLeads`). The cards are found on `opportunities` alone and their customers,
 * sites and owners fetched after for that bounded set (AUDIT M31).
 */
export async function listBoardLeads(
  ctx: BoardContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<LeadBoardDto> {
  const input = parseQueryInput(ListBoardLeadsInput, rawInput, 'crm.lead.board');
  return boardOf(input, [await readBoard(ctx, input, now)]);
}

/**
 * The board of a whole request (`/leads/board` under All companies): a team reader's is read
 * company by company, so it shows exactly what the boards of their companies show
 * (`readAcrossCompanies()`).
 */
export async function listBoardLeadsAcross(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<LeadBoardDto> {
  const input = parseQueryInput(ListBoardLeadsInput, rawInput, 'crm.lead.board');
  return boardOf(
    input,
    await readAcrossCompanies(principal, ['crm.lead.read'], input.entityId, read, (ctx) =>
      readBoard(ctx, input, now),
    ),
  );
}

/** The board made of one read, or of one read per company; a company without the pipeline has none. */
function boardOf(
  input: { pipelineKey: string; limit: number },
  parts: readonly (BoardPart | undefined)[],
): LeadBoardDto {
  const found = parts.filter((part) => part !== undefined);
  const [first] = found;
  if (first === undefined) throw pipelineMissing(input.pipelineKey);
  const order = boardOrder();
  const counts = new Map<string, number>();
  for (const [stageId, leads] of found.flatMap((part) => [...part.counts])) {
    counts.set(stageId, (counts.get(stageId) ?? 0) + leads);
  }
  const more: BoardStageCursorDto[] = [];
  const cards = [...new Set(found.flatMap((part) => part.cards.map((c) => c.stageId)))].flatMap(
    (stageId) => {
      const stage = mergeParts(
        order,
        found.map((part) => ({
          rows: part.cards.filter((card) => card.stageId === stageId),
          more: part.more.has(stageId),
        })),
        input.limit,
      );
      const cursor = nextCursor(order, stage.more, stage.rows.at(-1)?.place);
      if (cursor !== null) more.push({ stageId, cursor });
      return stage.rows;
    },
  );
  return LeadBoardDto.parse({
    pipelineId: first.pipelineId,
    counts: [...counts].map(([stageId, count]) => ({ stageId, count })),
    perStage: input.limit,
    items: mergeParts(order, [{ rows: cards, more: false }], cards.length).rows.flatMap(
      ({ item }) => (item === undefined ? [] : [item]),
    ),
    more,
    searchCapped: found.some((part) => part.searchCapped),
  });
}

/** One request context's board: the count of each stage and its first cards. */
async function readBoard(
  ctx: BoardContext,
  input: BoardFilter & { limit: number },
  now: Date,
): Promise<BoardPart | undefined> {
  const scope = await boardScope(ctx, input);
  if (scope === undefined) return undefined;
  const { pipelineId, entityIds, where, among, searchCapped } = scope;
  const o = schema.opportunities;
  const order = boardOrder();

  // Counted where Settings counts them, so the two cannot disagree. A company's stages are the
  // group's, so the board adds its companies up.
  const counts = new Map<string, number>();
  for (const { stageId, leads } of await openLeadsByStage(ctx, {
    pipelineIds: [pipelineId],
    entityIds,
    states: input.states,
    among,
  })) {
    counts.set(stageId, (counts.get(stageId) ?? 0) + leads);
  }

  // One row past the page in each stage says whether the stage has more.
  const ranked = ctx.tx
    .select({
      ...cardColumns(order),
      sortValue: sortText(order).as('sort_value'),
      rank: sql<number>`row_number() over (partition by ${o.stageId} order by ${o.updatedAt} desc, ${o.id} desc)`.as(
        'rank',
      ),
    })
    .from(o)
    .where(where)
    .as('ranked');
  const rows = await ctx.tx
    .select()
    .from(ranked)
    .where(lte(ranked.rank, input.limit + 1))
    .orderBy(desc(ranked.updatedAt), desc(ranked.id));

  return {
    pipelineId,
    counts,
    cards: await placed(
      ctx,
      rows.filter((r) => r.rank <= input.limit),
      now,
    ),
    more: new Set(rows.flatMap((r) => (r.rank > input.limit ? [r.stageId] : []))),
    searchCapped,
  };
}

/** What a card is read from (`CardRow`), of the leads found. */
const cardColumns = (order: KeysetOrder) => {
  const o = schema.opportunities;
  return {
    id: o.id,
    entityId: o.entityId,
    stageId: o.stageId,
    state: o.state,
    accountId: o.accountId,
    siteId: o.siteId,
    ownerId: o.ownerId,
    teamId: o.teamId,
    stateChangedAt: o.stateChangedAt,
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
    sortValue: sortText(order),
  };
};

/**
 * The next page of one stage (the column's "Load more"): the cards after the cursor the board or
 * the previous page gave, under the same filter and in the same order, and the cursor after them.
 * A cursor made for another order is refused as `validation_failed`.
 */
export async function listBoardStageLeads(
  ctx: BoardContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<BoardStagePageDto> {
  const input = parseQueryInput(ListBoardStageLeadsInput, rawInput, 'crm.lead.board');
  return stagePage(input, [await readStage(ctx, input, now)]);
}

/** One stage's next page for a whole request, as `listBoardLeadsAcross()` reads the board. */
export async function listBoardStageLeadsAcross(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<BoardStagePageDto> {
  const input = parseQueryInput(ListBoardStageLeadsInput, rawInput, 'crm.lead.board');
  return stagePage(
    input,
    await readAcrossCompanies(principal, ['crm.lead.read'], input.entityId, read, (ctx) =>
      readStage(ctx, input, now),
    ),
  );
}

function stagePage(
  input: { pipelineKey: string; stageId: string; limit: number },
  parts: readonly ({ rows: PlacedCard[]; more: boolean } | undefined)[],
): BoardStagePageDto {
  const found = parts.filter((part) => part !== undefined);
  if (found.length === 0) throw pipelineMissing(input.pipelineKey);
  const order = boardOrder();
  const { rows, more } = mergeParts(order, found, input.limit);
  return BoardStagePageDto.parse({
    stageId: input.stageId,
    items: rows.flatMap(({ item }) => (item === undefined ? [] : [item])),
    nextCursor: nextCursor(order, more, rows.at(-1)?.place),
  });
}

async function readStage(
  ctx: BoardContext,
  input: BoardFilter & { stageId: string; cursor: string; limit: number },
  now: Date,
): Promise<{ rows: PlacedCard[]; more: boolean } | undefined> {
  const scope = await boardScope(ctx, input);
  if (scope === undefined) return undefined;
  const o = schema.opportunities;
  const order = boardOrder();
  const rows = await ctx.tx
    .select(cardColumns(order))
    .from(o)
    .where(and(scope.where, eq(o.stageId, input.stageId), afterCursor(order, input.cursor)))
    .orderBy(...orderTerms(order))
    .limit(input.limit + 1);
  return {
    rows: await placed(ctx, rows.slice(0, input.limit), now),
    more: rows.length > input.limit,
  };
}

/**
 * The kinds of work a board can show, by name, with how many leads each holds under the filter:
 * the board's views (vs-customers point 10). Each count is the sum of what the board of that kind
 * counts in its stages. A team reader's companies are read one by one.
 */
export async function countBoardKindsAcross(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown = {},
): Promise<BoardKindsDto> {
  const input = parseQueryInput(CountBoardKindsInput, rawInput, 'crm.lead.board_kinds');
  const parts = await readAcrossCompanies(
    principal,
    ['crm.lead.read'],
    input.entityId,
    read,
    async (ctx) => {
      checkPermission(ctx.principal, 'crm.lead.read', 'own');
      const p = schema.pipelines;
      const pipelines = await ctx.tx
        .select({ id: p.id, key: p.key, name: p.name, segment: p.segment, entityId: p.entityId })
        .from(p)
        .where(and(eq(p.isActive, true), isNull(p.archivedAt)));
      const shown = pipelines.filter(
        (pipeline) =>
          pipeline.entityId === null ||
          (input.entityId === undefined
            ? ctx.entityIds.includes(pipeline.entityId)
            : pipeline.entityId === input.entityId),
      );
      const { where: among } = await leadsAmong(ctx, input);
      const leads = await openLeadsByStage(ctx, {
        pipelineIds: shown.map((pipeline) => pipeline.id),
        entityIds: input.entityId === undefined ? undefined : [input.entityId],
        states: input.states,
        among,
      });
      return shown.map(({ id, key, name, segment }) => ({
        key,
        name,
        segment: SegmentSchema.parse(segment),
        count: leads.reduce((sum, row) => sum + (row.pipelineId === id ? row.leads : 0), 0),
      }));
    },
  );
  const kinds = new Map<string, BoardKindsDto[number]>();
  for (const kind of parts.flat()) {
    const before = kinds.get(kind.key);
    kinds.set(kind.key, { ...kind, count: kind.count + (before?.count ?? 0) });
  }
  return BoardKindsDto.parse(
    [...kinds.values()].sort(
      (a, b) => a.name.localeCompare(b.name, 'en') || (a.key < b.key ? -1 : 1),
    ),
  );
}

/** The cards of the rows found, each with its place in its stage. */
async function placed(
  ctx: BoardContext,
  rows: readonly CardRow[],
  now: Date,
): Promise<PlacedCard[]> {
  const cards = await cardsOf(ctx, rows, now);
  return rows.map((r) => ({
    stageId: r.stageId,
    place: { value: r.sortValue, id: r.id },
    item: cards.get(r.id),
  }));
}

/** The cards of a bounded set of leads, with their customers, villages and owners' names. */
async function cardsOf(
  ctx: BoardContext,
  rows: readonly CardRow[],
  now: Date,
): Promise<ReadonlyMap<string, BoardLeadDto>> {
  if (rows.length === 0) return new Map();
  // One transaction answers one statement at a time, so these run in turn.
  const customers = await namesOf(
    ctx,
    rows.map((r) => r.accountId),
  );
  const villages = await villagesOf(
    ctx,
    rows.flatMap((r) => (r.siteId === null ? [] : [r.siteId])),
  );
  const owners = await ownersOf(
    ctx,
    rows.flatMap((r) => (r.ownerId === null ? [] : [r.ownerId])),
  );
  const leadIds = rows.map((r) => r.id);
  const stageMoves = await stageMovesOf(ctx, leadIds);
  const sizes = await sizesOf(ctx, leadIds);
  const sold = await soldOf(ctx, leadIds);
  const waits = await leadWaits(ctx, await waitingLeads(ctx, leadIds), now);
  // A lead's customer is always readable to whoever reads the lead (AUDIT M25); one that is not
  // is left out rather than shown half-empty, as the leads list does.
  return new Map(
    rows.flatMap((r) => {
      const customerName = customers.get(r.accountId);
      if (customerName === undefined) return [];
      const state = OpportunityStateSchema.parse(r.state);
      return [
        [
          r.id,
          BoardLeadDto.parse({
            id: r.id,
            entityId: r.entityId,
            stageId: r.stageId,
            state,
            accountId: r.accountId,
            customerName,
            village: r.siteId === null ? null : (villages.get(r.siteId) ?? null),
            ownerId: r.ownerId,
            ownerName: r.ownerId === null ? null : (owners.get(r.ownerId) ?? null),
            stateChangedAt: r.stateChangedAt.toISOString(),
            // No SLA rules exist yet (they arrive with the tele-calling queues in Phase 1).
            sla: null,
            stageSince: (stageMoves.get(r.id) ?? r.createdAt).toISOString(),
            size: sizes.get(r.id) ?? null,
            sold: sold.has(r.id),
            waitsFor: waits.get(r.id) ?? null,
            mayCall: (state === 'open' || state === 'nurture') && coversLead(ctx, 'calls.log', r),
            updatedAt: r.updatedAt.toISOString(),
          }),
        ] as const,
      ];
    }),
  );
}

/** The leads that can be marked as won, by the rule the win itself is held to (`leadSoldSql`). */
async function soldOf(ctx: BoardContext, ids: readonly string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const o = schema.opportunities;
  const rows = await ctx.tx
    .select({ id: o.id })
    .from(o)
    .where(and(inArray(o.id, [...ids]), leadSoldSql(o.id)));
  return new Set(rows.map((r) => r.id));
}

async function namesOf(ctx: BoardContext, ids: readonly string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const a = schema.accounts;
  const rows = await ctx.tx
    .select({ id: a.id, name: a.name })
    .from(a)
    .where(inArray(a.id, [...new Set(ids)]));
  return new Map(rows.map((r) => [r.id, r.name]));
}

async function villagesOf(
  ctx: BoardContext,
  ids: readonly string[],
): Promise<Map<string, string | null>> {
  if (ids.length === 0) return new Map();
  const cs = schema.customerSites;
  const rows = await ctx.tx
    .select({ id: cs.id, village: cs.village })
    .from(cs)
    .where(inArray(cs.id, [...new Set(ids)]));
  return new Map(rows.map((r) => [r.id, r.village]));
}

/** Owners by their display name; every signed-in person may read names (principals_read). */
async function ownersOf(ctx: BoardContext, ids: readonly string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const pr = schema.principals;
  const rows = await ctx.tx
    .select({ id: pr.id, name: pr.displayName })
    .from(pr)
    .where(inArray(pr.id, [...new Set(ids)]));
  return new Map(rows.map((r) => [r.id, r.name]));
}
