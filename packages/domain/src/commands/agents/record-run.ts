import {
  AgentRunDto,
  DomainError,
  hasGrant,
  newId,
  RecordAgentRunInput,
  withoutAssistantWords,
  type AgentAutonomy,
  type AgentRunOutcome,
  type InboxSubjectType,
  type PermissionKey,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, isNull, sql } from 'drizzle-orm';
import {
  AGENT_ACTION_TYPES,
  actionTypeOf,
  automaticAvailable,
  withAssignee,
  type AgentActionType,
} from '../../ai/action-types';
import { reversalOf } from '../../ai/reversals';
import { loadAgentConfig, lockAgentSettings } from '../../ai/config';
import type { CommandContext } from '../../command/context';
import { defineCommand, type Requirement } from '../../command/define-command';
import { isAgent } from '../../command/run-command';
import { transition } from '../../state-machines/define-machine';
import { agentActionMachine } from '../../state-machines/machines/agent-action';
import { inboxItemMachine } from '../../state-machines/machines/inbox-item';
import { requireEntity } from '../crm/opportunity-shared';

/** The permission of the command an action type runs, which the agent must hold itself. */
export function actionRequirement(type: AgentActionType): Requirement {
  return type.requirements[0];
}

const ACTION_PERMISSIONS: PermissionKey[] = [
  ...new Set(Object.values(AGENT_ACTION_TYPES).map((t) => actionRequirement(t).permission)),
];

/** What the run's model work and the settings make of it. */
type Plan = 'record_only' | 'shadow' | 'propose' | 'act';

/**
 * `agents.run.record` (docs/03-roadmap-appendix/phase1.md §7.1): an agent records one run for one action type
 * as its own principal: which model, the tokens, the cost in paise, how long it took and how it
 * ended, never the prompt or the answer. When the model work completed with an action, the
 * settings in this transaction, held still by the settings lock, decide: a kill switch that is off
 * records the run as stopped; Suggest and Needs approval file the action with an inbox item;
 * Automatic (AU1, set only by the Executive's sign-off) runs the command as the agent, under its
 * own permissions, policies, spend cap and kill switches, in a savepoint (`execute()`), keeps what
 * it made, and tells the person it was for (`agents.action.executed`); a command that refuses it
 * files the action for approval with the refusal's reason instead, and nothing retries it. A stored
 * Automatic where it cannot apply resolves as Needs approval (`appliedAutonomy()`). Shadow (A1)
 * records the action shadowed, with no inbox item:
 * nothing runs and nobody decides on it. A run whose proposal the agent's output filter refused
 * records the filter's reason and no action (`filtered`).
 *
 * The permission is the one of the command the action runs, so an agent proposes nothing it could
 * not do itself; only the agent named in the input may record its run.
 */
export const recordAgentRun = defineCommand({
  name: 'agents.run.record',
  permission: {
    keys: ACTION_PERMISSIONS,
    of: (input: RecordAgentRunInput) => {
      const type = Object.hasOwn(AGENT_ACTION_TYPES, input.actionType)
        ? AGENT_ACTION_TYPES[input.actionType]
        : undefined;
      return type === undefined ? null : actionRequirement(type);
    },
  },
  input: RecordAgentRunInput,
  output: AgentRunDto,
  // The trace's prompts and answers stay in the trace: the audit row counts its calls. The words of
  // the proposal stay in the action, where an erasure finds them: the row names what was left out.
  auditInput: ({ trace, proposal, ...rest }) => ({
    ...rest,
    ...(proposal === undefined
      ? {}
      : { proposal: { ...proposal, input: withoutAssistantWords(proposal.input) } }),
    ...(trace === undefined ? {} : { trace: { calls: trace.length } }),
  }),
  auditFields: [
    'agent',
    'actionType',
    'autonomy',
    'state',
    'outcome',
    'filterReason',
    'refusalReason',
  ],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    if (!isAgent(ctx.principal) || ctx.principal.roleKey !== input.agent) {
      throw new DomainError('forbidden', 'only the agent itself records its run');
    }
    const type = actionTypeOf(input.actionType);
    if (!type.agents.includes(input.agent)) {
      throw new DomainError('forbidden', `${input.agent} does not take ${input.actionType}`, {
        reason: 'agent_action_not_open',
      });
    }
    // The guard checked the first; the agent holds the rest itself too, or proposes nothing.
    for (const r of type.requirements) {
      if (!hasGrant(ctx.principal.permissions, r.permission, r.minScope)) {
        throw new DomainError('forbidden', `${input.agent} lacks ${r.permission}`);
      }
    }

    let outcome: AgentRunOutcome =
      input.ended !== 'completed'
        ? input.ended
        : input.filterReason === undefined
          ? 'nothing_to_do'
          : 'filtered';
    let plan: Plan = 'record_only';
    let autonomy: AgentAutonomy = 'suggest';
    if (input.proposal !== undefined) {
      await lockAgentSettings(ctx.tx, input.agent);
      const config = await loadAgentConfig(ctx.tx, input.agent, input.actionType, input.entityId);
      // A stored Automatic resolves as Needs approval where it cannot apply (`appliedAutonomy`).
      autonomy = config.autonomy;
      if (!config.enabled) outcome = 'switched_off';
      else if (autonomy === 'shadow') {
        plan = 'shadow';
        outcome = 'shadowed';
      } else {
        // A command for people only is never run as the agent: it waits for a person instead.
        plan = autonomy === 'automatic' && automaticAvailable(type) ? 'act' : 'propose';
        outcome = plan === 'act' ? 'acted' : 'proposed';
      }
    }

    const proposal = input.proposal;
    // What the proposal comes to, before anything is recorded: checked against the command it runs
    // and, under Automatic, run through it as the agent in a savepoint of this transaction.
    let proposed: CheckedProposal | undefined;
    let resultId: string | null = null;
    let refusalReason: string | null = null;
    const actionId = newId();
    if (plan !== 'record_only' && proposal !== undefined) {
      proposed = await checkedProposal(ctx, type, input.entityId, proposal);
      const requirement = actionRequirement(type);
      const actor = { kind: 'principal' as const, principal: ctx.principal };
      transition(agentActionMachine, { state: null }, 'propose', {
        actor,
        now: ctx.now,
        params: {},
        requirement,
      });
      if (plan === 'shadow') {
        transition(agentActionMachine, { state: 'proposed' }, 'shadow', {
          actor,
          now: ctx.now,
          params: {},
          requirement,
        });
      }
      if (plan === 'act') {
        transition(agentActionMachine, { state: 'proposed' }, 'execute', {
          actor,
          now: ctx.now,
          params: {},
          requirement,
        });
        const executed = await execute(ctx, type, proposed.input, actionId);
        if ('resultId' in executed) {
          resultId = executed.resultId;
        } else {
          // Refused: filed for a person to approve instead, with the reason; never retried.
          refusalReason = executed.refusalReason;
          plan = 'propose';
          autonomy = 'needs_approval';
          outcome = 'proposed';
        }
      }
    }

    if (input.providerCallId !== undefined) {
      const pc = schema.providerCalls;
      const [call] = await ctx.tx
        .select({ id: pc.id })
        .from(pc)
        .where(and(eq(pc.id, input.providerCallId), eq(pc.entityId, input.entityId)))
        .limit(1);
      if (call === undefined) {
        throw new DomainError('not_found', `call ${input.providerCallId} is not visible`, {
          reason: 'provider_call_missing',
        });
      }
    }
    const runId = newId();
    // The agent cannot read its runs back (agent_runs_read), so nothing is returned.
    await ctx.tx.insert(schema.agentRuns).values({
      id: runId,
      entityId: input.entityId,
      agent: input.agent,
      principalId: ctx.principal.id,
      purpose: input.purpose,
      actionType: input.actionType,
      model: input.model,
      tokensIn: input.tokensIn,
      tokensOut: input.tokensOut,
      costPaise: input.costPaise,
      outcome,
      filterReason: outcome === 'filtered' ? (input.filterReason ?? null) : null,
      durationMs: input.durationMs,
      requestId: ctx.requestId,
      // The chat it was bound to and the call it read: what was made of them goes with them.
      threadId: sql`app.agent_thread_id()`,
      providerCallId: input.providerCallId ?? null,
    });
    // AU1: the run's masked prompts and answers, in its own transaction, read only with audit.read.
    // It names what the run was about and the chat it was bound to or read, so the lead anonymisation
    // removes it with them.
    if (input.trace !== undefined) {
      const subject =
        input.subject ??
        (input.proposal === undefined
          ? undefined
          : { type: input.proposal.subjectType, id: input.proposal.subjectId });
      await ctx.tx.insert(schema.agentRunTraces).values({
        id: newId(),
        entityId: input.entityId,
        runId,
        agent: input.agent,
        subjectType: subject?.type ?? null,
        subjectId: subject?.id ?? null,
        threadId: sql`coalesce(app.agent_thread_id(), ${input.readThreadId ?? null}::uuid)`,
        callsJson: input.trace,
      });
    }
    ctx.audit({
      aggregateType: 'agent_run',
      aggregateId: runId,
      entityId: input.entityId,
      after: {
        agent: input.agent,
        actionType: input.actionType,
        outcome,
        ...(outcome === 'filtered' ? { filterReason: input.filterReason } : {}),
      },
    });

    if (plan === 'record_only' || proposed === undefined) {
      return { runId, outcome, actionId: null, inboxItemId: null };
    }

    const state = plan === 'act' ? 'executed' : plan === 'shadow' ? 'shadowed' : 'proposed';
    await ctx.tx.insert(schema.agentActions).values({
      id: actionId,
      entityId: input.entityId,
      runId,
      agent: input.agent,
      actionType: input.actionType,
      inputJson: proposed.input,
      autonomy,
      state,
      resultId,
      refusalReason,
      createdBy: ctx.principal.id,
    });
    ctx.audit({
      aggregateType: 'agent_action',
      aggregateId: actionId,
      entityId: input.entityId,
      after: {
        agent: input.agent,
        actionType: input.actionType,
        autonomy,
        state,
        ...(refusalReason === null ? {} : { refusalReason }),
      },
    });
    if (plan === 'act') {
      // The person the work was for, or the lead's owner, is told it was done (AU1).
      ctx.emit({
        type: 'agents.action.executed',
        entityId: input.entityId,
        aggregateType: 'agent_action',
        aggregateId: actionId,
        payload: {
          agent: input.agent,
          actionType: input.actionType,
          subjectType: proposed.subjectType,
          subjectId: proposed.subjectId,
          assigneeId: proposed.assigneeId,
        },
      });
    }
    if (plan === 'act' || plan === 'shadow') {
      return { runId, outcome, actionId, inboxItemId: null };
    }

    const requirement = actionRequirement(type);
    const actor = { kind: 'principal' as const, principal: ctx.principal };
    transition(inboxItemMachine, { state: null }, 'file', {
      actor,
      now: ctx.now,
      params: {},
      requirement,
    });
    const itemId = newId();
    await ctx.tx.insert(schema.inboxItems).values({
      id: itemId,
      entityId: input.entityId,
      kind: 'agent_suggestion',
      assigneeId: proposed.assigneeId,
      teamId: proposed.teamId,
      subjectType: proposed.subjectType,
      subjectId: proposed.subjectId,
      state: 'open',
      agentActionId: actionId,
      createdBy: ctx.principal.id,
    });
    ctx.audit({
      aggregateType: 'inbox_item',
      aggregateId: itemId,
      entityId: input.entityId,
      after: { state: 'open', agentActionId: actionId },
    });
    return { runId, outcome, actionId, inboxItemId: itemId };
  },
});

/** A proposal as `checkedProposal()` accepts it. */
interface CheckedProposal {
  input: Record<string, unknown>;
  subjectType: InboxSubjectType;
  subjectId: string;
  assigneeId: string | null;
  /** The assignee's team in the company, from their role there. */
  teamId: string | null;
}

/** The refusals an execution under Automatic can meet: filed for a person instead. */
const REFUSALS: ReadonlySet<string> = new Set([
  'validation_failed',
  'forbidden',
  'not_found',
  'conflict',
]);

/** A catalogue reason, as `agent_actions.refusal_reason` keeps it. */
const REASON = /^[a-z_]{1,64}$/;

/**
 * Runs the proposal under Automatic (AU1): through the action type's command, as the agent and
 * under its own permissions and policies, in a savepoint of this transaction, keyed by the action's
 * own id. Answers what the command made (`REVERSALS`' result key), or, when the command refused it,
 * the reason, with everything the savepoint did rolled back.
 */
async function execute(
  ctx: CommandContext,
  type: AgentActionType,
  input: Record<string, unknown>,
  actionId: string,
): Promise<{ resultId: string } | { refusalReason: string }> {
  const command = type.command;
  const reversal = reversalOf(type.name);
  // `automaticAvailable()` let it act, so it has a command and a named undo.
  if (command === undefined || reversal === undefined) {
    throw new DomainError('internal', `${type.name} cannot run on its own`);
  }
  try {
    const answer: unknown = await ctx.savepoint((tx) =>
      ctx.run(command, input, { tx, idempotencyKey: actionId }),
    );
    const made =
      typeof answer === 'object' && answer !== null
        ? (answer as Record<string, unknown>)[reversal.resultKey]
        : undefined;
    if (typeof made !== 'string') {
      throw new DomainError('internal', `${type.name} answered no ${reversal.resultKey}`);
    }
    return { resultId: made };
  } catch (error) {
    if (!(error instanceof DomainError) || !REFUSALS.has(error.code)) throw error;
    const reason = error.details?.reason;
    return {
      refusalReason: typeof reason === 'string' && REASON.test(reason) ? reason : error.code,
    };
  }
}

/** Whether the agent itself reads the subject in the run's company, under its own policies. */
async function subjectReadable(
  ctx: CommandContext,
  subjectType: string,
  subjectId: string,
  entityId: number,
): Promise<boolean> {
  if (subjectType === 'project') {
    // AG2: a project of the company the agent reads (the Orchestrator, `projects.read`).
    const p = schema.projects;
    const [row] = await ctx.tx
      .select({ id: p.id })
      .from(p)
      .where(and(eq(p.id, subjectId), eq(p.entityId, entityId)))
      .limit(1);
    return row !== undefined;
  }
  if (subjectType === 'opportunity') {
    const o = schema.opportunities;
    const [row] = await ctx.tx
      .select({ id: o.id })
      .from(o)
      .where(and(eq(o.id, subjectId), eq(o.entityId, entityId), isNull(o.archivedAt)))
      .limit(1);
    return row !== undefined;
  }
  const ae = schema.accountEntities;
  const [row] = await ctx.tx
    .select({ id: ae.accountId })
    .from(ae)
    .where(and(eq(ae.accountId, subjectId), eq(ae.entityId, entityId)))
    .limit(1);
  return row !== undefined;
}

/**
 * The proposal's input as the command it runs reads it, in the run's company, about a subject the
 * agent reads there, with the person the work is for filled in or named (never an agent); anything
 * else is refused before it reaches anyone's inbox.
 */
async function checkedProposal(
  ctx: CommandContext,
  type: AgentActionType,
  entityId: number,
  proposal: NonNullable<RecordAgentRunInput['proposal']>,
): Promise<CheckedProposal> {
  const refused = () =>
    new DomainError('validation_failed', `${ctx.principal.roleKey} proposed a bad input`, {
      reason: 'agent_proposal_invalid',
    });
  const input = withAssignee(type, proposal.input, proposal.assigneeId);
  if (input === undefined) throw refused();
  const parsed = type.input.safeParse(input);
  if (
    !parsed.success ||
    input.entityId !== entityId ||
    input[type.subjectKey] !== proposal.subjectId ||
    proposal.subjectType !== type.subjectType
  ) {
    throw refused();
  }
  if (!(await subjectReadable(ctx, proposal.subjectType, proposal.subjectId, entityId))) {
    throw refused();
  }
  const named = type.assigneeKey === undefined ? undefined : input[type.assigneeKey];
  const assigneeId = proposal.assigneeId ?? (typeof named === 'string' ? named : null);
  const member =
    assigneeId === null ? { teamId: null } : await companyMember(ctx, assigneeId, entityId);
  if (member === undefined) throw refused();
  return {
    input,
    subjectType: proposal.subjectType,
    subjectId: proposal.subjectId,
    assigneeId,
    teamId: member.teamId,
  };
}

/**
 * The person's place in the company, when they are a person (never an agent or the workers), not
 * archived, and hold a role there: the inbox item takes their team there, never the agent's word.
 */
async function companyMember(
  ctx: CommandContext,
  personId: string,
  entityId: number,
): Promise<{ teamId: string | null } | undefined> {
  const p = schema.principals;
  const uer = schema.userEntityRoles;
  const [row] = await ctx.tx
    .select({ teamId: uer.teamId })
    .from(uer)
    .innerJoin(p, and(eq(p.id, uer.userId), eq(p.kind, 'user'), isNull(p.archivedAt)))
    .where(and(eq(uer.userId, personId), eq(uer.entityId, entityId)))
    .limit(1);
  return row;
}
