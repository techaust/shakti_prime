import { z } from 'zod';
import {
  AGENT_TRACE_CALLS_MAX,
  AgentFilterReasonSchema,
  AgentRunOutcomeSchema,
  InboxSubjectTypeSchema,
  ModelIdSchema,
} from './agents';
import { EntityIdSchema, IdSchema } from './ids';
import { AgentRoleKeySchema } from './roles';

// G6 the traces an Executive reads (docs/runs/phase6/g6-phase6-exit.md point 10, question 7 (a)):
// Admin › Agents › Runs lists one company's agent runs of the last days, and a run's page shows
// each model call's masked prompt and answer as `agent_run_traces` keeps them. Read-only: nothing
// is unmasked, copied out or exported.

/** How many days back the runs list reaches: the traces' own retention. */
export const AGENT_RUNS_DAYS = 30;
/** The runs one page of the list shows. */
export const AGENT_RUNS_PAGE_SIZE = 50;

/** `agents.runs.list`: one company's runs, newest first, by agent and outcome, a page at a time. */
export const ListAgentRunsInput = z
  .object({
    entityId: EntityIdSchema,
    agent: AgentRoleKeySchema.optional(),
    outcome: AgentRunOutcomeSchema.optional(),
    cursor: z.string().max(200).optional(),
    limit: z.number().int().min(1).max(AGENT_RUNS_PAGE_SIZE).default(AGENT_RUNS_PAGE_SIZE),
  })
  .strict();
export type ListAgentRunsInput = z.input<typeof ListAgentRunsInput>;

/**
 * What a run was about, as its trace keeps it and the viewer may read it: the lead, the customer or
 * the project, by the customer's name, with a project's number.
 */
export const AgentRunSubjectDto = z
  .object({
    type: InboxSubjectTypeSchema,
    id: IdSchema,
    /** The customer whose lead or project it is, or the customer itself. */
    accountId: IdSchema,
    name: z.string(),
    projectNo: z.string().nullable(),
  })
  .strict();
export type AgentRunSubjectDto = z.infer<typeof AgentRunSubjectDto>;

/** One run as the list shows it: what it was for and how it ended, never its texts. */
export const AgentRunRowDto = z
  .object({
    runId: IdSchema,
    agent: AgentRoleKeySchema,
    purpose: z.string(),
    actionType: z.string(),
    outcome: AgentRunOutcomeSchema,
    filterReason: AgentFilterReasonSchema.nullable(),
    model: z.string().nullable(),
    createdAt: z.iso.datetime(),
    /** Whether a trace is kept for it (a run that called no model has none). */
    traced: z.boolean(),
    /**
     * What it was about; null when no trace says (none was kept, or its 30 days have passed) and
     * when the viewer does not read the record.
     */
    subject: AgentRunSubjectDto.nullable(),
  })
  .strict();
export type AgentRunRowDto = z.infer<typeof AgentRunRowDto>;

export const AgentRunPageDto = z
  .object({
    entityId: EntityIdSchema,
    items: z.array(AgentRunRowDto).max(AGENT_RUNS_PAGE_SIZE),
    nextCursor: z.string().nullable(),
  })
  .strict();
export type AgentRunPageDto = z.infer<typeof AgentRunPageDto>;

/** `agents.runs.trace`: one run of the company and its trace. */
export const ReadAgentRunTraceInput = z
  .object({ entityId: EntityIdSchema, runId: IdSchema })
  .strict();
export type ReadAgentRunTraceInput = z.infer<typeof ReadAgentRunTraceInput>;

/** One model call of the run: the masked prompt and answer, as stored. */
export const AgentRunCallDto = z
  .object({ model: ModelIdSchema, prompt: z.string(), answer: z.string() })
  .strict();
export type AgentRunCallDto = z.infer<typeof AgentRunCallDto>;

export const AgentRunTraceDto = z
  .object({
    entityId: EntityIdSchema,
    run: AgentRunRowDto,
    /** The calls in the order they were made; empty when the run keeps no trace. */
    calls: z.array(AgentRunCallDto).max(AGENT_TRACE_CALLS_MAX),
  })
  .strict();
export type AgentRunTraceDto = z.infer<typeof AgentRunTraceDto>;
