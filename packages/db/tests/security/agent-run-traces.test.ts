import { AGENT_PRINCIPAL_IDS, newId, type Principal } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  withoutContext,
} from '../../src/testing/index';

// AU1 (docs/03-roadmap-appendix/phase6.md §2 question 7): a run's trace, its masked prompts and
// answers, is written once by the agent whose run it is, read only with audit.read in the
// company, never changed, and removed by the database's daily sweep 30 days on.

afterAll(async () => {
  await closeDb();
});

async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    return cause instanceof Error ? cause.message : String(cause);
  }
  throw new Error('expected the statement to fail');
}

const runAs = (who: Principal, statement: SQL) =>
  asPrincipal(who, async ({ tx }) => (await tx.execute(statement)) as unknown as unknown[]);

const COPILOT = AGENT_PRINCIPAL_IDS['agent:copilot'];
const TRIAGE = AGENT_PRINCIPAL_IDS['agent:triage'];
const copilot = (entityIds: number[] = [1]) =>
  principalFor('agent:copilot', entityIds, { id: COPILOT });
const CALLS = JSON.stringify([
  { model: 'claude-haiku-5-5', system: 'masked', prompt: 'masked', answer: 'masked' },
]);

const insertRun = (id: string, agent = 'agent:copilot', principal = COPILOT, entityId = 1) =>
  sql`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, request_id)
      values (${id}, ${entityId}, ${agent}, ${principal}, 'trace_check', 'crm.task.create', 'proposed', 'trace')`;
const insertTrace = (id: string, runId: string, entityId = 1, agent = 'agent:copilot') =>
  sql`insert into agent_run_traces (id, entity_id, run_id, agent, calls_json)
      values (${id}, ${entityId}, ${runId}, ${agent}, ${CALLS}::jsonb)`;

async function count(who: Principal, id: string): Promise<number> {
  const rows = (await runAs(
    who,
    sql`select count(*)::int as n from agent_run_traces where id = ${id}`,
  )) as { n: number }[];
  return rows[0]?.n ?? -1;
}

let executive: Principal;
let gm: Principal;
let caller: Principal;

beforeAll(async () => {
  executive = await createTestPrincipal('executive');
  gm = await createTestPrincipal('general_manager', [1]);
  caller = await createTestPrincipal('tele_caller_cc', [1]);
});

describe('agent_run_traces', () => {
  it('an agent writes the trace of its own run; only audit.read reads it, in the company', async () => {
    const run = newId();
    const trace = newId();
    await runAs(copilot(), insertRun(run));
    await runAs(copilot(), insertTrace(trace, run));
    expect(await count(copilot(), trace)).toBe(0);
    expect(await count(caller, trace)).toBe(0);
    expect(await count(executive, trace)).toBe(1);
    expect(await count(principalFor('executive', [2], { id: executive.id }), trace)).toBe(0);
    const [row] = await withoutContext<{ n: number }>(
      sql`select count(*)::int as n from agent_run_traces`,
    );
    expect(row?.n).toBe(0);
    // A General Manager holds audit.read only if the matrix says so; whatever it holds decides.
    const gmReads = gm.permissions.some((g) => g.key === 'audit.read');
    expect(await count(gm, trace)).toBe(gmReads ? 1 : 0);
  });

  it('refuses a trace of another agent’s run, of a run in another company, or by a person', async () => {
    const triageRun = newId();
    await runAs(
      principalFor('agent:triage', [1], { id: TRIAGE }),
      insertRun(triageRun, 'agent:triage', TRIAGE),
    );
    expect(await failure(runAs(copilot(), insertTrace(newId(), triageRun)))).toMatch(
      /row-level security/,
    );
    expect(
      await failure(runAs(copilot(), insertTrace(newId(), triageRun, 1, 'agent:triage'))),
    ).toMatch(/row-level security/);
    const run = newId();
    await runAs(copilot(), insertRun(run));
    expect(await failure(runAs(copilot([2]), insertTrace(newId(), run, 2)))).toMatch(
      /row-level security|violates foreign key/,
    );
    expect(await failure(runAs(executive, insertTrace(newId(), run)))).toMatch(
      /row-level security/,
    );
  });

  it('is never changed, even by the owner, and never removed by a request', async () => {
    const run = newId();
    const trace = newId();
    await runAs(copilot(), insertRun(run));
    await runAs(copilot(), insertTrace(trace, run));
    expect(
      await failure(
        runAs(executive, sql`update agent_run_traces set calls_json = '[]' where id = ${trace}`),
      ),
    ).toMatch(/permission denied/);
    expect(
      await failure(runAs(executive, sql`delete from agent_run_traces where id = ${trace}`)),
    ).toMatch(/permission denied/);
    expect(
      await failure(
        asMigrator(
          (m) => m`update agent_run_traces set agent = 'agent:triage' where id = ${trace}`,
        ),
      ),
    ).toMatch(/append-only/);
  });

  it('goes with the lead or customer the anonymisation names, and with that customer’s chats', async () => {
    const lead = newId();
    const other = newId();
    const runs = [newId(), newId()];
    const traces = [newId(), newId()];
    for (const run of runs) await runAs(copilot(), insertRun(run));
    await asMigrator(async (m) => {
      await m`insert into agent_run_traces (id, entity_id, run_id, agent, subject_type, subject_id, calls_json)
              values (${traces[0] ?? ''}, 1, ${runs[0] ?? ''}, 'agent:copilot', 'opportunity', ${lead}, ${CALLS}::text::jsonb),
                     (${traces[1] ?? ''}, 1, ${runs[1] ?? ''}, 'agent:copilot', 'opportunity', ${other}, ${CALLS}::text::jsonb)`;
      await m.begin(async (tx) => {
        await tx`insert into app.lead_anonymise_scope (tx, subject_id)
                 values (pg_current_xact_id(), ${lead})`;
        await tx`delete from app.lead_anonymise_scope where subject_id = ${lead}`;
      });
    });
    const left = await asMigrator(
      (m) => m<{ id: string }[]>`select id from agent_run_traces where id = any(${traces})`,
    );
    expect(left.map((r) => r.id)).toEqual([traces[1]]);
  });

  it('the daily sweep removes traces older than its days and keeps the rest', async () => {
    const run = newId();
    const old = newId();
    const recent = newId();
    const otherRun = newId();
    await runAs(copilot(), insertRun(run));
    await runAs(copilot(), insertRun(otherRun));
    await asMigrator(async (m) => {
      await m`insert into agent_run_traces (id, entity_id, run_id, agent, calls_json, created_at)
              values (${old}, 1, ${run}, 'agent:copilot', ${CALLS}::text::jsonb, now() - interval '31 days')`;
      await m`insert into agent_run_traces (id, entity_id, run_id, agent, calls_json, created_at)
              values (${recent}, 1, ${otherRun}, 'agent:copilot', ${CALLS}::text::jsonb, now() - interval '29 days')`;
      await m`select app.purge_agent_run_traces(30)`;
    });
    const left = await asMigrator(
      (m) => m<{ id: string }[]>`select id from agent_run_traces where id = any(${[old, recent]})`,
    );
    expect(left.map((r) => r.id)).toEqual([recent]);
    expect(await failure(asMigrator((m) => m`select app.purge_agent_run_traces(0)`))).toMatch(
      /at least 1/,
    );
    expect(await failure(runAs(executive, sql`select app.purge_agent_run_traces(30)`))).toMatch(
      /permission denied/,
    );
    const [job] = await asMigrator(
      (m) => m<{ schedule: string; command: string }[]>`
        select schedule, command from cron.job where jobname = 'agent-run-traces-purge'`,
    );
    expect(job?.schedule).toBe('55 2 * * *');
    expect(job?.command).toMatch(
      /^set lock_timeout = '5s'; set statement_timeout = '5min'; select app\.purge_agent_run_traces\(\d+\)$/,
    );
  });
});
