import {
  CheckDemotionsInput,
  DemotionCheckDto,
  DomainError,
  NoteReversalInput,
  ReversalNoteDto,
  type AgentDemotionCause,
  type PermissionKey,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { AGENT_DEFAULTS } from '../../ai/agent-defaults';
import { percentOf, shareOf } from '../../ai/shares';
import { REVERSALS, reversalOf } from '../../ai/reversals';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { requireEntity } from '../crm/opportunity-shared';

// Demotion (AU1, docs/03-roadmap-appendix/phase6.md §5, question 5 (a)): an Automatic action type
// goes back to Needs approval by itself, nightly when its share over the last days falls under the
// rule, and at once when a person undoes what one of its executions made. Both write through the
// definers of the AU1 migration, which count the figures and find the execution themselves; each
// demotion is audited and emits `agents.autonomy.demoted`, on which every Executive is told.

const DAY_MS = 86_400_000;

/** The start of the demotion window that ends at `now`. */
function demotionSince(now: Date): Date {
  return new Date(now.getTime() - AGENT_DEFAULTS.demotion.windowDays * DAY_MS);
}

/** Audits one demotion; each command emits its `agents.autonomy.demoted` itself. */
function auditDemotion(
  ctx: CommandContext,
  demotion: {
    configId: string;
    entityId: number;
    cause: AgentDemotionCause;
    figures?: { decided: number; unedited: number };
  },
): void {
  ctx.audit({
    aggregateType: 'agent_config',
    aggregateId: demotion.configId,
    entityId: demotion.entityId,
    before: { autonomy: 'automatic' },
    after: {
      autonomy: 'needs_approval',
      demotionCause: demotion.cause,
      ...(demotion.figures === undefined
        ? {}
        : {
            decided: demotion.figures.decided,
            unedited: demotion.figures.unedited,
            uneditedPct: percentOf(shareOf(demotion.figures.unedited, demotion.figures.decided)),
          }),
    },
  });
}

/**
 * `agents.autonomy.demote_check` (`system:workers`, the platform-only `agents.autonomy.demote`):
 * the nightly check of one company's Automatic action types. `app.agent_demotion_check()` counts
 * each one's Needs approval decisions and executions of the last
 * `AGENT_DEFAULTS.demotion.windowDays` days under the agent's settings lock and demotes one whose
 * unedited share is under `minUneditedShare`; the command audits each demotion with its figures.
 * A night with nothing to demote writes no audit row (`auditWhen: 'changed'`).
 */
export const checkDemotions = defineCommand({
  name: 'agents.autonomy.demote_check',
  permission: 'agents.autonomy.demote',
  minScope: 'all',
  input: CheckDemotionsInput,
  output: DemotionCheckDto,
  auditWhen: 'changed',
  auditFields: ['autonomy', 'demotionCause', 'decided', 'unedited', 'uneditedPct'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const rule = AGENT_DEFAULTS.demotion;
    const demoted = (await ctx.tx.execute(
      sql`select config_id, agent, action_type, decided, unedited
            from app.agent_demotion_check(${input.entityId}::smallint,
                                          ${demotionSince(ctx.now).toISOString()}::timestamptz,
                                          ${ctx.now.toISOString()}::timestamptz,
                                          ${rule.minUneditedShare}::numeric)`,
    )) as unknown as {
      config_id: string;
      agent: string;
      action_type: string;
      decided: number;
      unedited: number;
    }[];
    for (const row of demoted) {
      auditDemotion(ctx, {
        configId: row.config_id,
        entityId: input.entityId,
        cause: 'unedited_share_low',
        figures: { decided: row.decided, unedited: row.unedited },
      });
      ctx.emit({
        type: 'agents.autonomy.demoted',
        entityId: input.entityId,
        aggregateType: 'agent_config',
        aggregateId: row.config_id,
        payload: { agent: row.agent, actionType: row.action_type, cause: 'unedited_share_low' },
      });
    }
    const [count] = (await ctx.tx.execute(
      sql`select count(*)::int as n from agent_configs
           where entity_id = ${input.entityId} and action_type is not null
             and autonomy = 'automatic'`,
    )) as unknown as { n: number }[];
    return { checked: (count?.n ?? 0) + demoted.length, demoted: demoted.length };
  },
});

const REVERSAL_PERMISSIONS: PermissionKey[] = [
  ...new Set(Object.values(REVERSALS).map((r) => r.requirement.permission)),
];

/**
 * `agents.reversal.note` (people only): run inside a person's own undo of what an action type
 * makes (`REVERSALS`: a cancelled task, a dismissed duplicate card, a lead given to someone else,
 * a corrected fact), with that undo's own permission. `app.agent_note_reversal()` finds an
 * execution under Automatic of the last `AGENT_DEFAULTS.demotion.windowDays` days that made it,
 * checks from the records that it is undone now, marks it reversed and demotes the action type in
 * the company at once. Anything else changes nothing and writes no audit row.
 */
export const noteReversal = defineCommand({
  name: 'agents.reversal.note',
  permission: {
    keys: REVERSAL_PERMISSIONS,
    of: (input: NoteReversalInput) => reversalOf(input.actionType)?.requirement ?? null,
  },
  peopleOnly: true,
  input: NoteReversalInput,
  output: ReversalNoteDto,
  auditWhen: 'changed',
  // A reversal demotes without figures: the undo itself is the reason.
  auditFields: ['autonomy', 'demotionCause', 'reversedAt'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    if (reversalOf(input.actionType) === undefined) {
      throw new DomainError('validation_failed', `${input.actionType} is never undone`, {
        reason: 'agent_action_unknown',
      });
    }
    const rows = (await ctx.tx.execute(
      sql`select action_id, agent, config_id
            from app.agent_note_reversal(${input.entityId}::smallint, ${input.actionType},
                                         ${input.resultId}::uuid,
                                         ${demotionSince(ctx.now).toISOString()}::timestamptz)`,
    )) as unknown as { action_id: string; agent: string; config_id: string | null }[];
    const row = rows[0];
    if (row === undefined) return { demoted: false };
    ctx.audit({
      aggregateType: 'agent_action',
      aggregateId: row.action_id,
      entityId: input.entityId,
      after: { reversedAt: ctx.now.toISOString() },
    });
    if (row.config_id === null) return { demoted: false };
    auditDemotion(ctx, { configId: row.config_id, entityId: input.entityId, cause: 'reversed' });
    ctx.emit({
      type: 'agents.autonomy.demoted',
      entityId: input.entityId,
      aggregateType: 'agent_config',
      aggregateId: row.config_id,
      payload: { agent: row.agent, actionType: input.actionType, cause: 'reversed' },
    });
    return { demoted: true };
  },
});

/**
 * Called by a person's command that undoes what `actionType` makes (`REVERSALS`), after its own
 * change, in its transaction: an agent, a voice session or the workers undo nothing here.
 */
export async function recordReversal(
  ctx: CommandContext,
  actionType: string,
  entityId: number,
  resultId: string,
): Promise<void> {
  if (ctx.principal.kind !== 'user') return;
  await ctx.run(noteReversal, { entityId, actionType, resultId });
}
