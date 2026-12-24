import {
  AGENT_RUNS_DAYS,
  AgentFilterReasonSchema,
  AgentRunPageDto,
  AgentRunTraceDto,
  AgentTraceCallSchema,
  DomainError,
  IdSchema,
  ListAgentRunsInput,
  ReadAgentRunTraceInput,
  type AgentRunRowDto,
  type AgentRunSubjectDto,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission, isAgent } from '../../command/run-command';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

// G6 the traces an Executive reads (docs/runs/phase6/g6-phase6-exit.md point 10, question 7 (a)):
// Admin › Agents › Runs and a run's trace. Both read under the viewer's own policies: the runs
// with the agent controls (`agent_runs_read`), the traces with the audit trail
// (`agent_run_traces_read`, `audit.read`). Each also needs the Executive's agent control
// (`agents.autonomy.write`), so a General Manager, who reads the audit trail and stops agents but
// sets no autonomy, does not open them. Nothing is unmasked: the texts are as the run stored them.

/**
 * The traces' reader: a person (never an agent) with `audit.read` and `agents.autonomy.write` at
 * the company, in a request for it.
 */
export function checkTraceReader(ctx: Pick<Ctx, 'principal' | 'entityIds'>, entityId: number) {
  if (isAgent(ctx.principal)) throw new DomainError('forbidden', 'the traces are for people');
  checkPermission(ctx.principal, 'audit.read', 'entity');
  checkPermission(ctx.principal, 'agents.autonomy.write', 'entity');
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'the company is not in this request');
  }
}

const Cursor = z.object({ t: z.string().max(40), id: IdSchema }).strict();
const PG_TIME = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/;

interface RunRow {
  t: string;
  id: string;
  agent: string;
  purpose: string;
  action_type: string;
  outcome: string;
  filter_reason: string | null;
  model: string | null;
  created_at: Date | string;
  traced: boolean;
  subject_type: AgentRunSubjectDto['type'] | null;
  subject_id: string | null;
}

/**
 * What each run of a page was about, by the id its trace keeps: one read by id for each kind of
 * record the page names, under the viewer's own policies, so a record the viewer does not read has
 * no name here.
 */
async function subjectsOf(
  ctx: Pick<Ctx, 'tx'>,
  entityId: number,
  runs: readonly RunRow[],
): Promise<Map<string, AgentRunSubjectDto>> {
  const read = async (type: AgentRunSubjectDto['type'], query: (ids: string) => SQL) => {
    const ids = new Set(
      runs.flatMap((r) => (r.subject_type === type && r.subject_id !== null ? [r.subject_id] : [])),
    );
    if (ids.size === 0) return [];
    const rows = (await ctx.tx.execute(query(`{${[...ids].join(',')}}`))) as unknown as {
      id: string;
      account_id: string;
      name: string;
      project_no?: string;
    }[];
    return rows.map((r) => ({
      type,
      id: r.id,
      accountId: r.account_id,
      name: r.name,
      projectNo: r.project_no ?? null,
    }));
  };
  const leads = await read(
    'opportunity',
    (ids) => sql`
      select o.id, o.account_id, a.name from opportunities o join accounts a on a.id = o.account_id
       where o.id = any(${ids}::uuid[]) and o.entity_id = ${entityId}`,
  );
  const customers = await read(
    'account',
    (ids) => sql`
      select a.id, a.id as account_id, a.name from accounts a where a.id = any(${ids}::uuid[])`,
  );
  const projects = await read(
    'project',
    (ids) => sql`
      select p.id, p.project_no, p.account_id, a.name from projects p join accounts a on a.id = p.account_id
       where p.id = any(${ids}::uuid[]) and p.entity_id = ${entityId}`,
  );
  return new Map([...leads, ...customers, ...projects].map((s) => [`${s.type}:${s.id}`, s]));
}

function runRow(r: RunRow, subjects: ReadonlyMap<string, AgentRunSubjectDto>): AgentRunRowDto {
  const reason = AgentFilterReasonSchema.safeParse(r.filter_reason);
  return {
    runId: r.id,
    agent: r.agent as AgentRunRowDto['agent'],
    purpose: r.purpose,
    actionType: r.action_type,
    outcome: r.outcome as AgentRunRowDto['outcome'],
    filterReason: reason.success ? reason.data : null,
    model: r.model,
    createdAt: new Date(r.created_at).toISOString(),
    traced: r.traced,
    subject: subjects.get(`${String(r.subject_type)}:${String(r.subject_id)}`) ?? null,
  };
}

const RUN_COLUMNS = sql`r.created_at::text as t, r.id, r.agent, r.purpose, r.action_type,
       r.outcome, r.filter_reason, r.model, r.created_at,
       tr.run_id is not null as traced, tr.subject_type, tr.subject_id`;
/** A run's trace, by the trace's unique key. */
const TRACE_OF_RUN = sql`left join agent_run_traces tr
        on tr.run_id = r.id and tr.entity_id = r.entity_id`;

/**
 * `agents.runs.list`: one company's agent runs of the last `AGENT_RUNS_DAYS` days, newest first,
 * of one agent or every one, of one outcome or every one, a page at a time. Keyset on
 * `(created_at, id)` over `agent_runs_entity_created_idx` (or `agent_runs_agent_day_idx` for one
 * agent); whether a trace is kept, and what the run was about, is one lookup by the trace's unique
 * key, and the names one read by id for each kind of record the page names (`subjectsOf()`).
 */
export async function listAgentRuns(ctx: Ctx, rawInput: unknown): Promise<AgentRunPageDto> {
  const input = parseQueryInput(ListAgentRunsInput, rawInput, 'agents.runs.list');
  checkTraceReader(ctx, input.entityId);
  const after = input.cursor === undefined ? undefined : decodeCursor(Cursor, input.cursor);
  if (after !== undefined && !PG_TIME.test(after.t)) {
    throw new DomainError('validation_failed', 'cursor is not valid', { cursor: input.cursor });
  }
  const rows = (await ctx.tx.execute(sql`
    select ${RUN_COLUMNS}
      from agent_runs r
      ${TRACE_OF_RUN}
     where r.entity_id = ${input.entityId}
       and r.created_at >= now() - make_interval(days => ${AGENT_RUNS_DAYS}::integer)
       ${input.agent === undefined ? sql`` : sql`and r.agent = ${input.agent}`}
       ${input.outcome === undefined ? sql`` : sql`and r.outcome = ${input.outcome}`}
       ${after === undefined ? sql`` : sql`and (r.created_at, r.id) < (${after.t}::timestamptz, ${after.id}::uuid)`}
     order by r.created_at desc, r.id desc
     limit ${input.limit + 1}`)) as unknown as RunRow[];
  const more = rows.length > input.limit;
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  const subjects = await subjectsOf(ctx, input.entityId, page);
  return AgentRunPageDto.parse({
    entityId: input.entityId,
    items: page.map((r) => runRow(r, subjects)),
    nextCursor: more && last !== undefined ? encodeCursor({ t: last.t, id: last.id }) : null,
  });
}

/**
 * `agents.runs.trace`: one run of the company and each model call of its trace, the masked prompt
 * and answer as stored (the fixed instructions left out); no calls when it keeps none, a run older
 * than the traces' 30 days included. `not_found` for a run the viewer does not read.
 */
export async function readAgentRunTrace(ctx: Ctx, rawInput: unknown): Promise<AgentRunTraceDto> {
  const input = parseQueryInput(ReadAgentRunTraceInput, rawInput, 'agents.runs.trace');
  checkTraceReader(ctx, input.entityId);
  const [run] = (await ctx.tx.execute(sql`
    select ${RUN_COLUMNS} from agent_runs r
      ${TRACE_OF_RUN}
     where r.id = ${input.runId} and r.entity_id = ${input.entityId}`)) as unknown as RunRow[];
  if (run === undefined) {
    throw new DomainError('not_found', `agent run ${input.runId} is not visible`, {
      reason: 'agent_run_missing',
    });
  }
  const [trace] = (await ctx.tx.execute(sql`
    select tr.calls_json as calls from agent_run_traces tr
     where tr.run_id = ${input.runId} and tr.entity_id = ${input.entityId}`)) as unknown as {
    calls: unknown;
  }[];
  const calls = Array.isArray(trace?.calls) ? (trace.calls as unknown[]) : [];
  return AgentRunTraceDto.parse({
    entityId: input.entityId,
    run: runRow(run, await subjectsOf(ctx, input.entityId, [run])),
    calls: calls.flatMap((c) => {
      const call = AgentTraceCallSchema.safeParse(c);
      return call.success
        ? [{ model: call.data.model, prompt: call.data.prompt, answer: call.data.answer }]
        : [];
    }),
  });
}
