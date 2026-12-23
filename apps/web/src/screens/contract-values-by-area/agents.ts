import type {
  AgentActionState,
  AgentAutonomy,
  AgentDemotionCause,
  AgentFilterReason,
  AgentRoleKey,
  AgentRunOutcome,
  AgentSettingSource,
  TriageProposalKind,
} from '@shakti/contracts';

// The agents: the contract values browser code reads (see `contract-values.ts`).

/** The agents (docs/07-security.md §3.3), in the order the agents screen lists them. */
export const AGENT_ROLES = [
  'agent:triage',
  'agent:concierge',
  'agent:copilot',
  'agent:sizing',
  'agent:orchestrator',
  'agent:chief',
] as const satisfies readonly AgentRoleKey[];

/** How far an agent may go with one action type (BLUEPRINT §9.3). */
export const AGENT_AUTONOMY_LEVELS = [
  'shadow',
  'suggest',
  'needs_approval',
  'automatic',
] as const satisfies readonly AgentAutonomy[];

/** What became of an action an agent proposed or took. */
export const AGENT_ACTION_STATE_VALUES = [
  'proposed',
  'shadowed',
  'executed',
  'approved',
  'rejected',
  'dismissed',
] as const satisfies readonly AgentActionState[];

/** Where a setting that applies comes from, as the agents screen names it. */
export const AGENT_SETTING_SOURCE_VALUES = [
  'action_company',
  'action_group',
  'agent_company',
  'agent_group',
  'default',
] as const satisfies readonly AgentSettingSource[];

/** How an agent run ended. */
export const AGENT_RUN_OUTCOME_VALUES = [
  'proposed',
  'shadowed',
  'acted',
  'nothing_to_do',
  'filtered',
  'switched_off',
  'cap_reached',
  'unavailable',
  'failed',
] as const satisfies readonly AgentRunOutcome[];

/** Why the Triage agent's output filter refused a proposal, each named under `agents.filterReason`. */
export const AGENT_FILTER_REASON_VALUES = [
  'unreadable_answer',
  'unknown_pipeline',
  'score_out_of_bounds',
  'unknown_candidate',
  'unknown_person',
  'text_has_phone',
  'text_has_identity_number',
  'text_has_instruction',
  'text_too_long',
  'fact_out_of_bounds',
  'task_outside_hours',
  'template_not_allowed',
  'unknown_outcome',
  'reply_too_long',
  'link_not_allowed',
  'fact_not_grounded',
  'text_has_promise',
  'unknown_directive',
  'reply_not_fixed_form',
  'callback_outside_hours',
  // AG1: the Sizing & Quote agent's filter (AG3's Chief of Staff uses the amount and cost ones too).
  'choice_not_offered',
  'quantity_out_of_bounds',
  'line_out_of_sizing_bounds',
  'amount_in_answer',
  'cost_in_answer',
  'quote_not_possible',
  // AG3: the Chief of Staff's narrative.
  'text_has_other_script',
  // AG2: the Orchestrator chose a visit time it was not offered.
  'unknown_slot',
] as const satisfies readonly AgentFilterReason[];

/** AU1: why an action type left Automatic by itself, each named under `agents.demotionCause`. */
export const AGENT_DEMOTION_CAUSE_VALUES = [
  'unedited_share_low',
  'reversed',
] as const satisfies readonly AgentDemotionCause[];

/** The kinds of proposal the Triage agent makes, each named under `agents.shadow.kinds`. */
export const TRIAGE_PROPOSAL_KIND_VALUES = [
  'pipeline',
  'score',
  'duplicate',
  'assignee',
] as const satisfies readonly TriageProposalKind[];

/** The longest period the shadow report covers, in days (`SHADOW_REPORT_MAX_DAYS`). */
export const SHADOW_REPORT_MAX_DAYS_VALUE = 92;

/** An agent's role key without its `agent:` prefix: the key of its name under `agents.names`. */
export function agentNameKey(agent: (typeof AGENT_ROLES)[number]): AgentNameKey {
  return agent.slice('agent:'.length) as AgentNameKey;
}

export type AgentNameKey = 'triage' | 'concierge' | 'copilot' | 'sizing' | 'orchestrator' | 'chief';
