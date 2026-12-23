import {
  AgentRoleKeySchema,
  CONCIERGE_ACTION_TYPES,
  DomainError,
  hasGrant,
  IdSchema,
  INBOX_COUNT_LIMIT,
  InboxItemDto,
  ORCHESTRATOR_ACTION_TYPES,
  ListInboxInput,
  type InboxCountDto,
  type InboxPageDto,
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
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { crewNames, projectCardFacts } from './orchestrator-cards';
import { repliesOfEndedVisits } from './visit-replies';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** The Agent Inbox is a person's: an agent never reads one (SECURITY §3.3). */
function checkInbox(ctx: Ctx): void {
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

/**
 * AG2: the alert of a late step is never for the owner it is about (the run file's point 8), so
 * an alert suggestion about a project the caller runs is left out of their inbox.
 */
export function notOwnAlert(ctx: Ctx): SQL {
  const i = schema.inboxItems;
  return sql`not (${i.subjectType} = 'project' and exists (
    select 1 from agent_actions oa join projects op on op.id::text = oa.input_json ->> 'projectId'
     where oa.id = ${i.agentActionId} and oa.action_type = ${ORCHESTRATOR_ACTION_TYPES.sla}
       and op.owner_id = ${ctx.principal.id}::uuid))`;
}

const InboxCursor = z.object({ t: z.string().max(40), id: IdSchema }).strict();
const PG_TIME = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/;

/**
 * The caller's open inbox items in the request's companies, newest first, keyset on
 * `(created_at, id)`: their own, their team's at team scope, the company's at company scope
 * (`inbox_items_read`). A suggestion shows its agent, its action type, what it does that a person
 * cannot change (who the work is for, its kind) and the fields a person may change under Needs
 * approval; and the customer's name when the caller reads the lead.
 */
export async function listInbox(ctx: Ctx, rawInput: unknown): Promise<InboxPageDto> {
  const input = parseQueryInput(ListInboxInput, rawInput, 'agents.inbox.list');
  checkInbox(ctx);
  const after = input.cursor === undefined ? undefined : decodeCursor(InboxCursor, input.cursor);
  if (after !== undefined && !PG_TIME.test(after.t)) {
    throw new DomainError('validation_failed', 'cursor is not valid', { cursor: input.cursor });
  }
  const i = schema.inboxItems;
  const a = schema.agentActions;
  const o = schema.opportunities;
  const acc = schema.accounts;
  const subjectAccount = alias(schema.accounts, 'subject_account');
  const rows = await ctx.tx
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
        notOwnAlert(ctx),
        input.subjectId === undefined ? undefined : eq(i.subjectId, input.subjectId),
        input.agent === undefined ? undefined : eq(a.agent, input.agent),
        after === undefined
          ? undefined
          : sql`(${i.createdAt}, ${i.id}) < (${after.t}::text::timestamptz, ${after.id}::uuid)`,
      ),
    )
    .orderBy(desc(i.createdAt), desc(i.id))
    .limit(input.limit + 1);
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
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
    typed.flatMap(({ type, proposed }) =>
      (type?.summary ?? [])
        .filter((f) => f.kind === 'person')
        .map((f) => proposed[f.name])
        .filter((v): v is string => typeof v === 'string' && IdSchema.safeParse(v).success),
    ),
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
  return {
    items: typed.map(({ row: r, type, proposed }) => {
      return InboxItemDto.parse({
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
        summary: type === undefined ? [] : summaryFields(type, proposed, names),
        // Shown on every card; only a Needs approval card offers to change them.
        fields: type === undefined ? [] : editableFields(type, proposed),
        segment: r.item.segment,
        note: r.item.note,
        consentChannel: r.item.consentChannel,
        createdAt: r.item.createdAt.toISOString(),
      });
    }),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor({ t: last.createdText, id: last.item.id })
        : null,
  };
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

/** How many open items the caller has, counted up to `INBOX_COUNT_LIMIT`, for the top bar. */
export async function countInbox(ctx: Ctx): Promise<InboxCountDto> {
  checkInbox(ctx);
  const i = schema.inboxItems;
  const open = ctx.tx
    .select({ one: sql`1` })
    .from(i)
    .where(
      and(
        eq(i.state, 'open'),
        inArray(i.entityId, [...ctx.entityIds]),
        inboxScope(ctx),
        notOwnAlert(ctx),
      ),
    )
    .limit(INBOX_COUNT_LIMIT)
    .as('open_items');
  const [row] = await ctx.tx.select({ open: sql<number>`count(*)::int` }).from(open);
  return { open: row?.open ?? 0 };
}
