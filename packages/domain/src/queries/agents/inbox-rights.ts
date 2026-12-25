import { hasGrant, ORCHESTRATOR_ACTION_TYPES, SCOPES, type Principal } from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import { AGENT_ACTION_TYPES, type AgentActionType } from '../../ai/action-types';

type Ctx = Pick<RequestContext, 'principal'>;

/**
 * How far the caller's grants for a suggestion's work reach: every record of the company, their
 * team's, or only their own; undefined when they lack one, so the approval's guard would refuse.
 */
export type WorkReach = 'company' | 'team' | 'own';

/**
 * What the caller may do of an action type's work, read from the requirements the approval's guard
 * checks (the command's permission at its scope, and whatever else it asks): the narrowest of them.
 */
export function workReach(principal: Principal, type: AgentActionType): WorkReach | undefined {
  if (type.command === undefined) return undefined;
  let reach: WorkReach = 'company';
  for (const { permission, minScope } of type.requirements) {
    if (!hasGrant(principal.permissions, permission, minScope)) return undefined;
    if (hasGrant(principal.permissions, permission, 'entity')) continue;
    if (!hasGrant(principal.permissions, permission, 'team')) reach = 'own';
    else if (reach === 'company') reach = 'team';
  }
  return reach;
}

/**
 * The suggestion's subject is within the caller's team or own reach, by the rule the command's
 * write meets: the lead's owner or team, a chat they may write on (`app.whatsapp_send_scope_ok()`)
 * or a project they work on (`app.project_is_mine()`).
 */
function subjectInReach(ctx: Ctx, reach: 'team' | 'own'): SQL {
  const i = schema.inboxItems;
  const a = schema.agentActions;
  const me = sql`${ctx.principal.id}::uuid`;
  const team = reach === 'team' ? ctx.principal.teamId : undefined;
  const held =
    team === undefined
      ? sql`so.owner_id = ${me}`
      : sql`(so.owner_id = ${me} or so.team_id = ${team}::uuid)`;
  return sql`case ${i.subjectType}
    when 'opportunity' then exists (
      select 1 from opportunities so
       where so.id = ${i.subjectId} and so.entity_id = ${i.entityId} and ${held})
    when 'account' then exists (
      select 1 from whatsapp_threads st
       where st.id = (${a.inputJson} ->> 'threadId')::uuid and st.entity_id = ${i.entityId}
         and app.whatsapp_send_scope_ok(st.entity_id, st.account_id, st.opportunity_id))
    else app.project_is_mine(${i.subjectId}) end`;
}

/**
 * AG2: the alert of a late step is never for the owner it is about (the run file's point 8), so
 * an alert suggestion about a project the caller runs is left out of their inbox.
 */
function notOwnAlert(ctx: Ctx): SQL {
  const i = schema.inboxItems;
  return sql`not (${i.subjectType} = 'project' and exists (
    select 1 from agent_actions oa join projects op on op.id::text = oa.input_json ->> 'projectId'
     where oa.id = ${i.agentActionId} and oa.action_type = ${ORCHESTRATOR_ACTION_TYPES.sla}
       and op.owner_id = ${ctx.principal.id}::uuid))`;
}

/**
 * Work handed to a person (`routed_work`) is for them, and for who may give its lead to somebody, in
 * the company or in the team it is on: an enquiry must not leave the inbox of who should call by
 * the press of a colleague of the stock or the accounts. The read policy of `inbox_items` says the
 * same.
 */
export function handedToCaller(ctx: Ctx): SQL | undefined {
  const i = schema.inboxItems;
  const may = (scope: 'team' | 'entity') =>
    (['crm.lead.assign', 'crm.lead.write'] as const).every((key) =>
      hasGrant(ctx.principal.permissions, key, scope),
    );
  if (may('entity')) return eq(i.kind, 'routed_work');
  const { id, teamId } = ctx.principal;
  return and(
    eq(i.kind, 'routed_work'),
    or(
      eq(i.assigneeId, id),
      may('team') && teamId !== undefined ? eq(i.teamId, teamId) : undefined,
    ),
  );
}

/** The place of a scope among the scopes, narrowest first, as a number both sides compare. */
const scopeRank = (column: SQL) =>
  sql`array_position(array[${sql.join(
    SCOPES.map((s) => sql`${s}`),
    sql`, `,
  )}]::text[], ${column})`;

/**
 * No active person of the item's company could decide the suggestion: nobody whose role acts on
 * this inbox item also holds every permission of its work over its subject, the owner a late
 * step's alert is about left out. An action type the code no longer knows is nobody's.
 */
function nobodyCouldDecide(): SQL {
  const i = schema.inboxItems;
  const a = schema.agentActions;
  const needs = Object.values(AGENT_ACTION_TYPES)
    .filter((type) => type.command !== undefined)
    .flatMap((type) =>
      type.requirements.map(
        (r) =>
          sql`(${type.name}::text, ${r.permission}::text, ${SCOPES.indexOf(r.minScope) + 1}::int)`,
      ),
    );
  return sql`(${i.kind} = 'agent_suggestion' and not exists (
    with needs (action_type, permission_key, min_rank) as (values ${sql.join(needs, sql`, `)}),
    owners (owner_id, team_id) as (
      select o.owner_id, o.team_id from opportunities o
       where ${i.subjectType} = 'opportunity' and o.id = ${i.subjectId}
         and o.entity_id = ${i.entityId}
      union all
      select ae.owner_id, ae.team_id from account_entities ae
       where ${i.subjectType} = 'account' and ae.account_id = ${i.subjectId}
         and ae.entity_id = ${i.entityId}
      union all
      select p.owner_id, null::uuid from projects p
       where ${i.subjectType} = 'project' and p.id = ${i.subjectId}
         and p.entity_id = ${i.entityId})
    select 1
      from user_entity_roles uer
      join users u on u.id = uer.user_id and u.status = 'active'
      join roles r on r.id = uer.role_id and r.archived_at is null
      join role_permissions act on act.role_id = r.id and act.permission_key = 'agents.inbox.act'
     where uer.entity_id = ${i.entityId}
       and (act.scope in ('entity', 'all') or uer.user_id = ${i.assigneeId}
         or (act.scope = 'team' and uer.team_id = ${i.teamId}))
       and exists (select 1 from needs n where n.action_type = ${a.actionType})
       and not exists (
         select 1 from needs n
          where n.action_type = ${a.actionType}
            and not exists (
              select 1 from role_permissions rp
               where rp.role_id = r.id and rp.permission_key = n.permission_key
                 and ${scopeRank(sql`rp.scope`)} >= n.min_rank
                 and (rp.scope in ('entity', 'all') or exists (
                   select 1 from owners w
                    where w.owner_id = uer.user_id
                       or (rp.scope = 'team' and w.team_id = uer.team_id)))))
       and not (${a.actionType} = ${ORCHESTRATOR_ACTION_TYPES.sla}
         and exists (select 1 from owners w where w.owner_id = uer.user_id))))`;
}

/**
 * The open items of the caller's inbox scope that are theirs to decide: work handed to them, or about
 * a lead they may give to somebody (`handedToCaller()`), and each
 * suggestion whose work they may do themselves, by the requirements the approval's guard checks
 * and the reach its command writes with. An Executive also gets a suggestion nobody in the company
 * could decide, so none is lost. The list, the count, the chat's draft line and the decisions that
 * run nothing (reject, dismiss, and done for handed work) ask this one rule; it reads `inbox_items` with its
 * `agent_actions` row joined.
 */
export function decidable(ctx: Ctx): SQL | undefined {
  const a = schema.agentActions;
  const byReach: Record<WorkReach, string[]> = { company: [], team: [], own: [] };
  for (const type of Object.values(AGENT_ACTION_TYPES)) {
    const reach = workReach(ctx.principal, type);
    if (reach !== undefined) byReach[reach].push(type.name);
  }
  const narrow = (reach: 'team' | 'own') =>
    byReach[reach].length === 0
      ? undefined
      : and(inArray(a.actionType, byReach[reach]), subjectInReach(ctx, reach));
  const theirs = and(
    or(
      handedToCaller(ctx),
      byReach.company.length === 0 ? undefined : inArray(a.actionType, byReach.company),
      narrow('team'),
      narrow('own'),
    ),
    notOwnAlert(ctx),
  );
  return ctx.principal.roleKey === 'executive' ? or(theirs, nobodyCouldDecide()) : theirs;
}
