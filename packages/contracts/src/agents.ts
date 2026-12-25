import { z } from 'zod';
import { MoneySchema } from './catalogue/enums';
import { LeadQualificationFactsSchema } from './commands/crm/ingest';
import { EntityIdSchema, IdSchema } from './ids';
import { ShownTotal } from './commands/sales/quotes';
import { ConsentChannelSchema, SegmentSchema } from './crm/enums';
import { AgentRoleKeySchema } from './roles';
import { DocumentRequirementKeySchema } from './documents/index';
import { VoiceSpend } from './voice-spend';

// The agent runtime and the Agent Inbox (docs/03-roadmap-appendix/phase1.md §7.1, BLUEPRINT §9.3, SECURITY §6).

/**
 * How far an agent may go with one action type (BLUEPRINT §9.3, PRD AI-04: shadow, then approval,
 * then automatic). Shadow, below Suggest, records what the agent would propose as an action that
 * never acts and never reaches the Agent Inbox, so its proposals can be compared with what people
 * did (the shadow report, A1).
 */
export const AGENT_AUTONOMY = ['shadow', 'suggest', 'needs_approval', 'automatic'] as const;
export const AgentAutonomySchema = z.enum(AGENT_AUTONOMY);
export type AgentAutonomy = z.infer<typeof AgentAutonomySchema>;

/**
 * How one agent run ended (`agent_runs.outcome`): it proposed an action, recorded one in shadow,
 * acted on its own, found nothing to do, had what the model proposed refused by the output filter,
 * was stopped by a kill switch or its daily spend cap, found the model unavailable, or failed.
 */
export const AGENT_RUN_OUTCOMES = [
  'proposed',
  'shadowed',
  'acted',
  'nothing_to_do',
  'filtered',
  'switched_off',
  'cap_reached',
  'unavailable',
  'failed',
] as const;
export const AgentRunOutcomeSchema = z.enum(AGENT_RUN_OUTCOMES);
export type AgentRunOutcome = z.infer<typeof AgentRunOutcomeSchema>;

/** How a run's model work ended, as the runtime reports it to `agents.run.record`. */
export const AGENT_RUN_ENDINGS = [
  'completed',
  'switched_off',
  'cap_reached',
  'unavailable',
  'failed',
] as const;
export const AgentRunEndingSchema = z.enum(AGENT_RUN_ENDINGS);
export type AgentRunEnding = z.infer<typeof AgentRunEndingSchema>;

/**
 * `agent_actions.state`, the `agent_action` machine: a Needs approval suggestion is approved or
 * rejected; a Suggest one, which a person acts on themselves, is dismissed; a Shadow one is
 * recorded shadowed and never changes.
 */
export const AGENT_ACTION_STATES = [
  'proposed',
  'shadowed',
  'executed',
  'approved',
  'rejected',
  'dismissed',
] as const;
export const AgentActionStateSchema = z.enum(AGENT_ACTION_STATES);
export type AgentActionState = z.infer<typeof AgentActionStateSchema>;

/**
 * `agent_actions.overtaken_by`: what happened after a suggestion was made that had its approval
 * refused, on the rejection that followed: the step got a visit, or the project ended. Such a
 * rejection is left out of the agent's record.
 */
export const AGENT_ACTION_OVERTAKEN = ['step_visit', 'project_end'] as const;
export const AgentActionOvertakenSchema = z.enum(AGENT_ACTION_OVERTAKEN);
export type AgentActionOvertaken = z.infer<typeof AgentActionOvertakenSchema>;

/**
 * Why the deterministic output filter refused what the model proposed (`agent_runs.filter_reason`):
 * an answer that could not be read, a pipeline, candidate or person the run did not offer, a score
 * change outside its bounds, or a text field carrying a phone number, an identity number or an
 * instruction. The Concierge's filter (A3) adds a reply that is too long, links outside the
 * companies' sites, names an amount, share, rating or date nothing it read gives, makes a promise,
 * cites a rule it was not given, or cites none and is not one of the fixed forms; a callback
 * outside calling hours; and a qualification fact outside its bounds.
 */
export const AGENT_FILTER_REASONS = [
  'unreadable_answer',
  'unknown_pipeline',
  'score_out_of_bounds',
  'unknown_candidate',
  'unknown_person',
  'text_has_phone',
  'text_has_identity_number',
  'text_has_instruction',
  // The Caller Co-pilot's filter (docs/03-roadmap-appendix/phase2.md §7.3): a brief or summary
  // over its length, a fact outside its field's bounds, a follow-up outside calling hours, a
  // template the customer may not be sent, an outcome that was not offered.
  'text_too_long',
  'fact_out_of_bounds',
  'task_outside_hours',
  'template_not_allowed',
  'unknown_outcome',
  // The Concierge's filter (A3; `fact_out_of_bounds` above is shared with it).
  'reply_too_long',
  'link_not_allowed',
  'fact_not_grounded',
  'text_has_promise',
  'unknown_directive',
  'reply_not_fixed_form',
  'callback_outside_hours',
  // AG1: the Sizing & Quote agent's filter (docs/03-roadmap-appendix/phase6.md §5): a line it was
  // not offered, a quantity outside its bounds or a sized part's count changed, lines the sizing's
  // facts refuse, an amount or a word of cost in the answer, and a quote the builder would refuse.
  // The Chief of Staff's narrative (AG3) is refused by the same two for an amount, a currency or a
  // share, or a word of cost, margin, rate or price.
  'choice_not_offered',
  'quantity_out_of_bounds',
  'line_out_of_sizing_bounds',
  'amount_in_answer',
  'cost_in_answer',
  'quote_not_possible',
  // AG3: the Chief of Staff's narrative (docs/runs/phase6/ag3-chief-of-staff.md point 6) in another
  // script.
  'text_has_other_script',
  // AG2: the Orchestrator's answer chose a time it was not offered.
  'unknown_slot',
] as const;
export const AgentFilterReasonSchema = z.enum(AGENT_FILTER_REASONS);
export type AgentFilterReason = z.infer<typeof AgentFilterReasonSchema>;

/** `inbox_items.kind`: an agent's suggestion, or work routed to a person. */
export const INBOX_ITEM_KINDS = ['agent_suggestion', 'routed_work'] as const;
export const InboxItemKindSchema = z.enum(INBOX_ITEM_KINDS);
export type InboxItemKind = z.infer<typeof InboxItemKindSchema>;

/** `inbox_items.state`, the `inbox_item` machine. */
export const INBOX_ITEM_STATES = ['open', 'done'] as const;
export const InboxItemStateSchema = z.enum(INBOX_ITEM_STATES);
export type InboxItemState = z.infer<typeof InboxItemStateSchema>;

/** What an inbox item is about; AG2 adds a project (the Orchestrator's suggestions). */
export const INBOX_SUBJECT_TYPES = ['opportunity', 'account', 'project'] as const;
export const InboxSubjectTypeSchema = z.enum(INBOX_SUBJECT_TYPES);
export type InboxSubjectType = z.infer<typeof InboxSubjectTypeSchema>;

/** An action type is the name of the command the action runs (`crm.task.create`). */
export const AgentActionTypeSchema = z
  .string()
  .regex(/^[a-z][a-z_]*(\.[a-z][a-z_]*){2,3}$/)
  .max(64);

/** What a run was for, as a code (`lead_triage`), never free text. */
export const AgentPurposeSchema = z
  .string()
  .regex(/^[a-z][a-z0-9_]*$/)
  .max(40);

/** A model id as the vendor names it. */
export const ModelIdSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9.-]*$/)
  .max(64);

/** Whole paise. A daily cap fits comfortably under a billion rupees. */
export const PaiseSchema = z.number().int().min(0).max(100_000_000_000);

const Count = z.number().int().min(0).max(100_000_000);

/** `agents.inbox.approve`, `.reject` and `.dismiss`: one open suggestion of the company. */
export const InboxItemRefInput = z.object({ entityId: EntityIdSchema, itemId: IdSchema }).strict();
export type InboxItemRefInput = z.infer<typeof InboxItemRefInput>;

/** `agents.inbox.approve`: with the total of a suggested quote, from a card that shows one. */
export const ApproveInboxItemInput = InboxItemRefInput.extend({
  seen: ShownTotal.optional(),
}).strict();
export type ApproveInboxItemInput = z.infer<typeof ApproveInboxItemInput>;

/** An editable field of an action type, by name, with the value a person typed. */
export const InboxFieldNameSchema = z
  .string()
  .regex(/^[a-z][A-Za-z]*$/)
  .max(40);

/**
 * `agents.inbox.edit`: approve a suggestion with the fields a person changed; only the fields its
 * action type lets a person change, each checked again by the command it runs. No change at all
 * approves it as it was, unedited.
 */
export const EditInboxItemInput = z
  .object({
    entityId: EntityIdSchema,
    itemId: IdSchema,
    // AG1: a quote's lines are one field, as JSON (`quote_lines`), up to 40 lines of an item or
    // kit, a quantity and the works contract mark.
    changes: z
      .record(InboxFieldNameSchema, z.string().max(4_000))
      .refine((c) => Object.keys(c).length <= 10),
    /** The total of a suggested quote as the form showed it, which no quote is approved without. */
    seen: ShownTotal.optional(),
  })
  .strict();
export type EditInboxItemInput = z.infer<typeof EditInboxItemInput>;

/** `agents.inbox.complete`: routed work its person has dealt with leaves the inbox. */
export const InboxItemDoneDto = z.object({ itemId: IdSchema, state: z.literal('done') }).strict();
export type InboxItemDoneDto = z.infer<typeof InboxItemDoneDto>;

/** What a decision on an inbox item answers. */
export const InboxDecisionDto = z
  .object({
    itemId: IdSchema,
    actionId: IdSchema,
    state: z.enum(['approved', 'rejected', 'dismissed']),
    edited: z.boolean(),
  })
  .strict();
export type InboxDecisionDto = z.infer<typeof InboxDecisionDto>;

/** One of an agent's settings as it was read: both null where none is set at that level. */
export const AgentConfigAsRead = z.object({
  autonomy: AgentAutonomySchema.nullable(),
  dailySpendCapPaise: PaiseSchema.nullable(),
});
export type AgentConfigAsRead = z.infer<typeof AgentConfigAsRead>;

/**
 * `agents.config.set`: one agent's autonomy, for every action type (`actionType` null) or one,
 * and its daily spend cap, for every company (`entityId` null, in a request for every company) or
 * one. Patch-style: a field left out keeps its value, null clears it, and at least one is given. A
 * cap is set on the agent's row for every action type only. `seen` is the setting as it was read.
 */
export const SetAgentConfigInput = z
  .object({
    agent: AgentRoleKeySchema,
    actionType: AgentActionTypeSchema.nullable(),
    entityId: EntityIdSchema.nullable(),
    autonomy: AgentAutonomySchema.nullable().optional(),
    dailySpendCapPaise: PaiseSchema.nullable().optional(),
    seen: AgentConfigAsRead.strict(),
  })
  .strict()
  .refine((i) => i.autonomy !== undefined || i.dailySpendCapPaise !== undefined, {
    path: ['autonomy'],
    error: 'nothing_to_change',
  })
  .refine((i) => i.actionType === null || i.dailySpendCapPaise == null, {
    path: ['dailySpendCapPaise'],
    error: 'spend_cap_per_agent',
  });
export type SetAgentConfigInput = z.infer<typeof SetAgentConfigInput>;

/** One kind of work, or (null) all of an agent's work with no choice of its own, and what it may do. */
const AgentWorkAutonomy = z
  .object({
    actionType: AgentActionTypeSchema.nullable(),
    autonomy: AgentAutonomySchema.nullable(),
  })
  .strict();
type AgentWorkAutonomy = z.infer<typeof AgentWorkAutonomy>;
const byActionType = (a: AgentWorkAutonomy, b: AgentWorkAutonomy) =>
  (a.actionType ?? '').localeCompare(b.actionType ?? '', 'en');

/**
 * An agent's settings at one level as its page showed them: the daily spend cap, and the autonomy of
 * all its work and of each kind it may be given one for, null for none set at this level.
 */
export const AgentSettingsAsRead = z.object({
  dailySpendCapPaise: PaiseSchema.nullable(),
  autonomies: z
    .array(AgentWorkAutonomy)
    .max(20)
    .transform((all) => [...all].sort(byActionType)),
});
export type AgentSettingsAsRead = z.infer<typeof AgentSettingsAsRead>;

/**
 * `agents.settings.save`: one agent at one level (a company, or the group with `entityId` null, in
 * a request for every company), its daily spend cap and the autonomy of its action types saved
 * together. `seen` is the whole page as the person read it, and the save names only what they
 * changed; anything on the page that is no longer so refuses all of it. `actionType` null is the
 * agent's own autonomy, for each action type with none of its own.
 */
export const SaveAgentSettingsInput = z
  .object({
    agent: AgentRoleKeySchema,
    entityId: EntityIdSchema.nullable(),
    seen: AgentSettingsAsRead.strict(),
    dailySpendCapPaise: PaiseSchema.nullable().optional(),
    autonomies: z
      .array(AgentWorkAutonomy)
      .max(20)
      .refine((all) => new Set(all.map((a) => a.actionType)).size === all.length, {
        error: 'named_twice',
      }),
  })
  .strict()
  .refine((i) => i.dailySpendCapPaise !== undefined || i.autonomies.length > 0, {
    path: ['autonomies'],
    error: 'nothing_to_change',
  });
export type SaveAgentSettingsInput = z.infer<typeof SaveAgentSettingsInput>;

/**
 * `agents.killswitch.set`: stops (or lets run again) every agent (`agent` null) or one, in every
 * company (`entityId` null, in a request for every company) or one.
 */
export const SetKillSwitchInput = z
  .object({
    agent: AgentRoleKeySchema.nullable(),
    entityId: EntityIdSchema.nullable(),
    enabled: z.boolean(),
  })
  .strict();
export type SetKillSwitchInput = z.infer<typeof SetKillSwitchInput>;

/** One row of `agent_configs`. Strict. */
export const AgentConfigDto = z
  .object({
    id: IdSchema,
    agent: AgentRoleKeySchema.nullable(),
    actionType: AgentActionTypeSchema.nullable(),
    entityId: EntityIdSchema.nullable(),
    autonomy: AgentAutonomySchema.nullable(),
    dailySpendCapPaise: PaiseSchema.nullable(),
    enabled: z.boolean(),
  })
  .strict();
export type AgentConfigDto = z.infer<typeof AgentConfigDto>;

/** What `agents.settings.save` answers: the rows it wrote, one for each setting changed. */
export const SavedAgentSettingsDto = z.object({ settings: z.array(AgentConfigDto) }).strict();
export type SavedAgentSettingsDto = z.infer<typeof SavedAgentSettingsDto>;

/**
 * The action an agent proposes or takes: the command's input and what it is about. An action type
 * whose work is for someone (a task's assignee) fills them in from `assigneeId`, or requires it.
 */
export const AgentProposalSchema = z
  .object({
    input: z.record(z.string(), z.unknown()),
    subjectType: InboxSubjectTypeSchema,
    subjectId: IdSchema,
    /**
     * Who the inbox item is for: a person who works in the company, whose team there the item
     * takes; left out, anyone who acts on the company's inbox.
     */
    assigneeId: IdSchema.optional(),
  })
  .strict();
export type AgentProposal = z.infer<typeof AgentProposalSchema>;

// --- AU1: run traces (docs/03-roadmap-appendix/phase6.md §2 question 7) ------------------------
/** The longest text one field of a traced model call keeps; the rest is cut. */
export const AGENT_TRACE_TEXT_MAX = 24_000;
/** The most model calls one run's trace keeps: the first ones. */
export const AGENT_TRACE_CALLS_MAX = 8;

/** One model call of a run as the model saw it, identity numbers masked, and its masked answer. */
export const AgentTraceCallSchema = z
  .object({
    model: ModelIdSchema,
    system: z.string().max(AGENT_TRACE_TEXT_MAX),
    prompt: z.string().max(AGENT_TRACE_TEXT_MAX),
    answer: z.string().max(AGENT_TRACE_TEXT_MAX),
  })
  .strict();
export type AgentTraceCall = z.infer<typeof AgentTraceCallSchema>;
// --- End of AU1 ---------------------------------------------------------------------------------

/**
 * `agents.run.record`: an agent principal records one run for one action type, with what it cost
 * and, when the model work completed, the action it proposes or takes. The prompts and answers
 * are kept only in the run's trace (AU1, `trace`), read with `audit.read`, never on the run.
 */
export const RecordAgentRunInput = z
  .object({
    entityId: EntityIdSchema,
    agent: AgentRoleKeySchema,
    purpose: AgentPurposeSchema,
    actionType: AgentActionTypeSchema,
    model: ModelIdSchema.nullable(),
    tokensIn: Count,
    tokensOut: Count,
    costPaise: PaiseSchema,
    durationMs: Count,
    ended: AgentRunEndingSchema,
    proposal: AgentProposalSchema.optional(),
    /** The model work completed, but the output filter refused what it proposed. */
    filterReason: AgentFilterReasonSchema.optional(),
    /** AU1: each model call of the run, masked, kept in `agent_run_traces`. */
    trace: z.array(AgentTraceCallSchema).min(1).max(AGENT_TRACE_CALLS_MAX).optional(),
    /** AU1: the lead or customer the run read, named on its trace; else the proposal's. */
    subject: z.object({ type: InboxSubjectTypeSchema, id: IdSchema }).strict().optional(),
    /**
     * The recorded call the run read, kept on the run: the lead it is about can be another person's,
     * so what was made of a call is found by the call when its person's records are removed.
     */
    providerCallId: IdSchema.optional(),
    /** A chat whose messages the run read without being bound to it, named on its trace. */
    readThreadId: IdSchema.optional(),
  })
  .strict()
  .refine((i) => i.proposal === undefined || i.ended === 'completed', {
    path: ['proposal'],
    error: 'proposal_needs_completed_run',
  })
  .refine(
    (i) => i.filterReason === undefined || (i.ended === 'completed' && i.proposal === undefined),
    { path: ['filterReason'], error: 'filter_reason_needs_completed_run' },
  );
export type RecordAgentRunInput = z.infer<typeof RecordAgentRunInput>;

/** What `agents.run.record` answers. */
export const AgentRunDto = z
  .object({
    runId: IdSchema,
    outcome: AgentRunOutcomeSchema,
    actionId: IdSchema.nullable(),
    inboxItemId: IdSchema.nullable(),
  })
  .strict();
export type AgentRunDto = z.infer<typeof AgentRunDto>;

/**
 * An input of a suggestion that changes its outcome and that a person cannot edit, shown on the
 * card as it is: who the work is for (`person`, with the name when the caller reads it) or a code
 * the screen names from the action type's catalogue (`code`).
 */
export const InboxSummaryDto = z
  .object({
    name: InboxFieldNameSchema,
    kind: z.enum(['person', 'code', 'template', 'crew']),
    value: z.string().max(64).nullable(),
    /** A person's or crew's name when the caller reads it, or a WhatsApp template's label. */
    label: z.string().nullable(),
  })
  .strict();
export type InboxSummaryDto = z.infer<typeof InboxSummaryDto>;

/**
 * The kinds of an editable field: a time with its offset, text, and (AG1) a quote's lines as JSON
 * (`quote_lines`, each line read with `QuoteLineInput`) and one value of a closed list (`choice`).
 */
export const INBOX_FIELD_KINDS = ['date_time', 'text', 'quote_lines', 'choice'] as const;
export const InboxFieldKindSchema = z.enum(INBOX_FIELD_KINDS);
export type InboxFieldKind = z.infer<typeof InboxFieldKindSchema>;

/** One editable field of a suggestion as the inbox shows it. */
export const InboxFieldDto = z
  .object({
    name: InboxFieldNameSchema,
    kind: InboxFieldKindSchema,
    value: z.string().nullable(),
    /** For text: the longest value the command accepts. */
    maxLength: z.number().int().min(1).max(600).nullable(),
    /** For a choice: the values it may take, as codes; left out for every other kind. */
    options: z.array(z.string().max(64)).max(20).optional(),
  })
  .strict();
export type InboxFieldDto = z.infer<typeof InboxFieldDto>;

/**
 * AG2: what an Orchestrator suggestion about a project shows, read under the viewer's own grants
 * (null throughout without `projects.read`): the project's number, the step, how many days it is
 * late (an alert), its owner's name, the documents still missing (a request, as catalogue keys)
 * and the trip to the visit from the engineer's visit before (a visit). Nothing of the customer.
 */
export const InboxProjectDto = z
  .object({
    projectId: IdSchema,
    projectNo: z.string(),
    /** Whose project it is, by the project's own reads; null when they name nobody to the viewer. */
    customerName: z.string().nullable(),
    stepKey: z.string().nullable(),
    stepTitle: z.string().nullable(),
    daysLate: z.number().int().min(0).nullable(),
    ownerName: z.string().nullable(),
    missing: z.array(DocumentRequirementKeySchema),
    travelMin: z.number().int().min(0).nullable(),
  })
  .strict();
export type InboxProjectDto = z.infer<typeof InboxProjectDto>;

/**
 * The customer's message a drafted WhatsApp reply answers: the newest one the assistant had read, as
 * the chat keeps it (masked). `body` is null for a photo or file sent without words. `wroteAgainAt`
 * is when the customer last wrote a message the assistant had not read, null when they have not:
 * the time alone, since the chat (`threadId`) is where a person reads on.
 */
export const InboxAnsweredMessageDto = z
  .object({
    threadId: IdSchema,
    body: z.string().nullable(),
    sentAt: z.iso.datetime(),
    wroteAgainAt: z.iso.datetime().nullable(),
  })
  .strict();
export type InboxAnsweredMessageDto = z.infer<typeof InboxAnsweredMessageDto>;

/** One of the two leads a suggestion would link, as far as the caller reads it. */
export const InboxLeadDto = z
  .object({
    opportunityId: IdSchema,
    /** The stage as the company names it, and who looks after the lead; null when nobody does. */
    stageName: z.string(),
    ownerName: z.string().nullable(),
    createdAt: z.iso.datetime(),
  })
  .strict();
export type InboxLeadDto = z.infer<typeof InboxLeadDto>;

/** How far a lead handed to a person has come: nobody called it, somebody did, or it is qualified. */
export const HandedLeadStandsSchema = z.enum(['not_called', 'called', 'qualified']);
export type HandedLeadStands = z.infer<typeof HandedLeadStandsSchema>;

/**
 * What a suggestion would do, for the kinds whose summary and fields do not say it, shown as read:
 * the customer details it would save, or the two leads it would put forward as one enquiry (one
 * lead when the caller reads only that one). Of a lead handed to a person, how far it has come.
 */
export const InboxDetailsDto = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('qualification'), facts: LeadQualificationFactsSchema }).strict(),
  z
    .object({ kind: z.literal('same_enquiry'), leads: z.array(InboxLeadDto).min(1).max(2) })
    .strict(),
  z.object({ kind: z.literal('handed_lead'), stands: HandedLeadStandsSchema }).strict(),
]);
export type InboxDetailsDto = z.infer<typeof InboxDetailsDto>;

/** An open inbox item as the Agent Inbox lists it. Strict. */
export const InboxItemDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    kind: InboxItemKindSchema,
    agent: AgentRoleKeySchema.nullable(),
    actionType: AgentActionTypeSchema.nullable(),
    autonomy: AgentAutonomySchema.nullable(),
    subjectType: InboxSubjectTypeSchema,
    subjectId: IdSchema,
    /** The customer's name when the caller reads the lead or customer; null otherwise. */
    subjectName: z.string().nullable(),
    /** The customer, for a link to Account 360, when the caller reads it. */
    accountId: IdSchema.nullable(),
    assigneeId: IdSchema.nullable(),
    /**
     * AU1: the agent tried to do this on its own and the command refused it, so it waits for a
     * person: the refusal's catalogue reason (`errors.*`); null for every other suggestion.
     */
    refusalReason: z
      .string()
      .regex(/^[a-z_]{1,64}$/)
      .nullable(),
    /**
     * The Concierge's reply offers times for a visit, or gives thanks for one, whose project has
     * ended since: it is not sent (`visit_reply_project_ended`), and the card says so.
     */
    visitEnded: z.boolean(),
    /** AG2: the project a suggestion is about, when the viewer reads it; null otherwise. */
    project: InboxProjectDto.nullable(),
    /** The message a drafted reply answers, when the viewer reads the chat; null otherwise. */
    answers: InboxAnsweredMessageDto.nullable(),
    /** What the suggestion does that a person cannot change, read-only on the card. */
    summary: z.array(InboxSummaryDto),
    /** What a person may change before approving; shown read-only under Suggest. */
    fields: z.array(InboxFieldDto),
    /** Left out for a kind whose summary and fields say it all, and when the caller reads no lead. */
    details: InboxDetailsDto.optional(),
    /** Routed work only: the enquiry's interest and the note it came with. */
    segment: SegmentSchema.nullable(),
    note: z.string().nullable(),
    /** Routed work only: the channel of a consent that came with the enquiry, recorded on the customer. */
    consentChannel: ConsentChannelSchema.nullable(),
    createdAt: z.iso.datetime(),
  })
  .strict();
export type InboxItemDto = z.infer<typeof InboxItemDto>;

export const InboxPageDto = z
  .object({ items: z.array(InboxItemDto), nextCursor: z.string().nullable() })
  .strict();
export type InboxPageDto = z.infer<typeof InboxPageDto>;

/** The inbox's open items, for the count in the top bar: at most 100 are counted. */
export const INBOX_COUNT_LIMIT = 100;
export const InboxCountDto = z.object({ open: z.number().int().min(0) }).strict();
export type InboxCountDto = z.infer<typeof InboxCountDto>;

/** What the inbox groups its items by: a suggestion's action type, or work a person passed on. */
export const InboxGroupSchema = z.union([z.literal('routed_work'), AgentActionTypeSchema]);
export type InboxGroup = z.infer<typeof InboxGroupSchema>;

/** `countInboxWaiting`: every open item the caller may decide, by company and kind, none cut. */
export const InboxWaitingDto = z
  .object({
    groups: z.array(
      z
        .object({
          entityId: EntityIdSchema,
          group: InboxGroupSchema,
          open: z.number().int().min(1),
        })
        .strict(),
    ),
  })
  .strict();
export type InboxWaitingDto = z.infer<typeof InboxWaitingDto>;

/** How far back the Agent Inbox shows what was decided: today and the days before it, in India. */
export const INBOX_DECIDED_DAYS = 30;

/** What became of an item: `completed` is work passed on that a person marked done. */
export const INBOX_OUTCOMES = ['approved', 'rejected', 'dismissed', 'completed'] as const;
export const InboxOutcomeSchema = z.enum(INBOX_OUTCOMES);
export type InboxOutcome = z.infer<typeof InboxOutcomeSchema>;

/**
 * An item that was decided: what it was, whom it was about as far as the caller reads them, what
 * was done, by whom and when. Never the words that were sent, a note or a customer's message.
 */
export const InboxDecidedItemDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    group: InboxGroupSchema,
    agent: AgentRoleKeySchema.nullable(),
    outcome: InboxOutcomeSchema,
    /** Approved after the person changed it. */
    edited: z.boolean(),
    subjectType: InboxSubjectTypeSchema,
    subjectId: IdSchema,
    /** The customer, when the caller reads the lead, the customer or the project; null otherwise. */
    subjectName: z.string().nullable(),
    accountId: IdSchema.nullable(),
    /** The project's number, when it is about a project the caller reads; null otherwise. */
    projectNo: z.string().nullable(),
    decidedBy: IdSchema.nullable(),
    decidedByName: z.string().nullable(),
    decidedAt: z.iso.datetime(),
  })
  .strict();
export type InboxDecidedItemDto = z.infer<typeof InboxDecidedItemDto>;

export const InboxDecidedPageDto = z
  .object({ items: z.array(InboxDecidedItemDto), nextCursor: z.string().nullable() })
  .strict();
export type InboxDecidedPageDto = z.infer<typeof InboxDecidedPageDto>;

/** `listInboxDecided`: the last `INBOX_DECIDED_DAYS`, the latest first, keyset by time and id. */
export const ListInboxDecidedInput = z
  .object({
    cursor: z.string().max(200).optional(),
    limit: z.number().int().min(1).max(100),
  })
  .strict();
export type ListInboxDecidedInput = z.infer<typeof ListInboxDecidedInput>;

/** `listInbox`: the caller's open items, newest first, keyset by creation time and id. */
export const ListInboxInput = z
  .object({
    cursor: z.string().max(200).optional(),
    limit: z.number().int().min(1).max(100),
    /** Only the items about this lead or customer (the Co-pilot panel's suggestions). */
    subjectId: IdSchema.optional(),
    /** Only one agent's suggestions. */
    agent: AgentRoleKeySchema.optional(),
    /** Only one kind: an action type's suggestions, or work passed on. */
    group: InboxGroupSchema.optional(),
    /** Only one company's items; a company outside the request has none. */
    entityId: EntityIdSchema.optional(),
    /** Only this item, while it is open: the one an address names, wherever it stands in the list. */
    itemId: IdSchema.optional(),
  })
  .strict();
export type ListInboxInput = z.infer<typeof ListInboxInput>;

/**
 * Where a setting that applies comes from: the action type's own or the agent's, in the company
 * or for the group, or no setting at all (Suggest).
 */
export const AGENT_SETTING_SOURCES = [
  'action_company',
  'action_group',
  'agent_company',
  'agent_group',
  'default',
] as const;
export const AgentSettingSourceSchema = z.enum(AGENT_SETTING_SOURCES);
export type AgentSettingSource = z.infer<typeof AgentSettingSourceSchema>;

/** AU1: why an action type left Automatic by itself: its last days' unedited share, or a reversal. */
export const AGENT_DEMOTION_CAUSES = ['unedited_share_low', 'reversed'] as const;
export const AgentDemotionCauseSchema = z.enum(AGENT_DEMOTION_CAUSES);
export type AgentDemotionCause = z.infer<typeof AgentDemotionCauseSchema>;

/** An autonomy that applies, and where it comes from. */
export const AppliedAutonomyDto = z
  .object({
    autonomy: AgentAutonomySchema,
    source: AgentSettingSourceSchema,
    /** Automatic is stored there, and works as Needs approval while it is not available. */
    automaticHeld: z.boolean(),
  })
  .strict();
export type AppliedAutonomyDto = z.infer<typeof AppliedAutonomyDto>;

/** One action type of one agent on the agents screen. */
export const AgentActionTypeSettingDto = z
  .object({
    actionType: AgentActionTypeSchema,
    /**
     * The action type runs no command of its own (the Triage agent's pipeline and score), so it
     * stays in Shadow whatever is set.
     */
    shadowOnly: z.boolean(),
    /** The autonomy set for this action type at this level, if any. */
    autonomy: AgentAutonomySchema.nullable(),
    /** What applies here, and where it comes from. */
    effective: AppliedAutonomyDto,
    /** What would apply with no setting at this level: the empty choice. */
    inherited: AppliedAutonomyDto,
    /**
     * The promotion report's figures at this level (AU1): the Needs approval decisions the rule
     * counts in its window, approved as proposed, approved after a change and rejected, the
     * unedited share and, at a company, whether the rule holds now. No cost.
     */
    decided: z.number().int().min(0),
    unedited: z.number().int().min(0),
    edited: z.number().int().min(0),
    rejected: z.number().int().min(0),
    uneditedShare: z.number().min(0).max(1).nullable(),
    meetsRule: z.boolean(),
    /** Whether the action type may run on its own at all (AU1, `automaticAvailable()`). */
    automaticAvailable: z.boolean(),
    /** At a company, when it last went back from Automatic by itself, and why (AU1). */
    lastDemotion: z
      .object({ at: z.iso.datetime(), cause: AgentDemotionCauseSchema })
      .strict()
      .nullable(),
  })
  .strict();

/** One agent on the agents screen, for the request's company or for the group. */
/**
 * How an agent stands in one company now, from what is recorded there:
 * - `works`: its switches are on, it has a daily limit left, and its service answers;
 * - `stopped`: a person switched it off, there or for the group, it alone or with every agent;
 * - `limit_spent`: it reached a daily limit today and makes no more calls until tomorrow;
 * - `group_limit_spent`: the same, over the limit for all companies together, which one company's own
 *   limit does not lift. Whose spend it was, and how much, is never said;
 * - `service_down`: the AI service did not answer its latest runs there;
 * - `no_limit`: no daily limit applies, or one of nothing, so it makes no call at all.
 */
export const AGENT_COMPANY_STANDINGS = [
  'works',
  'stopped',
  'limit_spent',
  'group_limit_spent',
  'service_down',
  'no_limit',
] as const;

export const AgentCompanyDto = z
  .object({
    entityId: EntityIdSchema,
    standing: z.enum(AGENT_COMPANY_STANDINGS),
    /** The switch that stops it, the widest when there are several; null unless `stopped`. */
    stop: z
      .object({
        /** Every agent's switch, rather than this one's own. */
        everyAgent: z.boolean(),
        /** The group's, rather than the company's. */
        everyCompany: z.boolean(),
        /** Who switched it off and when; null for a stop from before that was recorded. */
        by: z.string().nullable(),
        at: z.iso.datetime().nullable(),
      })
      .strict()
      .nullable(),
    /** How many of its latest runs there ended without the AI service; null when none did. */
    unanswered: z
      .object({ runs: z.number().int().min(1), of: z.number().int().min(1) })
      .strict()
      .nullable(),
  })
  .strict();
export type AgentCompanyDto = z.infer<typeof AgentCompanyDto>;

export const AgentSettingDto = z
  .object({
    agent: AgentRoleKeySchema,
    /** This agent's own switch at this level. */
    enabled: z.boolean(),
    /** Whether any switch (every agent, this agent, this company) stops it here. */
    stopped: z.boolean(),
    /** The agent's autonomy set at this level, if any. */
    autonomy: AgentAutonomySchema.nullable(),
    /** What applies to an action type with no setting of its own, and where it comes from. */
    effective: AppliedAutonomyDto,
    /** What would apply with no setting at this level: the empty choice. */
    inherited: AppliedAutonomyDto,
    /** The daily spend cap set at this level, if any. */
    dailySpendCapPaise: PaiseSchema.nullable(),
    /** At a company, the group's cap, which applies as well: a call passes neither. */
    groupCapPaise: PaiseSchema.nullable(),
    /** How it stands in each company of the request, one when one is viewed. */
    companies: z.array(AgentCompanyDto),
    spentTodayPaise: PaiseSchema,
    runsToday: z.number().int().min(0),
    actionTypes: z.array(AgentActionTypeSettingDto),
  })
  .strict();
export type AgentSettingDto = z.infer<typeof AgentSettingDto>;

/** AU1: the agents screen at one company the caller works in, or at the level being viewed. */
export const AgentSettingsInput = z.object({ entityId: EntityIdSchema.optional() }).strict();
export type AgentSettingsInput = z.infer<typeof AgentSettingsInput>;

/** The agents screen: every agent at one level (one company, or the group). */
export const AgentSettingsDto = z
  .object({
    entityId: EntityIdSchema.nullable(),
    /** The switch for every agent at this level. */
    allEnabled: z.boolean(),
    /** The promotion rule the figures are held to (AU1, the agents' defaults). */
    promotionRule: z
      .object({
        windowDays: z.number().int().min(1),
        minDecided: z.number().int().min(1),
        minUneditedShare: z.number().min(0).max(1),
      })
      .strict(),
    /** When an Automatic action type goes back to Needs approval by itself (AU1). */
    demotionRule: z
      .object({ windowDays: z.number().int().min(1), minUneditedShare: z.number().min(0).max(1) })
      .strict(),
    agents: z.array(AgentSettingDto),
    /**
     * The action types whose record in a company of the request meets the promotion rule while they
     * still ask there: each waits for an Executive's sign-off.
     */
    earned: z.array(
      z
        .object({
          entityId: EntityIdSchema,
          agent: AgentRoleKeySchema,
          actionType: AgentActionTypeSchema,
          decided: z.number().int().min(1),
          unedited: z.number().int().min(1),
        })
        .strict(),
    ),
    /** The request is for every active company, as a setting of the group's level needs. */
    coversGroup: z.boolean(),
    /** Talk to Shakti: what it cost at this level, and whether the group's stop switch is on. */
    voice: VoiceSpend.extend({ stopped: z.boolean() }).strict(),
  })
  .strict();
export type AgentSettingsDto = z.infer<typeof AgentSettingsDto>;

/**
 * What the agents spent at the level viewed, as the assistants' page heads it, in rupees (IST days):
 * today beside the most the daily limits let them spend there (null when no agent has one), and
 * this month so far beside last month up to the end of the same day of the month (its last day when
 * last month was shorter). Talk to Shakti's own spend is not in it.
 */
export const AgentSpendSummaryDto = z
  .object({
    /** The company, or null for every company of the request together. */
    entityId: EntityIdSchema.nullable(),
    today: MoneySchema,
    dailyLimit: MoneySchema.nullable(),
    monthToDate: MoneySchema,
    lastMonthToSameDay: MoneySchema,
  })
  .strict();
export type AgentSpendSummaryDto = z.infer<typeof AgentSpendSummaryDto>;

// --- AU1: promotion, Automatic and demotion (docs/03-roadmap-appendix/phase6.md §5) -------------

/** A share between 0 and 1, kept to four places; null when there is nothing to divide. */
const ShareSchema = z.number().min(0).max(1).nullable();

/**
 * One agent's record with one action type in one company over the promotion window (the agents'
 * defaults): its runs, and the decisions people took on its Needs approval suggestions. No cost.
 */
export const PromotionFiguresDto = z
  .object({
    agent: AgentRoleKeySchema,
    actionType: AgentActionTypeSchema,
    /** Runs recorded for the action type in the window, whatever became of them. */
    runs: Count,
    /** Needs approval suggestions approved or rejected in the window. */
    decided: Count,
    /** Of those, approved as proposed. */
    unedited: Count,
    /** Of those, approved after a change. */
    edited: Count,
    rejected: Count,
    /** `unedited` over `decided`; null with no decision. */
    uneditedShare: ShareSchema,
    /** Whether the figures meet the promotion rule now. */
    meetsRule: z.boolean(),
    /** Whether the action type may run on its own at all (it runs a command an agent may run). */
    automaticAvailable: z.boolean(),
  })
  .strict();
export type PromotionFiguresDto = z.infer<typeof PromotionFiguresDto>;

/** The promotion report of one company: every agent's action types, with the rule it is held to. */
export const PromotionReportDto = z
  .object({
    entityId: EntityIdSchema,
    windowDays: z.number().int().min(1),
    minDecided: z.number().int().min(1),
    minUneditedShare: z.number().min(0).max(1),
    rows: z.array(PromotionFiguresDto),
  })
  .strict();
export type PromotionReportDto = z.infer<typeof PromotionReportDto>;

/** `agents.promotion.signoff`: one agent's action type in one company moves to Automatic. */
export const SignOffPromotionInput = z
  .object({
    entityId: EntityIdSchema,
    agent: AgentRoleKeySchema,
    actionType: AgentActionTypeSchema,
  })
  .strict();
export type SignOffPromotionInput = z.infer<typeof SignOffPromotionInput>;

/** What the sign-off answers: the setting it made and the figures it saw. */
export const PromotionSignoffDto = z
  .object({
    configId: IdSchema,
    entityId: EntityIdSchema,
    agent: AgentRoleKeySchema,
    actionType: AgentActionTypeSchema,
    autonomy: z.literal('automatic'),
    decided: Count,
    unedited: Count,
    uneditedShare: ShareSchema,
  })
  .strict();
export type PromotionSignoffDto = z.infer<typeof PromotionSignoffDto>;

/** `agents.autonomy.demote_check`: the nightly check of one company's Automatic action types. */
export const CheckDemotionsInput = z.object({ entityId: EntityIdSchema }).strict();
export type CheckDemotionsInput = z.infer<typeof CheckDemotionsInput>;

export const DemotionCheckDto = z.object({ checked: Count, demoted: Count }).strict();
export type DemotionCheckDto = z.infer<typeof DemotionCheckDto>;

/**
 * `agents.reversal.note`: a person's undo, cancel or reject of what an action type made
 * (`resultId`, the task, lead or card), run inside that person's own command.
 */
export const NoteReversalInput = z
  .object({
    entityId: EntityIdSchema,
    actionType: AgentActionTypeSchema,
    resultId: IdSchema,
  })
  .strict();
export type NoteReversalInput = z.infer<typeof NoteReversalInput>;

export const ReversalNoteDto = z.object({ demoted: z.boolean() }).strict();
export type ReversalNoteDto = z.infer<typeof ReversalNoteDto>;
