import {
  AgentRoleKeySchema,
  CONCIERGE_ACTION_TYPES,
  DomainError,
  hasGrant,
  IdSchema,
  INBOX_COUNT_LIMIT,
  InboxItemDto,
  ListInboxInput,
  type InboxAnsweredMessageDto,
  type InboxCountDto,
  type InboxPageDto,
  type PermissionKey,
  type Principal,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, desc, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import {
  AGENT_ACTION_TYPES,
  editableFields,
  summaryFields,
  templateLabelKey,
} from '../../ai/action-types';
import { checkPermission, isAgent } from '../../command/run-command';
import { readAcrossCompanies, type CompanyRead } from '../across-companies';
import { mergeParts, type MergeOrder, type RowPlace } from '../keyset-sort';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { inboxDetails } from './inbox-details';
import { decidable } from './inbox-rights';
import { crewNames, projectCardFacts } from './orchestrator-cards';
import { repliesOfEndedVisits } from './visit-replies';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** The Agent Inbox is a person's: an agent never reads one (SECURITY §3.3). */
export function checkInbox(ctx: Ctx): void {
  if (isAgent(ctx.principal)) {
    throw new DomainError('forbidden', 'the Agent Inbox is for people, not agents');
  }
  checkPermission(ctx.principal, 'agents.inbox.act', 'own');
}

/**
 * The rows the caller's inbox scope reaches, stated as the read policy states them, so the
 * planner can use the assignee and team indexes: own scope reads the caller's items, team scope
 * their team's as well, company scope every item of the company.
 */
export function inboxScope(ctx: Ctx): SQL | undefined {
  const i = schema.inboxItems;
  const perms = ctx.principal.permissions;
  if (hasGrant(perms, 'agents.inbox.act', 'entity')) return undefined;
  const mine = eq(i.assigneeId, ctx.principal.id);
  const team = ctx.principal.teamId;
  return hasGrant(perms, 'agents.inbox.act', 'team') && team !== undefined
    ? or(mine, eq(i.teamId, team))
    : mine;
}

const InboxCursor = z.object({ t: z.string().max(40), id: IdSchema }).strict();
const PG_TIME = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/;

/** The list's statement: one page and one row more, after the cursor's row. */
export function inboxPageQuery(
  ctx: Ctx,
  input: Omit<ListInboxInput, 'cursor'>,
  after: z.infer<typeof InboxCursor> | undefined,
) {
  const i = schema.inboxItems;
  const a = schema.agentActions;
  const o = schema.opportunities;
  const acc = schema.accounts;
  const subjectAccount = alias(schema.accounts, 'subject_account');
  return ctx.tx
    .select({
      item: i,
      agent: a.agent,
      actionType: a.actionType,
      autonomy: a.autonomy,
      refusalReason: a.refusalReason,
      input: a.inputJson,
      accountName: sql<string | null>`coalesce(${acc.name}, ${subjectAccount.name})`,
      accountId: sql<string | null>`coalesce(${acc.id}, ${subjectAccount.id})`,
      createdText: sql<string>`${i.createdAt}::text`,
    })
    .from(i)
    .leftJoin(a, and(eq(a.id, i.agentActionId), eq(a.entityId, i.entityId)))
    .leftJoin(
      o,
      and(eq(i.subjectType, 'opportunity'), eq(o.id, i.subjectId), eq(o.entityId, i.entityId)),
    )
    .leftJoin(acc, eq(acc.id, o.accountId))
    .leftJoin(subjectAccount, and(eq(i.subjectType, 'account'), eq(subjectAccount.id, i.subjectId)))
    .where(
      and(
        eq(i.state, 'open'),
        inArray(i.entityId, [...ctx.entityIds]),
        inboxScope(ctx),
        decidable(ctx),
        input.subjectId === undefined ? undefined : eq(i.subjectId, input.subjectId),
        input.agent === undefined ? undefined : eq(a.agent, input.agent),
        input.group === undefined
          ? undefined
          : input.group === 'routed_work'
            ? eq(i.kind, 'routed_work')
            : eq(a.actionType, input.group),
        input.entityId === undefined ? undefined : eq(i.entityId, input.entityId),
        input.itemId === undefined ? undefined : eq(i.id, input.itemId),
        after === undefined
          ? undefined
          : sql`(${i.createdAt}, ${i.id}) < (${after.t}::text::timestamptz, ${after.id}::uuid)`,
      ),
    )
    .orderBy(desc(i.createdAt), desc(i.id))
    .limit(input.limit + 1);
}

/**
 * The caller's open inbox items in the request's companies, newest first, keyset on
 * `(created_at, id)`: their own, their team's at team scope, the company's at company scope
 * (`inbox_items_read`), and of them only what the caller may decide (`decidable()`). A suggestion
 * shows its agent, its action type, what it does that a person cannot change (who the work is for,
 * its kind) and the fields a person may change under Needs approval; what it would do when neither
 * says it (`inboxDetails()`); and the customer's name when the caller reads the lead. Narrowed to one
 * kind, one company or one item, it is the same list.
 */
export async function listInbox(ctx: Ctx, rawInput: unknown): Promise<InboxPageDto> {
  const input = parseQueryInput(ListInboxInput, rawInput, 'agents.inbox.list');
  return inboxPage(input, [await readInbox(ctx, input)]);
}

/**
 * The inbox of a whole request (`/inbox`): a team reader's is read company by company
 * (`readAcrossCompanies()`), so it holds their teams' items of each.
 */
export async function listInboxAcross(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown,
): Promise<InboxPageDto> {
  const input = parseQueryInput(ListInboxInput, rawInput, 'agents.inbox.list');
  return inboxPage(
    input,
    await readAcrossCompanies(principal, inboxGrants(), undefined, read, (ctx) =>
      readInbox(ctx, input),
    ),
  );
}

/**
 * What an item is read under: the inbox's own grant, those of the work a suggestion proposes
 * (`decidable()`), and those of the customer and the chat its card names. The list, its counts and
 * what was decided go by the same ones.
 */
export const inboxGrants = (): readonly PermissionKey[] => [
  'agents.inbox.act',
  'crm.account.read',
  'crm.lead.read',
  // Who may give a lead to somebody has the work handed over about it.
  'crm.lead.assign',
  'crm.lead.write',
  ...Object.values(AGENT_ACTION_TYPES).flatMap((type) =>
    type.requirements.map((r) => r.permission),
  ),
];

/** Newest first; what was decided is merged in the same order. */
export const INBOX_ORDER: MergeOrder = {
  key: { type: 'timestamptz', nullable: false },
  direction: 'desc',
};

type InboxInput = z.output<typeof ListInboxInput>;

interface ListedItems {
  rows: { place: RowPlace; item: InboxItemDto }[];
  more: boolean;
}

function inboxPage(input: InboxInput, parts: readonly ListedItems[]): InboxPageDto {
  const { rows, more } = mergeParts(INBOX_ORDER, parts, input.limit);
  const last = rows.at(-1)?.place;
  return {
    items: rows.map((r) => r.item),
    nextCursor: more && last !== undefined ? encodeCursor({ t: last.value, id: last.id }) : null,
  };
}

/** One request context's page of open items after the cursor, in order. */
async function readInbox(ctx: Ctx, input: InboxInput): Promise<ListedItems> {
  checkInbox(ctx);
  const after = input.cursor === undefined ? undefined : decodeCursor(InboxCursor, input.cursor);
  if (after !== undefined && !PG_TIME.test(after.t)) {
    throw new DomainError('validation_failed', 'cursor is not valid', { cursor: input.cursor });
  }
  const rows = await inboxPageQuery(ctx, input, after);
  const page = rows.slice(0, input.limit);
  const typed = page.map((r) => ({
    row: r,
    type:
      r.actionType !== null && Object.hasOwn(AGENT_ACTION_TYPES, r.actionType)
        ? AGENT_ACTION_TYPES[r.actionType]
        : undefined,
    proposed: (r.input ?? {}) as Record<string, unknown>,
  }));
  const names = await peopleNames(
    ctx,
    typed.flatMap(({ row, type, proposed }) => [
      ...(row.item.kind === 'routed_work' && row.item.assigneeId !== null
        ? [row.item.assigneeId]
        : []),
      ...(type?.summary ?? [])
        .filter((f) => f.kind === 'person')
        .map((f) => proposed[f.name])
        .filter((v): v is string => typeof v === 'string' && IdSchema.safeParse(v).success),
    ]),
  );
  const templates = await templateLabels(
    ctx,
    typed.flatMap(({ type, proposed }) =>
      (type?.summary ?? [])
        .filter((f) => f.kind === 'template')
        .map((f) => ({ entityId: proposed.entityId, name: proposed[f.name] }))
        .filter(
          (t): t is { entityId: number; name: string } =>
            typeof t.entityId === 'number' && typeof t.name === 'string' && t.name.length <= 64,
        ),
    ),
  );
  for (const [key, label] of templates) names.set(key, label);
  // AG2: the crews a visit names, and the project facts of each suggestion about a project.
  const crews = await crewNames(
    ctx,
    typed.flatMap(({ type, proposed }) =>
      (type?.summary ?? [])
        .filter((f) => f.kind === 'crew')
        .map((f) => proposed[f.name])
        .filter((v): v is string => typeof v === 'string' && IdSchema.safeParse(v).success),
    ),
  );
  for (const [key, label] of crews) names.set(key, label);
  const details = await inboxDetails(
    ctx,
    typed.map(({ row, proposed }) => ({
      itemId: row.item.id,
      handedLead: row.item.kind === 'routed_work' && row.item.subjectType === 'opportunity',
      actionType: row.actionType,
      subjectId: row.item.subjectId,
      readsLead: row.accountId !== null,
      input: proposed,
    })),
  );
  const projects = await projectCardFacts(
    ctx,
    typed
      .filter(({ row }) => row.item.subjectType === 'project')
      .map(({ row, proposed }) => ({
        itemId: row.item.id,
        projectId: row.item.subjectId,
        actionType: row.actionType,
        input: proposed,
      })),
  );
  const visitEnded = await repliesOfEndedVisits(
    ctx.tx,
    page
      .filter((r) => r.actionType === CONCIERGE_ACTION_TYPES.reply)
      .map((r) => r.item.agentActionId),
  );
  const answered = await answeredMessages(
    ctx,
    typed
      .filter(({ row }) => row.actionType === CONCIERGE_ACTION_TYPES.reply)
      .map(({ row, proposed }) => ({
        item: row.item,
        threadId: proposed.threadId,
        readMessageId: proposed.readMessageId,
      })),
  );
  return {
    rows: typed.map(({ row: r, type, proposed }) => ({
      place: { value: r.createdText, id: r.item.id },
      item: InboxItemDto.parse({
        id: r.item.id,
        entityId: r.item.entityId,
        kind: r.item.kind,
        agent: r.agent === null ? null : AgentRoleKeySchema.parse(r.agent),
        actionType: r.actionType,
        autonomy: r.autonomy,
        subjectType: r.item.subjectType,
        subjectId: r.item.subjectId,
        subjectName: r.accountName,
        accountId: r.accountId,
        assigneeId: r.item.assigneeId,
        refusalReason: r.refusalReason,
        visitEnded: visitEnded.has(r.item.agentActionId ?? ''),
        project: projects.get(r.item.id) ?? null,
        answers: answered.get(r.item.id) ?? null,
        summary:
          type === undefined ? handedTo(r.item, names) : summaryFields(type, proposed, names),
        // Shown on every card; only a Needs approval card offers to change them.
        fields: type === undefined ? [] : editableFields(type, proposed),
        details: details.get(r.item.id),
        segment: r.item.segment,
        note: r.item.note,
        consentChannel: r.item.consentChannel,
        createdAt: r.item.createdAt.toISOString(),
      }),
    })),
    more: rows.length > input.limit,
  };
}

/** Whom work was handed to: whoever may give its lead to somebody reads it too. */
const handedTo = (
  item: { kind: string; assigneeId: string | null },
  names: ReadonlyMap<string, string>,
): InboxItemDto['summary'] =>
  item.kind !== 'routed_work' || item.assigneeId === null
    ? []
    : [
        {
          name: 'assigneeId',
          kind: 'person',
          value: item.assigneeId,
          label: names.get(item.assigneeId) ?? null,
        },
      ];

/** How long Meta goes on trying to deliver a message: one that comes late keeps when it was sent. */
const LATE_DELIVERY_DAYS = 7;

/**
 * The message each draft answers, and the time of the newest one the customer has sent since; the
 * spike reads its plan. A draft names the last message the assistant had read (`read`): each with a
 * higher id reached the chat after it. A draft without one (filed before it was kept) goes by the
 * moment it was filed. The chat is read first, once, so one the caller may not read has
 * none of its messages looked at.
 */
export function answeredMessagesSql(
  drafts: readonly { item: string; entity: number; thread: string; read: string | null }[],
): SQL {
  return sql`
    select w.item, t.id as thread, asked.body_masked as body, asked.created_at as sent_at,
           since.created_at as wrote_again_at
      from jsonb_to_recordset(${JSON.stringify(drafts)}::jsonb)
             as w(item uuid, entity smallint, thread uuid, read uuid)
      join inbox_items i on i.id = w.item
      join whatsapp_threads t on t.id = w.thread and t.entity_id = w.entity
      cross join lateral (
        select m.body_masked, m.created_at from whatsapp_messages m
         where m.thread_id = t.id and m.entity_id = t.entity_id
           and m.direction = 'inbound'
           and case when w.read is null then m.created_at <= i.created_at else m.id <= w.read end
         order by m.created_at desc, m.id desc limit 1) asked
      left join lateral (
        select m.created_at from whatsapp_messages m
         where m.thread_id = t.id and m.entity_id = t.entity_id
           and m.direction = 'inbound'
           and m.created_at > case when w.read is null then i.created_at
                                   else asked.created_at - ${`${String(LATE_DELIVERY_DAYS)} days`}::interval end
           and (w.read is null or m.id > w.read)
         order by m.created_at desc limit 1) since on true`;
}

/**
 * The customer's message each drafted reply of a page answers, by item: the newest inbound one on
 * its chat that the assistant had read, with when the customer last wrote since. Read under the
 * caller's own policies, so a chat they may not read shows neither; by the chat's
 * `(thread_id, created_at)` index, one row a draft.
 */
async function answeredMessages(
  ctx: Ctx,
  drafts: readonly {
    item: { id: string; entityId: number };
    threadId: unknown;
    readMessageId: unknown;
  }[],
): Promise<Map<string, InboxAnsweredMessageDto>> {
  const wanted = drafts.flatMap(({ item, threadId, readMessageId }) => {
    const thread = IdSchema.safeParse(threadId);
    const read = IdSchema.safeParse(readMessageId);
    return thread.success
      ? [
          {
            item: item.id,
            entity: item.entityId,
            thread: thread.data,
            read: read.data ?? null,
          },
        ]
      : [];
  });
  if (wanted.length === 0) return new Map();
  const rows = (await ctx.tx.execute(answeredMessagesSql(wanted))) as unknown as {
    item: string;
    thread: string;
    body: string | null;
    sent_at: Date | string;
    wrote_again_at: Date | string | null;
  }[];
  const time = (at: Date | string) => new Date(at).toISOString();
  return new Map(
    rows.map((r) => [
      r.item,
      {
        threadId: r.thread,
        body: r.body,
        sentAt: time(r.sent_at),
        wroteAgainAt: r.wrote_again_at === null ? null : time(r.wrote_again_at),
      },
    ]),
  );
}

/** The labels of the WhatsApp templates a page of suggestions names, by `templateLabelKey()`. */
async function templateLabels(
  ctx: Ctx,
  wanted: readonly { entityId: number; name: string }[],
): Promise<Map<string, string>> {
  if (wanted.length === 0) return new Map();
  const w = schema.whatsappTemplates;
  const rows = await ctx.tx
    .select({ entityId: w.entityId, name: w.name, label: w.label })
    .from(w)
    .where(
      and(
        inArray(w.entityId, [...new Set(wanted.map((t) => t.entityId))]),
        inArray(w.name, [...new Set(wanted.map((t) => t.name))]),
        eq(w.language, 'en'),
      ),
    );
  return new Map(rows.map((r) => [templateLabelKey(r.entityId, r.name), r.label]));
}

/** The names of the people a page of suggestions is for, by id. */
async function peopleNames(ctx: Ctx, ids: readonly string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const p = schema.principals;
  const rows = await ctx.tx
    .select({ id: p.id, name: p.displayName })
    .from(p)
    .where(inArray(p.id, unique));
  return new Map(rows.map((r) => [r.id, r.name]));
}

/** The count's statement (the spike `tests/spike/inbox-explain.ts` explains this same one). */
export function inboxCountQuery(ctx: Ctx) {
  const i = schema.inboxItems;
  const a = schema.agentActions;
  const open = ctx.tx
    .select({ one: sql`1` })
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
    .limit(INBOX_COUNT_LIMIT)
    .as('open_items');
  return ctx.tx.select({ open: sql<number>`count(*)::int` }).from(open);
}

/**
 * How many open items the caller may decide (`decidable()`), counted up to `INBOX_COUNT_LIMIT`,
 * for the top bar.
 */
export async function countInbox(ctx: Ctx): Promise<InboxCountDto> {
  checkInbox(ctx);
  const [row] = await inboxCountQuery(ctx);
  return { open: row?.open ?? 0 };
}

/** The same count for a whole request: a team reader's is the sum of their companies' counts. */
export async function countInboxAcross(
  principal: Principal,
  read: CompanyRead,
): Promise<InboxCountDto> {
  const counts = await readAcrossCompanies(principal, inboxGrants(), undefined, read, countInbox);
  return {
    open: Math.min(
      counts.reduce((sum, c) => sum + c.open, 0),
      INBOX_COUNT_LIMIT,
    ),
  };
}
