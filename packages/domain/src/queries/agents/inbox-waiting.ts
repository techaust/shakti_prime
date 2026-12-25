import { InboxWaitingDto, type Principal } from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { readAcrossCompanies, type CompanyRead } from '../across-companies';
import { checkInbox, inboxGrants, inboxScope } from './inbox';
import { decidable } from './inbox-rights';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** What an item is grouped by: the suggestion's action type, or work a person passed on. */
export const inboxGroup = sql<string>`coalesce(${schema.agentActions.actionType}, 'routed_work')`;

/** The groups' statement (the spike `tests/spike/assistants-explain.ts` explains this same one). */
export function inboxWaitingQuery(ctx: Ctx) {
  const i = schema.inboxItems;
  const a = schema.agentActions;
  return ctx.tx
    .select({ entityId: i.entityId, group: inboxGroup, open: sql<number>`count(*)::int` })
    .from(i)
    .leftJoin(a, and(eq(a.id, i.agentActionId), eq(a.entityId, i.entityId)))
    .where(
      and(
        eq(i.state, 'open'),
        inArray(i.entityId, [...ctx.entityIds]),
        inboxScope(ctx),
        decidable(ctx),
      ),
    )
    .groupBy(i.entityId, inboxGroup)
    .orderBy(i.entityId, inboxGroup);
}

/**
 * How many open items the caller may decide, by company and kind: the inbox's groups, its filters
 * and, summed, its tab's count. The list's own rule (`inboxScope()`, `decidable()`), counted to the
 * end where the top bar's count stops at `INBOX_COUNT_LIMIT`.
 */
export async function countInboxWaiting(ctx: Ctx): Promise<InboxWaitingDto> {
  checkInbox(ctx);
  return InboxWaitingDto.parse({ groups: await inboxWaitingQuery(ctx) });
}

/** The same counts for a whole request: a team reader's are those of each of their companies. */
export async function countInboxWaitingAcross(
  principal: Principal,
  read: CompanyRead,
): Promise<InboxWaitingDto> {
  const parts = await readAcrossCompanies(
    principal,
    inboxGrants(),
    undefined,
    read,
    countInboxWaiting,
  );
  return { groups: parts.flatMap((p) => p.groups) };
}
