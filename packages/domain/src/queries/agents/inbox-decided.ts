import {
  IdSchema,
  INBOX_DECIDED_DAYS,
  INBOX_OUTCOMES,
  InboxDecidedItemDto,
  ListInboxDecidedInput,
  PgTimeTextSchema,
  type InboxDecidedPageDto,
  type Principal,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, desc, eq, gte, inArray, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { istDayStart } from '../../numbering/financial-year';
import { readAcrossCompanies, type CompanyRead } from '../across-companies';
import { mergeParts, type RowPlace } from '../keyset-sort';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { customersOf } from '../projects/list-projects';
import { checkInbox, INBOX_ORDER, inboxGrants, inboxScope } from './inbox';
import { decidable } from './inbox-rights';
import { inboxGroup } from './inbox-waiting';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const DAY_MS = 86_400_000;
/** The states of a suggestion that somebody decided; work passed on is `completed` instead. */
const DECIDED = INBOX_OUTCOMES.filter((outcome) => outcome !== 'completed');
const DecidedCursor = z.object({ t: PgTimeTextSchema, id: IdSchema }).strict();

/** The list's statement: one page and one row more, after the cursor's row, since `from`. */
export function inboxDecidedQuery(
  ctx: Ctx,
  from: Date,
  limit: number,
  after?: z.infer<typeof DecidedCursor>,
) {
  const i = schema.inboxItems;
  const a = schema.agentActions;
  const o = schema.opportunities;
  const p = schema.projects;
  const by = schema.principals;
  const leadCustomer = alias(schema.accounts, 'lead_customer');
  const customer = alias(schema.accounts, 'customer');
  return ctx.tx
    .select({
      id: i.id,
      entityId: i.entityId,
      group: inboxGroup,
      agent: a.agent,
      outcome: sql<string>`case when ${i.kind} = 'routed_work' then 'completed' else ${a.state} end`,
      edited: sql<boolean>`coalesce(${a.edited}, false)`,
      subjectType: i.subjectType,
      subjectId: i.subjectId,
      subjectName: sql<string | null>`coalesce(${leadCustomer.name}, ${customer.name})`,
      accountId: sql<string | null>`coalesce(${leadCustomer.id}, ${customer.id})`,
      projectNo: p.projectNo,
      decidedBy: i.doneBy,
      decidedByName: by.displayName,
      decidedAt: i.doneAt,
      doneText: sql<string>`${i.doneAt}::text`,
    })
    .from(i)
    .leftJoin(a, and(eq(a.id, i.agentActionId), eq(a.entityId, i.entityId)))
    .leftJoin(
      o,
      and(eq(i.subjectType, 'opportunity'), eq(o.id, i.subjectId), eq(o.entityId, i.entityId)),
    )
    .leftJoin(leadCustomer, eq(leadCustomer.id, o.accountId))
    .leftJoin(customer, and(eq(i.subjectType, 'account'), eq(customer.id, i.subjectId)))
    .leftJoin(
      p,
      and(eq(i.subjectType, 'project'), eq(p.id, i.subjectId), eq(p.entityId, i.entityId)),
    )
    .leftJoin(by, eq(by.id, i.doneBy))
    .where(
      and(
        eq(i.state, 'done'),
        // Closed with its suggestion still open, it was decided by nobody: one such row must not
        // take the list away from everyone.
        or(eq(i.kind, 'routed_work'), inArray(a.state, [...DECIDED])),
        gte(i.doneAt, from),
        inArray(i.entityId, [...ctx.entityIds]),
        inboxScope(ctx),
        // What they decided stays theirs to see: giving a lead away takes it out of their reach.
        or(eq(i.doneBy, ctx.principal.id), decidable(ctx)),
        after === undefined
          ? undefined
          : sql`(${i.doneAt}, ${i.id}) < (${after.t}::text::timestamptz, ${after.id}::uuid)`,
      ),
    )
    .orderBy(desc(i.doneAt), desc(i.id))
    .limit(limit + 1);
}

/**
 * What was decided on the Agent Inbox in the last `INBOX_DECIDED_DAYS` days (today in India and the
 * days before it), the latest first, keyset on `(done_at, id)`: of the items the caller's inbox
 * scope reaches in the request's companies, those that are theirs to decide by the list's own rule
 * (`decidable()`) and those they decided. The customer's name and the project's number only when
 * the caller reads them. No words of a message, a note or a proposal.
 */
export async function listInboxDecided(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<InboxDecidedPageDto> {
  const input = parseQueryInput(ListInboxDecidedInput, rawInput, 'agents.inbox.decided');
  return decidedPage(input, [await readDecided(ctx, input, now)]);
}

/**
 * The same page for a whole request (`/inbox`): a team reader's is read company by company
 * (`readAcrossCompanies()`), so it holds what was decided of their teams' items of each.
 */
export async function listInboxDecidedAcross(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<InboxDecidedPageDto> {
  const input = parseQueryInput(ListInboxDecidedInput, rawInput, 'agents.inbox.decided');
  return decidedPage(
    input,
    await readAcrossCompanies(principal, inboxGrants(), undefined, read, (ctx) =>
      readDecided(ctx, input, now),
    ),
  );
}

interface DecidedItems {
  rows: { place: RowPlace; item: InboxDecidedItemDto }[];
  more: boolean;
}

function decidedPage(
  input: ListInboxDecidedInput,
  parts: readonly DecidedItems[],
): InboxDecidedPageDto {
  const { rows, more } = mergeParts(INBOX_ORDER, parts, input.limit);
  const last = rows.at(-1)?.place;
  return {
    items: rows.map((r) => r.item),
    nextCursor: more && last !== undefined ? encodeCursor({ t: last.value, id: last.id }) : null,
  };
}

/** One request context's page of decided items after the cursor, in order. */
async function readDecided(
  ctx: Ctx,
  input: ListInboxDecidedInput,
  now: Date,
): Promise<DecidedItems> {
  checkInbox(ctx);
  const after = input.cursor === undefined ? undefined : decodeCursor(DecidedCursor, input.cursor);
  const from = new Date(istDayStart(now).getTime() - (INBOX_DECIDED_DAYS - 1) * DAY_MS);
  const rows = await inboxDecidedQuery(ctx, from, input.limit, after);
  // Whose project it is, by the project's own reads.
  const customers = await customersOf(
    ctx,
    rows.flatMap((r) => (r.projectNo === null ? [] : [r.subjectId])),
  );
  return {
    rows: rows.slice(0, input.limit).map((r) => ({
      place: { value: r.doneText, id: r.id },
      item: InboxDecidedItemDto.parse({
        id: r.id,
        entityId: r.entityId,
        group: r.group,
        agent: r.agent,
        outcome: r.outcome,
        edited: r.edited,
        subjectType: r.subjectType,
        subjectId: r.subjectId,
        subjectName: r.subjectName ?? customers.get(r.subjectId)?.accountName ?? null,
        accountId: r.accountId,
        projectNo: r.projectNo,
        decidedBy: r.decidedBy,
        decidedByName: r.decidedByName,
        decidedAt: r.decidedAt?.toISOString(),
      }),
    })),
    more: rows.length > input.limit,
  };
}
