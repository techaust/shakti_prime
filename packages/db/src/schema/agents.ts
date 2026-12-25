import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { actors, actorsRequired, timestamps } from './columns';
import { entities } from './entities';
import { principals } from './principals';
import { teams } from './teams';

/**
 * Autonomy, daily spend caps and kill switches of the agents (docs/05-database.md §6.9, BLUEPRINT
 * §9.3). A row names an agent or every agent (`agent` null), an action type or every one
 * (`action_type` null), and a company or the group (`entity_id` null). A switch that is off at
 * any level stops the agent; autonomy and the cap come from the most specific row that sets them.
 * Only an agent's row may set autonomy or a cap, and a cap only on its row for every action type.
 * One row per agent, action type and company, nulls not distinct (written in the migration,
 * because drizzle-kit cannot express it).
 */
export const agentConfigs = pgTable(
  'agent_configs',
  {
    id: uuid('id').primaryKey(),
    agent: text('agent'),
    actionType: text('action_type'),
    entityId: smallint('entity_id').references(() => entities.id),
    autonomy: text('autonomy'),
    dailySpendCapPaise: bigint('daily_spend_cap_paise', { mode: 'number' }),
    enabled: boolean('enabled').notNull().default(true),
    // AU1 (docs/03-roadmap-appendix/phase6.md §5): when an action type last left Automatic by
    // itself in the company, and why. Written only by the demotion definers; kept when an
    // Executive changes the autonomy afterwards, so the agents screen shows the last demotion.
    demotedAt: timestamp('demoted_at', { withTimezone: true }),
    demotionCause: text('demotion_cause'),
    // Who switched it off, and when, while it is off: written by the table's own trigger, so a
    // later change of the same row (a daily limit) never passes for the stop.
    stoppedAt: timestamp('stopped_at', { withTimezone: true }),
    stoppedBy: uuid('stopped_by').references(() => principals.id),
    // When its daily limit was last raised, or first given: a run refused for the limit before that
    // says nothing of the limit there is now. Written by the same trigger.
    limitRaisedAt: timestamp('limit_raised_at', { withTimezone: true }),
    ...timestamps,
    ...actorsRequired,
  },
  (t) => [
    check('agent_configs_agent_check', sql`${t.agent} like 'agent:%'`),
    check(
      'agent_configs_demotion_cause_check',
      sql`${t.demotionCause} in ('unedited_share_low', 'reversed')`,
    ),
    check(
      'agent_configs_demoted_check',
      sql`(${t.demotedAt} is null) = (${t.demotionCause} is null)`,
    ),
    check(
      'agent_configs_autonomy_check',
      sql`${t.autonomy} in ('shadow', 'suggest', 'needs_approval', 'automatic')`,
    ),
    check('agent_configs_cap_check', sql`${t.dailySpendCapPaise} >= 0`),
    check(
      'agent_configs_every_agent_check',
      sql`${t.agent} is not null or (${t.actionType} is null and ${t.autonomy} is null and ${t.dailySpendCapPaise} is null)`,
    ),
    check(
      'agent_configs_cap_per_agent_check',
      sql`${t.actionType} is null or ${t.dailySpendCapPaise} is null`,
    ),
  ],
);

/**
 * One row per agent invocation (docs/05-database.md §6.9): which agent ran, for what, on which model,
 * the tokens and cost in whole paise, how it ended and how long it took. Never the prompt or the
 * answer. Written once by the agent's own principal; read with the agent controls.
 */
export const agentRuns = pgTable(
  'agent_runs',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    agent: text('agent').notNull(),
    principalId: uuid('principal_id')
      .notNull()
      .references(() => principals.id),
    purpose: text('purpose').notNull(),
    actionType: text('action_type').notNull(),
    model: text('model'),
    tokensIn: integer('tokens_in').notNull().default(0),
    tokensOut: integer('tokens_out').notNull().default(0),
    costPaise: bigint('cost_paise', { mode: 'number' }).notNull().default(0),
    outcome: text('outcome').notNull(),
    durationMs: integer('duration_ms').notNull().default(0),
    /**
     * Why the deterministic output filter refused what the model proposed (A1), as a code; null
     * for every other outcome. Never the proposal itself.
     */
    filterReason: text('filter_reason'),
    requestId: text('request_id').notNull(),
    /**
     * The WhatsApp chat the run was bound to and the recorded call it read, by their ids alone: a
     * suggestion names the lead, which can be another person's, so what was made of one person's
     * chat or call is found by these when that person's records are removed.
     */
    threadId: uuid('thread_id'),
    providerCallId: uuid('provider_call_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('agent_runs_id_entity_unique').on(t.id, t.entityId),
    check('agent_runs_agent_check', sql`${t.agent} like 'agent:%'`),
    check(
      'agent_runs_outcome_check',
      sql`${t.outcome} in ('proposed', 'shadowed', 'acted', 'nothing_to_do', 'filtered', 'switched_off', 'cap_reached', 'unavailable', 'failed')`,
    ),
    check(
      'agent_runs_filter_reason_check',
      sql`${t.filterReason} in ('unreadable_answer', 'unknown_pipeline', 'score_out_of_bounds', 'unknown_candidate', 'unknown_person', 'text_has_phone', 'text_has_identity_number', 'text_has_instruction', 'text_too_long', 'fact_out_of_bounds', 'task_outside_hours', 'template_not_allowed', 'unknown_outcome', 'reply_too_long', 'link_not_allowed', 'fact_not_grounded', 'text_has_promise', 'unknown_directive', 'reply_not_fixed_form', 'callback_outside_hours', 'choice_not_offered', 'quantity_out_of_bounds', 'line_out_of_sizing_bounds', 'amount_in_answer', 'cost_in_answer', 'quote_not_possible', 'unknown_slot', 'text_has_other_script')`,
    ),
    // A run the output filter stopped names its reason, and only such a run names one. Not-equal
    // tests only, so the enum pairing does not read them as value lists.
    check(
      'agent_runs_filtered_check',
      sql`(${t.outcome} <> 'filtered') = (${t.filterReason} is null)`,
    ),
    check(
      'agent_runs_counts_check',
      sql`${t.tokensIn} >= 0 and ${t.tokensOut} >= 0 and ${t.costPaise} >= 0 and ${t.durationMs} >= 0`,
    ),
    check('agent_runs_request_id_check', sql`char_length(${t.requestId}) between 1 and 128`),
    index('agent_runs_agent_day_idx').on(t.agent, t.entityId, t.createdAt),
    index('agent_runs_entity_created_idx').on(t.entityId, t.createdAt),
    index('agent_runs_thread_idx')
      .on(t.threadId)
      .where(sql`${t.threadId} is not null`),
    index('agent_runs_provider_call_idx')
      .on(t.providerCallId)
      .where(sql`${t.providerCallId} is not null`),
  ],
);

/**
 * An action an agent proposed or took (docs/05-database.md §5, §6.9): the command it runs
 * (`action_type`) and that command's input. Append-only except the decision columns, which only
 * the inbox commands change, once, from `proposed`.
 */
export const agentActions = pgTable(
  'agent_actions',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    runId: uuid('run_id').notNull(),
    agent: text('agent').notNull(),
    actionType: text('action_type').notNull(),
    inputJson: jsonb('input_json').notNull(),
    autonomy: text('autonomy').notNull(),
    state: text('state').notNull(),
    edited: boolean('edited').notNull().default(false),
    decidedInputJson: jsonb('decided_input_json'),
    decidedBy: uuid('decided_by').references(() => principals.id),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    // AU1 (docs/03-roadmap-appendix/phase6.md §5). What an execution under Automatic made or
    // changed (the task, the lead, the duplicate card), from the command's answer; only on an
    // executed action, so a person's undo of it can be found.
    resultId: uuid('result_id'),
    // Why the command refused to run a proposal under Automatic, as a catalogue reason: the
    // proposal was filed for approval instead, and never retried on its own.
    refusalReason: text('refusal_reason'),
    // What overtook a suggestion before a person rejected it, so its approval was refused: the step
    // got a visit, or the project ended. Such a rejection says nothing about the agent and is left
    // out of its record (promotion and demotion).
    overtakenBy: text('overtaken_by'),
    // A person undid what the execution made, within the demotion window (the reversal definer
    // alone writes these, once).
    reversedAt: timestamp('reversed_at', { withTimezone: true }),
    reversedBy: uuid('reversed_by').references(() => principals.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => principals.id),
  },
  (t) => [
    foreignKey({
      name: 'agent_actions_run_fk',
      columns: [t.runId, t.entityId],
      foreignColumns: [agentRuns.id, agentRuns.entityId],
    }),
    unique('agent_actions_id_entity_unique').on(t.id, t.entityId),
    check('agent_actions_agent_check', sql`${t.agent} like 'agent:%'`),
    check(
      'agent_actions_autonomy_check',
      sql`${t.autonomy} in ('shadow', 'suggest', 'needs_approval', 'automatic')`,
    ),
    check(
      'agent_actions_state_check',
      sql`${t.state} in ('proposed', 'shadowed', 'executed', 'approved', 'rejected', 'dismissed')`,
    ),
    // A shadowed action is one recorded under Shadow, and every action under Shadow is shadowed:
    // it never acts and never reaches the inbox (A1). Not-equal tests, as above.
    check(
      'agent_actions_shadow_check',
      sql`(${t.state} <> 'shadowed') = (${t.autonomy} <> 'shadow')`,
    ),
    check(
      'agent_actions_decided_check',
      sql`(${t.decidedAt} is null and ${t.decidedBy} is null) = (${t.state} <> 'approved' and ${t.state} <> 'rejected' and ${t.state} <> 'dismissed')`,
    ),
    // Dismissed is a Suggest action's only decision; approved and rejected are never a Suggest's.
    // Not-equal tests only, so the enum pairing does not read them as value lists.
    check(
      'agent_actions_dismissed_check',
      sql`${t.state} <> 'dismissed' or (${t.autonomy} <> 'needs_approval' and ${t.autonomy} <> 'automatic')`,
    ),
    check(
      'agent_actions_decided_autonomy_check',
      sql`(${t.state} <> 'approved' and ${t.state} <> 'rejected') or ${t.autonomy} <> 'suggest'`,
    ),
    check(
      'agent_actions_input_size_check',
      sql`pg_column_size(${t.inputJson}) <= 4000 and (${t.decidedInputJson} is null or pg_column_size(${t.decidedInputJson}) <= 4000)`,
    ),
    // AU1: a result only on an executed action, a reversal only of one, and a refusal only on a
    // proposal filed for approval. Not-equal tests only, so the enum pairing does not read them
    // as value lists.
    check(
      'agent_actions_result_check',
      sql`${t.resultId} is null or (${t.state} <> 'proposed' and ${t.state} <> 'shadowed' and ${t.state} <> 'approved' and ${t.state} <> 'rejected' and ${t.state} <> 'dismissed')`,
    ),
    check(
      'agent_actions_reversed_check',
      sql`(${t.reversedAt} is null) = (${t.reversedBy} is null) and (${t.reversedAt} is null or ${t.resultId} is not null)`,
    ),
    check(
      'agent_actions_refusal_check',
      sql`${t.refusalReason} is null or (${t.autonomy} <> 'shadow' and ${t.autonomy} <> 'suggest' and ${t.autonomy} <> 'automatic' and ${t.refusalReason} ~ '^[a-z_]{1,64}$')`,
    ),
    check(
      'agent_actions_overtaken_by_check',
      sql`${t.overtakenBy} in ('step_visit', 'project_end')`,
    ),
    // Only a rejection is left out of the record. Not-equal tests only, as above.
    check(
      'agent_actions_overtaken_check',
      sql`${t.overtakenBy} is null or (${t.autonomy} <> 'suggest' and ${t.state} <> 'proposed' and ${t.state} <> 'shadowed' and ${t.state} <> 'executed' and ${t.state} <> 'approved' and ${t.state} <> 'dismissed')`,
    ),
    index('agent_actions_run_idx').on(t.runId, t.entityId),
    // AU1: the execution a person's undo names, by what it made.
    index('agent_actions_result_idx')
      .on(t.resultId)
      .where(sql`${t.resultId} is not null`),
    // AU1: an action type's Automatic executions in the demotion window, per company.
    index('agent_actions_executed_idx')
      .on(t.entityId, t.agent, t.actionType, t.createdAt)
      .where(sql`${t.state} = 'executed'`),
    // The decisions the promotion rule counts, per company, in its window (agents' defaults).
    index('agent_actions_record_idx')
      .on(t.entityId, t.agent, t.actionType, t.decidedAt)
      .where(sql`${t.autonomy} = 'needs_approval' and ${t.state} in ('approved', 'rejected')`),
    // The actions about one lead: the retention job reads them and removes the agent's note.
    index('agent_actions_opportunity_idx').using(
      'btree',
      sql`(${t.inputJson} ->> 'opportunityId')`,
    ),
    // The actions about a customer or one of their chats (a drafted reply): the retention job asks
    // whether there was one lately and removes what it says.
    index('agent_actions_account_idx')
      .using('btree', sql`(${t.inputJson} ->> 'accountId')`)
      .where(sql`(${t.inputJson} ->> 'accountId') is not null`),
    index('agent_actions_thread_idx')
      .using('btree', sql`(${t.inputJson} ->> 'threadId')`)
      .where(sql`(${t.inputJson} ->> 'threadId') is not null`),
    // The shadow report: one company's shadowed proposals of one agent, newest first (A1).
    index('agent_actions_shadow_idx')
      .on(t.entityId, t.agent, t.createdAt.desc(), t.id.desc())
      .where(sql`${t.state} = 'shadowed'`),
    // AG2: the Orchestrator's suggestions about one project still waiting for a person, or
    // rejected or dismissed lately, which its next run leaves alone
    // (`app.orchestrator_open_steps()`).
    index('agent_actions_project_open_idx')
      .using('btree', sql`(${t.inputJson} ->> 'projectId')`)
      .where(sql`${t.state} in ('proposed', 'rejected', 'dismissed')`),
    // The Concierge's shadow report (A3): one company's drafts of one agent and action type,
    // whatever became of them, newest first.
    index('agent_actions_type_created_idx').on(
      t.entityId,
      t.agent,
      t.actionType,
      t.createdAt.desc(),
      t.id.desc(),
    ),
  ],
);

/**
 * A person's Agent Inbox (docs/05-database.md §6.9): an agent's suggestion to approve, edit or reject,
 * or work routed to someone. A scope root on `agents.inbox.act` with the assignee as its owner; an
 * item for no one is the company's, read at company scope.
 */
export const inboxItems = pgTable(
  'inbox_items',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    kind: text('kind').notNull(),
    assigneeId: uuid('assignee_id').references(() => principals.id),
    teamId: uuid('team_id').references(() => teams.id),
    subjectType: text('subject_type').notNull(),
    subjectId: uuid('subject_id').notNull(),
    state: text('state').notNull().default('open'),
    agentActionId: uuid('agent_action_id'),
    // Routed work only (docs/03-roadmap-appendix/phase1.md §8.1): the enquiry's interest and the note it came
    // with, for the colleague the enquiry was passed to.
    segment: text('segment'),
    note: text('note'),
    // Routed work only: the channel of a consent the form captured and the route recorded on the
    // customer, so the colleague's card says a consent came with the enquiry.
    consentChannel: text('consent_channel'),
    doneBy: uuid('done_by').references(() => principals.id),
    doneAt: timestamp('done_at', { withTimezone: true }),
    ...timestamps,
    ...actorsRequired,
  },
  (t) => [
    foreignKey({
      name: 'inbox_items_action_fk',
      columns: [t.agentActionId, t.entityId],
      foreignColumns: [agentActions.id, agentActions.entityId],
    }),
    unique('inbox_items_action_unique').on(t.agentActionId),
    check('inbox_items_kind_check', sql`${t.kind} in ('agent_suggestion', 'routed_work')`),
    check('inbox_items_state_check', sql`${t.state} in ('open', 'done')`),
    check(
      'inbox_items_segment_check',
      sql`${t.segment} in ('farmer_pumps', 'residential_rooftop', 'commercial_epc', 'dealer_wholesale')`,
    ),
    check('inbox_items_note_check', sql`char_length(${t.note}) between 1 and 500`),
    check(
      'inbox_items_routed_check',
      sql`${t.kind} <> 'agent_suggestion' or (${t.segment} is null and ${t.note} is null)`,
    ),
    check(
      'inbox_items_consent_channel_check',
      sql`${t.consentChannel} in ('whatsapp', 'call', 'sms', 'email')`,
    ),
    check(
      'inbox_items_consent_routed_check',
      sql`${t.kind} = 'routed_work' or ${t.consentChannel} is null`,
    ),
    check(
      'inbox_items_subject_type_check',
      sql`${t.subjectType} in ('opportunity', 'account', 'project')`,
    ),
    check(
      'inbox_items_suggestion_check',
      sql`(${t.kind} <> 'agent_suggestion') = (${t.agentActionId} is null)`,
    ),
    check(
      'inbox_items_done_check',
      sql`(${t.state} <> 'done') = (${t.doneAt} is null and ${t.doneBy} is null)`,
    ),
    index('inbox_items_assignee_open_idx').on(t.assigneeId, t.state, t.createdAt, t.id),
    index('inbox_items_team_open_idx').on(t.teamId, t.state, t.createdAt, t.id),
    index('inbox_items_entity_open_idx').on(t.entityId, t.state, t.createdAt, t.id),
    // The items about one lead or customer: the retention job reads and clears their notes.
    index('inbox_items_subject_idx').on(t.subjectId),
    // What was decided lately, over one company or several, read backwards for the latest first.
    index('inbox_items_done_idx')
      .on(t.doneAt, t.id)
      .where(sql`${t.state} = 'done'`),
  ],
);

// --- AU1: run traces (docs/03-roadmap-appendix/phase6.md §2 question 7, §5) ---------------------
/**
 * What one agent run sent the model and what the model answered (AU1), so an Executive can see why
 * an agent did what it did: each model call of the run, as the provider wrapper sent it, with
 * identity numbers already masked, and its answer masked the same way (`calls_json`: an array of
 * `{ model, system, prompt, answer }`). Written once by the agent's own principal in the run's own
 * transaction (`agents.run.record`); read only with `audit.read` in the company; never updated;
 * removed `WORKSHOP_DEFAULTS.retention.agentTraceDays` (30) after it was written by the database's
 * daily sweep (`agent-run-traces-purge`).
 */
export const agentRunTraces = pgTable(
  'agent_run_traces',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    runId: uuid('run_id').notNull(),
    agent: text('agent').notNull(),
    // What the run was about, when it says (the lead or customer of its step or its proposal),
    // and the WhatsApp chat its run was bound to: the lead anonymisation removes the traces of
    // what it anonymises by these.
    subjectType: text('subject_type'),
    subjectId: uuid('subject_id'),
    threadId: uuid('thread_id'),
    callsJson: jsonb('calls_json').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'agent_run_traces_run_fk',
      columns: [t.runId, t.entityId],
      foreignColumns: [agentRuns.id, agentRuns.entityId],
    }),
    // One trace a run; also the index of the run's foreign key.
    unique('agent_run_traces_run_unique').on(t.runId, t.entityId),
    check('agent_run_traces_agent_check', sql`${t.agent} like 'agent:%'`),
    check(
      'agent_run_traces_subject_type_check',
      sql`${t.subjectType} in ('opportunity', 'account', 'project')`,
    ),
    check(
      'agent_run_traces_subject_check',
      sql`(${t.subjectType} is null) = (${t.subjectId} is null)`,
    ),
    check(
      'agent_run_traces_calls_check',
      sql`jsonb_typeof(${t.callsJson}) = 'array' and jsonb_array_length(${t.callsJson}) between 1 and 8 and pg_column_size(${t.callsJson}) <= 1000000`,
    ),
    // A company's traces by time: the reads on screen and the daily sweep.
    index('agent_run_traces_entity_created_idx').on(t.entityId, t.createdAt),
    // The anonymisation's removal of a lead's or customer's traces, and of a chat's.
    index('agent_run_traces_subject_idx')
      .on(t.subjectId)
      .where(sql`${t.subjectId} is not null`),
    index('agent_run_traces_thread_idx')
      .on(t.threadId)
      .where(sql`${t.threadId} is not null`),
  ],
);
// --- End of AU1 ---------------------------------------------------------------------------------

/**
 * A scored run of an eval set for one agent's prompt version (docs/05-database.md §6.9, BLUEPRINT
 * §9.3): a prompt or model change ships only with a passing run. Of no company; written only by
 * the eval runner as the table owner, read with `agents.autonomy.write` for every company.
 */
export const agentEvals = pgTable(
  'agent_evals',
  {
    id: uuid('id').primaryKey(),
    agent: text('agent').notNull(),
    promptVersion: text('prompt_version').notNull(),
    model: text('model').notNull(),
    evalSet: text('eval_set').notNull(),
    casesTotal: integer('cases_total').notNull(),
    casesPassed: integer('cases_passed').notNull(),
    score: numeric('score', { precision: 5, scale: 2 }).notNull(),
    ranAt: timestamp('ran_at', { withTimezone: true }).notNull(),
    ...timestamps,
    ...actors,
  },
  (t) => [
    check('agent_evals_agent_check', sql`${t.agent} like 'agent:%'`),
    check(
      'agent_evals_cases_check',
      sql`${t.casesTotal} > 0 and ${t.casesPassed} between 0 and ${t.casesTotal}`,
    ),
    check('agent_evals_score_check', sql`${t.score} between 0 and 100`),
    index('agent_evals_agent_ran_idx').on(t.agent, t.ranAt),
  ],
);
