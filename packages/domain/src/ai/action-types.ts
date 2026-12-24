import {
  AGENT_PRINCIPAL_IDS,
  CHIEF_COMPOSE_ACTION_TYPE,
  ChiefComposeProposalInput,
  CONCIERGE_REPLY_MAX,
  ConciergeReplyProposalInput,
  DomainError,
  OrchestratorVisitProposalInput,
  QUOTE_MAX_LINES,
  QuoteLineInput,
  SubsidySchemeSchema,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  TRIAGE_ACTION_TYPES,
  TriagePipelineProposalInput,
  TriageScoreProposalInput,
  type AgentAutonomy,
  type AgentRoleKey,
  type InboxFieldDto,
  type InboxSubjectType,
  type InboxSummaryDto,
} from '@shakti/contracts';
import { z } from 'zod';
import type { AnyCommand, Requirement } from '../command/define-command';
import { suggestDuplicate } from '../commands/crm/duplicates';
import { assignOpportunity } from '../commands/crm/assign-opportunity';
import { setLeadQualification } from '../commands/crm/lead-qualification';
import { createTask } from '../commands/crm/tasks';
import { requestTemplate } from '../commands/messaging/template-request';
import { sendWhatsAppReply } from '../commands/messaging/reply';
import { requestDocuments } from '../commands/documents/request';
import { proposeSlot } from '../commands/projects/schedule-slots';
import { alertLateStep } from '../commands/projects/sla-alerts';
import { createQuote } from '../commands/sales/create-quote';
import { AGENT_DEFAULTS } from './agent-defaults';
import { reversalOf } from './reversals';

// The actions an agent may propose or take (docs/03-roadmap-appendix/phase1.md §7.1, §9). An action
// type is the name of the command the action runs: approving it runs that command as the person who
// approves, and Automatic (AU1, from the Executive's sign-off) runs it as the agent. A shadow-only kind runs no command
// (no command moves a lead between pipelines or changes a score by hand): it is only ever recorded
// in Shadow, whatever autonomy is set. Each agent named here must hold the permissions the action
// needs itself. Only one is a command for people only, the Co-pilot's WhatsApp template
// (`personOnly()`): a person approves it and it runs as them; it never runs as the agent, whatever
// autonomy is set (`action-types.test.ts`).

/** A field of a suggestion a person may change before approving it (`agents.inbox.edit`). */
export interface EditableField {
  name: string;
  kind: InboxFieldDto['kind'];
  /** For text: the longest value the command accepts, which the edit form keeps to. */
  maxLength?: number;
  /** For a choice: the values it may take. */
  options?: readonly string[];
}

/** An input that changes the outcome and that a person cannot change: shown read-only. */
export interface SummaryField {
  name: string;
  kind: InboxSummaryDto['kind'];
}

export interface AgentActionType {
  /** The action type: the command's name, or a shadow-only kind's own. */
  name: string;
  /** The command the action runs; undefined for a shadow-only kind, which never runs. */
  command: AnyCommand | undefined;
  /** What a proposal's input must be: the command's input, or the shadow-only kind's. */
  input: z.ZodType;
  /** The permissions the agent itself must hold to propose it, the first the command's own. */
  requirements: readonly [Requirement, ...Requirement[]];
  /** The agents that may propose or take it. */
  agents: readonly AgentRoleKey[];
  /** What an inbox item for it is about. */
  subjectType: InboxSubjectType;
  /** The input key holding the subject's id. */
  subjectKey: string;
  /**
   * The input key naming the person the work is for, when the command has one: filled from the
   * proposal's assignee when the agent leaves it out, required, and never an agent or the workers.
   */
  assigneeKey?: string;
  /** Every other input that changes the outcome, shown read-only on the inbox card. */
  summary: readonly SummaryField[];
  editable: readonly EditableField[];
  /**
   * The command input that takes the action's own id when a person approves it, so what it makes
   * is marked as the agent's draft (`messaging.reply.send`'s `draftedByAgentActionId`), or is held
   * to the agent's own rule although a person runs it (`projects.slot.propose`'s `agentActionId`).
   * The proposal itself never names it: the approval fills it in.
   */
  actionIdKey?: string;
}

type Details = Omit<AgentActionType, 'name' | 'command' | 'input' | 'requirements'>;

/** An action type that runs a command: named by it, with its input and its permissions. */
function commanded(command: AnyCommand, details: Details): AgentActionType {
  const permission = command.permission;
  if (typeof permission !== 'string') {
    throw new DomainError('internal', `${command.name} names its permission by input`);
  }
  return {
    name: command.name,
    command,
    input: command.input,
    requirements: [
      { permission, minScope: command.minScope ?? 'own' },
      ...(command.alsoRequires ?? []),
    ],
    ...details,
  };
}

/** A shadow-only kind: recorded in Shadow under the permission it names, never run. */
function shadowOnly(
  name: string,
  input: z.ZodType,
  requirement: Requirement,
  details: Details,
): AgentActionType {
  return { name, command: undefined, input, requirements: [requirement], ...details };
}

/** The Triage agent's proposals are about a lead and are for nobody in particular. */
const ABOUT_A_LEAD = { subjectType: 'opportunity', subjectKey: 'opportunityId' } as const;

export const AGENT_ACTION_TYPES: Readonly<Record<string, AgentActionType>> = Object.fromEntries(
  [
    // --- The Caller Co-pilot (A2, docs/03-roadmap-appendix/phase2.md §7.3) ---------------------
    // A follow-up on a lead (the Caller Co-pilot's follow-up tasks, SECURITY §3.3), for the lead's
    // owner, inside calling hours (`filterCopilotOutput()`), and the Concierge's callback for the
    // lead's owner (A3).
    commanded(createTask, {
      agents: ['agent:copilot', 'agent:concierge'],
      subjectType: 'opportunity',
      subjectKey: 'opportunityId',
      assigneeKey: 'assigneeId',
      summary: [
        { name: 'assigneeId', kind: 'person' },
        { name: 'kind', kind: 'code' },
      ],
      editable: [
        { name: 'dueAt', kind: 'date_time' },
        { name: 'title', kind: 'text', maxLength: 80 },
      ],
    }),
    // The qualification facts heard in a recorded call (the Co-pilot) or written in a WhatsApp
    // chat (the Concierge, A3), each within its field's bounds; for no one in particular, so
    // whoever acts on the lead's company inbox decides.
    commanded(setLeadQualification, {
      agents: ['agent:copilot', 'agent:concierge'],
      subjectType: 'opportunity',
      subjectKey: 'opportunityId',
      summary: [],
      editable: [],
    }),
    // A WhatsApp nurture message or quote-expiry nudge from an approved template with no blanks,
    // for the customer of a lead in nurture or with a quote about to expire; approved, the person
    // queues it under their own messaging grant.
    commanded(requestTemplate, {
      agents: ['agent:copilot'],
      subjectType: 'opportunity',
      subjectKey: 'opportunityId',
      summary: [
        { name: 'templateName', kind: 'template' },
        { name: 'occasion', kind: 'code' },
      ],
      editable: [],
    }),
    // --- End of the Caller Co-pilot ------------------------------------------------------------
    // The Triage agent (A1, SECURITY §3.3): who should take a new lead, among the people of the
    // company who work on leads. The item, under Suggest or Needs approval, is for whoever acts
    // on the company's inbox, never the person proposed.
    commanded(assignOpportunity, {
      agents: ['agent:triage'],
      ...ABOUT_A_LEAD,
      summary: [{ name: 'ownerId', kind: 'person' }],
      editable: [],
    }),
    // Two open leads of one customer and segment that D1 already put forward, which the agent
    // would link as one enquiry.
    commanded(suggestDuplicate, {
      agents: ['agent:triage'],
      ...ABOUT_A_LEAD,
      summary: [],
      editable: [],
    }),
    // The WhatsApp Concierge (A3, docs/03-roadmap-appendix/phase2.md §7.2): an in-window reply on
    // the thread its run is bound to, sent by the person who approves it and marked as the
    // assistant's draft, about the thread's customer. Its qualification facts and its callback are
    // `crm.lead.qualification.set` and `crm.task.create` above. A person may change the reply's
    // words before sending it.
    {
      ...commanded(sendWhatsAppReply, {
        agents: ['agent:concierge'],
        subjectType: 'account',
        subjectKey: 'accountId',
        summary: [],
        editable: [{ name: 'body', kind: 'text', maxLength: CONCIERGE_REPLY_MAX }],
        actionIdKey: 'draftedByAgentActionId',
      }),
      input: ConciergeReplyProposalInput,
    },
    // --- AG2 the Project Orchestrator (docs/03-roadmap-appendix/phase6.md §5) -----------------
    // A visit to a project's step waiting for one, at a free time of the slot finder: proposed
    // only, so a person confirms it on the board; never over a conflict (no `overrideReason`).
    // The engineer or crew is read-only; a person may move the start and end before approving.
    // For the project's owner, else the company's inbox.
    {
      ...commanded(proposeSlot, {
        agents: ['agent:orchestrator'],
        subjectType: 'project',
        subjectKey: 'projectId',
        summary: [
          { name: 'engineerId', kind: 'person' },
          { name: 'crewId', kind: 'crew' },
        ],
        editable: [
          { name: 'startsAt', kind: 'date_time' },
          { name: 'endsAt', kind: 'date_time' },
        ],
        actionIdKey: 'agentActionId',
      }),
      input: OrchestratorVisitProposalInput,
    },
    // A step's missing documents asked of the customer on the approved template (J7): people
    // only, so it runs as the person who approves it and never on the agent's own.
    commanded(requestDocuments, {
      agents: ['agent:orchestrator'],
      subjectType: 'project',
      subjectKey: 'projectId',
      summary: [{ name: 'stepKey', kind: 'code' }],
      editable: [],
    }),
    // A step past its days, told to the project's owner; for the company's inbox, never the
    // owner it is about.
    commanded(alertLateStep, {
      agents: ['agent:orchestrator'],
      subjectType: 'project',
      subjectKey: 'projectId',
      summary: [],
      editable: [],
    }),
    // --- End of AG2 ----------------------------------------------------------------------------
    // --- AG1: the Sizing & Quote agent (docs/03-roadmap-appendix/phase6.md §5) -----------------
    // A draft quote for a lead a person sized, at the customer's tier prices, for the lead's owner
    // (or the company's inbox when the lead has none). Approved, the person makes the draft; under
    // Automatic the agent makes it, never sends it, and the person's withdraw undoes it
    // (`REVERSALS`). A person may change the lines and the subsidy scheme before approving.
    commanded(createQuote, {
      agents: ['agent:sizing'],
      ...ABOUT_A_LEAD,
      summary: [{ name: 'scheme', kind: 'code' }],
      editable: [
        { name: 'lines', kind: 'quote_lines' },
        { name: 'scheme', kind: 'choice', options: SubsidySchemeSchema.options },
      ],
    }),
    // --- End of AG1 ----------------------------------------------------------------------------
    shadowOnly(
      TRIAGE_ACTION_TYPES.pipeline,
      TriagePipelineProposalInput,
      { permission: 'crm.lead.write', minScope: 'entity' },
      { agents: ['agent:triage'], ...ABOUT_A_LEAD, summary: [], editable: [] },
    ),
    shadowOnly(
      TRIAGE_ACTION_TYPES.score,
      TriageScoreProposalInput,
      { permission: 'crm.lead.write', minScope: 'entity' },
      { agents: ['agent:triage'], ...ABOUT_A_LEAD, summary: [], editable: [] },
    ),
    // AG3: the Chief of Staff's morning briefing (docs/runs/phase6/ag3-chief-of-staff.md point 8),
    // a kind of run of its own that proposes nothing: no input parses, so its subject fields are
    // never used; it names a customer, the narrowest subject an inbox item allows.
    shadowOnly(
      CHIEF_COMPOSE_ACTION_TYPE,
      ChiefComposeProposalInput,
      { permission: 'reports.read', minScope: 'entity' },
      {
        agents: ['agent:chief'],
        subjectType: 'account',
        subjectKey: 'accountId',
        summary: [],
        editable: [],
      },
    ),
  ].map((t) => [t.name, t]),
);

/** The action type, or `validation_failed` with `agent_action_unknown`. */
export function actionTypeOf(name: string): AgentActionType {
  const found = Object.hasOwn(AGENT_ACTION_TYPES, name) ? AGENT_ACTION_TYPES[name] : undefined;
  if (found === undefined) {
    throw new DomainError('validation_failed', `no agent action type ${name}`, {
      reason: 'agent_action_unknown',
    });
  }
  return found;
}

/**
 * Whether an action type's command is for people only: it runs when a person approves it, as that
 * person, and never as the agent, so it is never taken on the agent's own (Automatic files it for
 * approval instead).
 */
export function personOnly(type: AgentActionType): boolean {
  return type.command?.peopleOnly === true;
}

/** Whether an action type is only ever recorded in Shadow (it runs no command). */
export function isShadowOnly(name: string): boolean {
  return Object.hasOwn(AGENT_ACTION_TYPES, name) && AGENT_ACTION_TYPES[name]?.command === undefined;
}

/** The principals no work may be for: the agents and the event workers. */
const SERVICE_PRINCIPALS: ReadonlySet<string> = new Set([
  ...Object.values(AGENT_PRINCIPAL_IDS),
  SYSTEM_WORKERS_PRINCIPAL_ID,
]);

/**
 * The proposal's input with the person the work is for filled in from the inbox item's assignee
 * when the agent left it out. Undefined when the action type names such a person and nobody is
 * named, the two differ, or a service principal is named (`agent_proposal_invalid`).
 */
export function withAssignee(
  type: AgentActionType,
  input: Readonly<Record<string, unknown>>,
  itemAssigneeId: string | undefined,
): Record<string, unknown> | undefined {
  const key = type.assigneeKey;
  if (key === undefined) return { ...input };
  const named = input[key];
  if (named !== undefined && typeof named !== 'string') return undefined;
  if (named !== undefined && itemAssigneeId !== undefined && named !== itemAssigneeId) {
    return undefined;
  }
  const assignee = named ?? itemAssigneeId;
  if (assignee === undefined || SERVICE_PRINCIPALS.has(assignee)) return undefined;
  return { ...input, [key]: assignee };
}

/** The key a WhatsApp template's label is found under in `summaryFields()`'s labels. */
export const templateLabelKey = (entityId: number, name: string): string =>
  `template:${String(entityId)}:${name}`;

/**
 * The read-only inputs of an action, as the inbox shows them. `labels` holds people's names by id
 * and WhatsApp templates' labels by `templateLabelKey()` of the input's company.
 */
export function summaryFields(
  type: AgentActionType,
  input: Readonly<Record<string, unknown>>,
  labels: ReadonlyMap<string, string>,
): InboxSummaryDto[] {
  const entityId = typeof input.entityId === 'number' ? input.entityId : undefined;
  return type.summary.map((field) => {
    const raw = input[field.name];
    const value = typeof raw === 'string' && raw.length <= 64 ? raw : null;
    let label: string | null = null;
    if (value !== null && (field.kind === 'person' || field.kind === 'crew')) {
      label = labels.get(value) ?? null;
    }
    if (value !== null && field.kind === 'template' && entityId !== undefined) {
      label = labels.get(templateLabelKey(entityId, value)) ?? null;
    }
    return { name: field.name, kind: field.kind, value, label };
  });
}

/** The editable fields of an action's input, as the inbox shows them. */
export function editableFields(
  type: AgentActionType,
  input: Readonly<Record<string, unknown>>,
): InboxFieldDto[] {
  return type.editable.map((field) => {
    const value = input[field.name];
    return {
      name: field.name,
      kind: field.kind,
      // A quote's lines are shown as the JSON a person's edit sends back (AG1).
      value:
        typeof value === 'string'
          ? value
          : field.kind === 'quote_lines' && Array.isArray(value)
            ? JSON.stringify(value)
            : null,
      maxLength: field.maxLength ?? null,
      ...(field.options === undefined ? {} : { options: [...field.options] }),
    };
  });
}

/** A quote's lines as a person's edit sends them (AG1): JSON, each line a `QuoteLineInput`. */
const EditedQuoteLines = z.array(QuoteLineInput).min(1).max(QUOTE_MAX_LINES);

/** A change that is not a value of its field's kind. */
const notOfKind = (name: string, message: string) =>
  new DomainError('validation_failed', `${name} ${message}`, {
    issues: [{ path: `changes.${name}`, message: 'invalid' }],
  });

/** A quote's lines from a person's edit, or `validation_failed`. */
function editedQuoteLines(name: string, value: string): unknown[] {
  let raw: unknown;
  try {
    raw = JSON.parse(value);
  } catch {
    throw notOfKind(name, 'is not a list of quote lines');
  }
  const parsed = EditedQuoteLines.safeParse(raw);
  if (!parsed.success) throw notOfKind(name, 'is not a list of quote lines');
  return parsed.data;
}

/** A time with its date, its hour and minute, and its offset from UTC (`Z` or `+05:30`). */
const TIME_WITH_OFFSET =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * The input with a person's changes applied: only the editable fields, each a value of its kind,
 * a time only with its offset. The command the action runs checks the result again.
 */
export function applyEdits(
  type: AgentActionType,
  input: Readonly<Record<string, unknown>>,
  changes: Readonly<Record<string, string>>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...input };
  const cleared = new Set<string>();
  for (const [name, raw] of Object.entries(changes)) {
    const field = type.editable.find((f) => f.name === name);
    if (field === undefined) {
      throw new DomainError('validation_failed', `${name} cannot be changed`, {
        reason: 'agent_field_not_editable',
        issues: [{ path: `changes.${name}`, message: 'agent_field_not_editable' }],
      });
    }
    const value = raw.trim();
    if (field.kind === 'date_time') {
      if (!TIME_WITH_OFFSET.test(value) || Number.isNaN(Date.parse(value))) {
        throw new DomainError('validation_failed', `${name} is not a time with its offset`, {
          issues: [{ path: `changes.${name}`, message: 'invalid' }],
        });
      }
      out[name] = new Date(value).toISOString();
    } else if (field.kind === 'quote_lines') {
      out[name] = editedQuoteLines(name, value);
    } else if (field.kind === 'choice') {
      if (!(field.options ?? []).includes(value)) throw notOfKind(name, 'is not one of its values');
      out[name] = value;
    } else if (value === '') {
      cleared.add(name);
    } else {
      out[name] = value;
    }
  }
  return Object.fromEntries(Object.entries(out).filter(([key]) => !cleared.has(key)));
}

/**
 * A quote's lines as a set (AG1): each line's item or kit, its quantity as a number and its works
 * contract mark, sorted, so the same lines in another order or with `2.0` for `2` are the same.
 */
function lineSet(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const keys: string[] = [];
  for (const line of value as unknown[]) {
    if (line === null || typeof line !== 'object') return undefined;
    const l = line as { itemId?: unknown; kitId?: unknown; qty?: unknown; worksContract?: unknown };
    const qty = typeof l.qty === 'string' || typeof l.qty === 'number' ? Number(l.qty) : NaN;
    const source =
      typeof l.itemId === 'string'
        ? `item:${l.itemId}`
        : typeof l.kitId === 'string'
          ? `kit:${l.kitId}`
          : '';
    keys.push(`${source}|${String(qty)}|${String(l.worksContract === true)}`);
  }
  return keys.sort();
}

/**
 * Whether two values of a field are the same: times as instants, a quote's lines as a set, text
 * as written.
 */
function sameValue(field: EditableField, a: unknown, b: unknown): boolean {
  if (a === undefined || b === undefined) return a === b;
  if (field.kind === 'date_time' && typeof a === 'string' && typeof b === 'string') {
    return Date.parse(a) === Date.parse(b);
  }
  if (field.kind === 'quote_lines') {
    const [x, y] = [lineSet(a), lineSet(b)];
    return x !== undefined && x.join('\n') === y?.join('\n');
  }
  return a === b;
}

/** Whether a person's edit changed any editable field of the proposed input. */
export function wasEdited(
  type: AgentActionType,
  proposed: Readonly<Record<string, unknown>>,
  decided: Readonly<Record<string, unknown>>,
): boolean {
  return type.editable.some((f) => !sameValue(f, proposed[f.name], decided[f.name]));
}

/**
 * Whether an action type may run on its own under Automatic at all (AU1): it runs a command, the
 * command is not for people only, and a person's undo of what it makes is named (`REVERSALS`), so
 * the undo can demote it.
 */
export function automaticAvailable(type: AgentActionType): boolean {
  return type.command !== undefined && !personOnly(type) && reversalOf(type.name) !== undefined;
}

/**
 * Whether an action type's record in one company allows Automatic under the promotion rule
 * (`AGENT_DEFAULTS.promotion`): enough Needs approval decisions in the window, and enough of them
 * approved without an edit.
 */
export function automaticEarned(decided: number, approvedUnedited: number): boolean {
  const rule = AGENT_DEFAULTS.promotion;
  return decided >= rule.minDecided && approvedUnedited >= rule.minUneditedShare * decided;
}

/** The autonomy that applies when no setting names one: the agent only suggests. */
export const DEFAULT_AUTONOMY: AgentAutonomy = 'suggest';

/**
 * The autonomy an agent starts at when no setting names one (`AGENT_DEFAULTS.startingAutonomy`):
 * the Triage agent in Shadow, every other agent at Suggest.
 */
export function startingAutonomy(agent: AgentRoleKey): AgentAutonomy {
  const starting: Partial<Record<AgentRoleKey, AgentAutonomy>> = AGENT_DEFAULTS.startingAutonomy;
  return starting[agent] ?? DEFAULT_AUTONOMY;
}
