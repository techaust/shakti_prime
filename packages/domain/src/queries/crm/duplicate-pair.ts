import {
  DomainError,
  DuplicatePairDto,
  hasGrant,
  LoadDuplicatePairInput,
  type DuplicateSideDto,
  type DuplicateSideFactsDto,
  type Principal,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import { checkPermission, checkPerson } from '../../command/run-command';
import { customerScope, readAcrossCompanies, type CompanyRead } from '../across-companies';
import { parseQueryInput } from '../parse-input';
import { lastContactsOf } from './customer-work';
import { bothLive, withSides } from './duplicates';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** The open pairs of the request's companies that the reader sees, as `/duplicates` lists them. */
const openPairs = (ctx: Ctx): SQL | undefined => {
  const d = schema.duplicateCandidates;
  return and(eq(d.state, 'open'), inArray(d.entityId, [...ctx.entityIds]), bothLive());
};

/** The query that counts the open pairs in one request context, so its plan can be read. */
export function openPairsCountQuery(ctx: Ctx) {
  return ctx.tx
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.duplicateCandidates)
    .where(openPairs(ctx));
}

/** How many open pairs of both kinds the list shows the reader: the figure on its view. */
export async function countOpenDuplicates(ctx: Ctx): Promise<number> {
  checkPermission(ctx.principal, 'crm.lead.merge', 'team');
  const [row] = await openPairsCountQuery(ctx);
  return row?.n ?? 0;
}

/** A pair's place in the list's order: the surest first, then the newest. */
interface Place {
  confidence: number;
  /** The time as Postgres text, microseconds kept. */
  at: string;
  id: string;
}

/**
 * One pair on its page (vs-customers point 14): its card, what else tells the two apart, its place
 * among the open pairs the reader sees and the one that follows. A pair the reader may not see is
 * missing, as for the commands; one that was answered meanwhile is shown with its answer. A team
 * reader's other pairs are read company by company, as their list is.
 */
export async function loadDuplicatePair(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown,
): Promise<DuplicatePairDto> {
  const { entityId, candidateId } = parseQueryInput(
    LoadDuplicatePairInput,
    rawInput,
    'crm.duplicates.pair',
  );
  checkPerson(principal, 'the duplicate screens');
  checkPermission(principal, 'crm.lead.merge', 'team');
  if (!principal.entityIds.includes(entityId)) throw pairMissing(candidateId);

  const { pair, facts, place } = await read(customerScope(principal, entityId), (ctx) =>
    readPair(ctx, entityId, candidateId),
  );
  const parts = await readAcrossCompanies(principal, ['crm.lead.read'], undefined, read, (ctx) =>
    pairsAround(ctx, place),
  );
  const sum = (of: 'open' | 'before') => parts.reduce((n, part) => n + part[of], 0);
  const first = (of: 'after' | 'first') =>
    parts
      .flatMap((part) => part[of] ?? [])
      .sort((a, b) => (surer(a, b) ? -1 : 1))
      .at(0);
  const next = first('after') ?? first('first');
  return DuplicatePairDto.parse({
    pair,
    facts,
    place: pair.state === 'open' ? { number: sum('before') + 1, of: sum('open') } : null,
    next: next === undefined ? null : { entityId: next.entityId, candidateId: next.id },
  });
}

const pairMissing = (candidateId: string) =>
  new DomainError('not_found', `duplicate candidate ${candidateId} is not visible`, {
    reason: 'duplicate_missing',
  });

async function readPair(ctx: Ctx, entityId: number, candidateId: string) {
  const d = schema.duplicateCandidates;
  const [found] = await ctx.tx
    .select({ row: d, at: sql<string>`${d.createdAt}::text` })
    .from(d)
    .where(and(eq(d.id, candidateId), eq(d.entityId, entityId)))
    .limit(1);
  const [pair] = found === undefined ? [] : await withSides(ctx, [found.row]);
  if (found === undefined || pair === undefined) throw pairMissing(candidateId);
  const facts = await sideFacts(ctx, entityId, [pair.first, pair.second]);
  return {
    pair,
    facts: { first: facts(pair.first), second: facts(pair.second) },
    place: { confidence: found.row.confidence, at: found.at, id: found.row.id },
  };
}

/** Who looks after each side's customer, the last contact and the papers, in the pair's company. */
async function sideFacts(
  ctx: Ctx,
  entityId: number,
  sides: readonly DuplicateSideDto[],
): Promise<(side: DuplicateSideDto) => DuplicateSideFactsDto> {
  const accounts = [...new Set(sides.map((side) => side.accountId))];
  const ae = schema.accountEntities;
  const pr = schema.principals;
  const doc = schema.documents;

  // One transaction answers one statement at a time, so these run in turn.
  const owners = await ctx.tx
    .select({ accountId: ae.accountId, name: pr.displayName })
    .from(ae)
    .innerJoin(pr, eq(pr.id, ae.ownerId))
    .where(and(inArray(ae.accountId, accounts), eq(ae.entityId, entityId)));
  const contacts = await lastContactsOf(ctx, accounts);
  const readsPapers = hasGrant(ctx.principal.permissions, 'documents.read', 'own');
  const papers = readsPapers
    ? await ctx.tx
        .select({ accountId: doc.accountId, n: sql<number>`count(*)::int` })
        .from(doc)
        .where(
          and(inArray(doc.accountId, accounts), eq(doc.entityId, entityId), isNull(doc.unfiledAt)),
        )
        .groupBy(doc.accountId)
    : [];
  return ({ accountId }) => ({
    lookedAfterBy: owners.find((o) => o.accountId === accountId)?.name ?? null,
    lastContactAt: contacts.get(`${accountId}:${String(entityId)}`)?.at ?? null,
    papers: readsPapers ? (papers.find((p) => p.accountId === accountId)?.n ?? 0) : null,
  });
}

interface OpenPair extends Place {
  entityId: number;
}

/** Whether `a` comes before `b` in the list. The times are text of one form and one time zone. */
function surer(a: Place, b: Place): boolean {
  if (a.confidence !== b.confidence) return a.confidence > b.confidence;
  return a.at !== b.at ? a.at > b.at : a.id > b.id;
}

/** How many open pairs there are and come before this place, the one after it and the first. */
async function pairsAround(
  ctx: Ctx,
  place: Place,
): Promise<{
  open: number;
  before: number;
  after: OpenPair | undefined;
  first: OpenPair | undefined;
}> {
  const d = schema.duplicateCandidates;
  const rows = await ctx.tx
    .select({
      id: d.id,
      entityId: d.entityId,
      confidence: d.confidence,
      at: sql<string>`${d.createdAt}::text`,
    })
    .from(d)
    .where(openPairs(ctx))
    .orderBy(sql`${d.confidence} desc, ${d.createdAt} desc, ${d.id} desc`);
  const others = rows.filter((row) => row.id !== place.id);
  return {
    open: rows.length,
    before: others.filter((row) => surer(row, place)).length,
    after: others.find((row) => surer(place, row)),
    first: others.at(0),
  };
}
