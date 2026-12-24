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
import { and, asc, count, eq, inArray, isNull } from 'drizzle-orm';
import { checkPermission, checkPerson } from '../../command/run-command';
import type { CompanyRead } from '../across-companies';
import { parseQueryInput } from '../parse-input';
import { lastContactsOf } from './customer-work';
import { comesFirst, loadPairCard, openPairPlaces } from './duplicates';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * One pair on its page (vs-customers point 14): its card, what else tells the two apart, its place
 * among the open pairs the reader's list shows and the one that follows. A pair the reader may not
 * see is missing, as for the commands; one that was answered meanwhile is shown with its answer.
 */
export async function loadDuplicatePairAcross(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown,
): Promise<DuplicatePairDto> {
  const input = parseQueryInput(LoadDuplicatePairInput, rawInput, 'crm.duplicates.pair');
  checkPerson(principal, 'the duplicate screens');
  checkPermission(principal, 'crm.lead.merge', 'team');
  const { entityId, candidateId } = input;
  const found = principal.entityIds.includes(entityId)
    ? await loadPairCard(principal, read, input)
    : undefined;
  if (found === undefined) {
    throw new DomainError('not_found', `duplicate candidate ${candidateId} is not visible`, {
      reason: 'duplicate_missing',
    });
  }
  const { card, place, scope } = found;
  const factsOf = await read(scope, (ctx) => sideFacts(ctx, entityId, [card.first, card.second]));
  const open = await openPairPlaces(principal, read);
  const others = open.filter((pair) => pair.place.id !== candidateId);
  const next = others.find((pair) => comesFirst(place, pair.place)) ?? others.at(0);
  const at = open.findIndex((pair) => pair.place.id === candidateId);
  return DuplicatePairDto.parse({
    pair: card,
    facts: { first: factsOf(card.first), second: factsOf(card.second) },
    place: at === -1 ? null : { number: at + 1, of: open.length },
    next: next === undefined ? null : { entityId: next.entityId, candidateId: next.place.id },
  });
}

/**
 * Who looks after each side's customer, the last contact and the papers: in the pair's company, or
 * for a customer who is not with it, in the first company the reader sees them in.
 */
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
  const relationships = await ctx.tx
    .select({ accountId: ae.accountId, entityId: ae.entityId, ownerName: pr.displayName })
    .from(ae)
    .leftJoin(pr, eq(pr.id, ae.ownerId))
    .where(and(inArray(ae.accountId, accounts), inArray(ae.entityId, [...ctx.entityIds])))
    .orderBy(asc(ae.entityId));
  const contacts = await lastContactsOf(ctx, accounts);
  const papers = hasGrant(ctx.principal.permissions, 'documents.read', 'own')
    ? await ctx.tx
        .select({ accountId: doc.accountId, entityId: doc.entityId, n: count() })
        .from(doc)
        .where(and(inArray(doc.accountId, accounts), isNull(doc.unfiledAt)))
        .groupBy(doc.accountId, doc.entityId)
    : null;
  return ({ accountId }) => {
    const theirs = relationships.filter((r) => r.accountId === accountId);
    const here = theirs.find((r) => r.entityId === entityId) ?? theirs.at(0);
    const company = here?.entityId ?? entityId;
    return {
      lookedAfterBy: here?.ownerName ?? null,
      lastContactAt: contacts.get(`${accountId}:${String(company)}`)?.at ?? null,
      papers:
        papers === null
          ? null
          : (papers.find((p) => p.accountId === accountId && p.entityId === company)?.n ?? 0),
    };
  };
}
