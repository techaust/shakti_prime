import {
  DomainError,
  ListTeamQueuesInput,
  UnownedLeadsDto,
  type CallingTeamDto,
  type Principal,
  type TeamQueueDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { readAcrossCompanies, type CompanyRead } from '../across-companies';
import { scopeFilter } from '../crm/list-leads';
import { parseQueryInput } from '../parse-input';
import { listTeamQueues } from './call-queue';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * Calling as a team lead opens it (`/calling`): the leads nobody has, and each caller's queue
 * (`listTeamQueues`), the person most behind first. A team lead of several companies is answered
 * company by company, each with the team they lead there (`readAcrossCompanies()`), so a person's
 * numbers are those of the queue the row opens.
 */
export async function loadCallingTeamAcross(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<CallingTeamDto> {
  const { entityId } = parseQueryInput(ListTeamQueuesInput, rawInput, 'calls.team.load');
  const parts = await readAcrossCompanies(
    principal,
    ['calls.log', 'crm.lead.read'],
    entityId,
    read,
    async (ctx) => ({
      people: await listTeamQueues(ctx, { entityId }, now),
      unowned: await countUnownedLeads(ctx, { entityId }),
    }),
  );
  return {
    asOf: now.toISOString(),
    unowned: parts.flatMap((p) => p.unowned).sort((a, b) => a.entityId - b.entityId),
    people: parts.flatMap((p) => p.people).sort(mostBehindFirst),
  };
}

/**
 * The most calls behind first, then the longest wait; where both are equal, those at work before
 * those away, then by name and company.
 */
function mostBehindFirst(a: TeamQueueDto, b: TeamQueueDto): number {
  const since = (row: TeamQueueDto) =>
    row.behindSince === null ? Number.POSITIVE_INFINITY : Date.parse(row.behindSince);
  const [x, y] = [since(a), since(b)];
  return (
    b.due + b.late - (a.due + a.late) ||
    (x === y ? 0 : x - y) ||
    Number(a.presence === 'away') - Number(b.presence === 'away') ||
    a.callerName.localeCompare(b.callerName, 'en') ||
    a.entityId - b.entityId
  );
}

/**
 * The open leads nobody looks after, of those the caller can see: how many in each company of the
 * request (or in one), and when the oldest came in. A company with none has no row.
 */
export async function countUnownedLeads(
  ctx: Ctx,
  input: { entityId?: number | undefined } = {},
): Promise<UnownedLeadsDto[]> {
  checkPermission(ctx.principal, 'crm.lead.read', 'own');
  if (input.entityId !== undefined && !ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const entityIds = input.entityId === undefined ? ctx.entityIds : [input.entityId];
  const rows = await unownedCountsQuery(ctx, entityIds);
  return rows.map(({ oldestAt, ...row }) =>
    UnownedLeadsDto.parse({ ...row, oldestAt: oldestAt.toISOString() }),
  );
}

/** The query `countUnownedLeads` runs, unexecuted, so the plan can be read. */
export function unownedCountsQuery(ctx: Ctx, entityIds: readonly number[]) {
  const o = schema.opportunities;
  return ctx.tx
    .select({
      entityId: o.entityId,
      leads: sql<number>`count(*)::int`,
      oldestAt: sql<Date>`min(${o.createdAt})`.mapWith(o.createdAt),
    })
    .from(o)
    .where(
      and(
        inArray(o.entityId, [...entityIds]),
        isNull(o.ownerId),
        eq(o.state, 'open'),
        isNull(o.archivedAt),
        scopeFilter(ctx),
      ),
    )
    .groupBy(o.entityId)
    .orderBy(o.entityId);
}
