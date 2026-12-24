import { newId, type AgentRunDto, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  whatsappCustomer,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { agentPrincipal } from '../../src/ai/runtime';
import { SIZING_PURPOSE } from '../../src/ai/sizing/run-sizing';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { recordAgentRun } from '../../src/commands/agents/record-run';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { listAgentRuns, readAgentRunTrace } from '../../src/queries/agents/runs';

// G6 the traces an Executive reads (docs/runs/phase6/g6-phase6-exit.md point 10): Admin › Agents ›
// Runs and a run's trace, on real Postgres, under the viewer's own policies. Runs are recorded by
// the Sizing & Quote agent in company 4 (refused by its filter, so nothing else is written), one
// with a trace whose prompt carries a masked phone number. Every text here is made up.

const E = 4;
const OTHER = 3;

let executive: Principal;
let gm: Principal;
let accounts: Principal;
const sizing = () => agentPrincipal('agent:sizing', E);

/** The Sizing agent records one run its filter refused, with the trace given, in company 4. */
function recordRefused(
  trace?: { prompt: string; answer: string },
  subject?: { type: 'opportunity' | 'account'; id: string },
): Promise<AgentRunDto> {
  return asPrincipal<AgentRunDto>(sizing(), (context) =>
    runCommand(
      recordAgentRun,
      { context, audit, outbox },
      {
        entityId: E,
        agent: 'agent:sizing',
        purpose: SIZING_PURPOSE,
        actionType: 'sales.quote.create',
        model: 'claude-haiku-5-5',
        tokensIn: 900,
        tokensOut: 40,
        costPaise: 2,
        durationMs: 500,
        ended: 'completed',
        filterReason: 'quantity_out_of_bounds',
        ...(subject === undefined ? {} : { subject }),
        ...(trace === undefined
          ? {}
          : { trace: [{ model: 'claude-haiku-5-5', system: 'The fixed instructions', ...trace }] }),
      },
    ),
  );
}

const read = <T>(
  who: Principal,
  query: (ctx: never, input: unknown) => Promise<T>,
  input: unknown,
) => asPrincipal(who, (context) => query(context as never, input));

let traced: AgentRunDto;
let untraced: AgentRunDto;

beforeAll(async () => {
  executive = await createTestPrincipal('executive');
  gm = await createTestPrincipal('general_manager', [E]);
  accounts = await createTestPrincipal('accounts', [E]);
  traced = await recordRefused({
    prompt: 'The farmer said call me on [phone] about the pump.',
    answer: '{"lines":[{"choice":"C1","qty":"90"}]}',
  });
  untraced = await recordRefused();
});

afterAll(closeDb);

describe('agents.runs.list', () => {
  it('lists the company’s runs newest first, with whether each keeps a trace', async () => {
    const page = await read(executive, listAgentRuns, { entityId: E, agent: 'agent:sizing' });
    expect(page.items.slice(0, 2).map((r) => [r.runId, r.traced])).toEqual([
      [untraced.runId, false],
      [traced.runId, true],
    ]);
    expect(page.items[1]).toEqual({
      runId: traced.runId,
      agent: 'agent:sizing',
      purpose: SIZING_PURPOSE,
      actionType: 'sales.quote.create',
      outcome: 'filtered',
      filterReason: 'quantity_out_of_bounds',
      model: 'claude-haiku-5-5',
      createdAt: expect.any(String) as string,
      traced: true,
      subject: null,
    });
    // No text of a call is on the list.
    expect(JSON.stringify(page)).not.toContain('pump');
  });

  it('filters by agent and outcome, and pages on its cursor', async () => {
    const first = await read(executive, listAgentRuns, {
      entityId: E,
      agent: 'agent:sizing',
      outcome: 'filtered',
      limit: 1,
    });
    expect(first.items.map((r) => r.runId)).toEqual([untraced.runId]);
    expect(first.nextCursor).not.toBeNull();
    const second = await read(executive, listAgentRuns, {
      entityId: E,
      agent: 'agent:sizing',
      outcome: 'filtered',
      limit: 1,
      cursor: first.nextCursor,
    });
    expect(second.items.map((r) => r.runId)).toEqual([traced.runId]);
    const other = await read(executive, listAgentRuns, {
      entityId: E,
      agent: 'agent:orchestrator',
    });
    expect(other.items.map((r) => r.runId)).not.toContain(traced.runId);
    const acted = await read(executive, listAgentRuns, { entityId: E, outcome: 'acted' });
    expect(acted.items.map((r) => r.runId)).not.toContain(traced.runId);
  });

  it('names the lead, the customer or the project a run was about, under the reader’s policies', async () => {
    const text = { prompt: 'About a customer', answer: '{}' };
    const here = await whatsappCustomer(E);
    const elsewhere = await whatsappCustomer(OTHER);
    const names = { lead: `Runs lead ${newId()}`, other: `Runs elsewhere ${newId()}` };
    const projectId = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update accounts set name = ${names.lead} where id = ${here.accountId}`;
        await tx`update accounts set name = ${names.other} where id = ${elsewhere.accountId}`;
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                   scheme, flow, state, owner_id, created_by)
          values (${projectId}, ${E}, ${`RUNS/PRJ/${projectId.slice(-8)}`}, '2026-27', ${newId()},
                  ${here.accountId}, 'farmer_pumps', 'none', 'standard', 'active', ${executive.id},
                  ${executive.id})`;
      }),
    );
    const aboutLead = await recordRefused(text, { type: 'opportunity', id: here.opportunityId });
    const aboutCustomer = await recordRefused(text, { type: 'account', id: here.accountId });
    const aboutProject = await recordRefused(text);
    const aboutOther = await recordRefused(text);
    // The Sizing agent names no project and no other company's customer: those traces are set.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update agent_run_traces set subject_type = 'project', subject_id = ${projectId}
                  where run_id = ${aboutProject.runId}`;
        await tx`update agent_run_traces set subject_type = 'account', subject_id = ${elsewhere.accountId}
                  where run_id = ${aboutOther.runId}`;
      }),
    );
    const inCompany = principalFor('executive', [E], { id: executive.id });
    const page = await read(inCompany, listAgentRuns, { entityId: E, agent: 'agent:sizing' });
    const subject = (run: AgentRunDto) => page.items.find((r) => r.runId === run.runId)?.subject;
    expect(subject(aboutLead)).toEqual({
      type: 'opportunity',
      id: here.opportunityId,
      accountId: here.accountId,
      name: names.lead,
      projectNo: null,
    });
    expect(subject(aboutCustomer)).toEqual({
      type: 'account',
      id: here.accountId,
      accountId: here.accountId,
      name: names.lead,
      projectNo: null,
    });
    expect(subject(aboutProject)).toEqual({
      type: 'project',
      id: projectId,
      accountId: here.accountId,
      name: names.lead,
      projectNo: `RUNS/PRJ/${projectId.slice(-8)}`,
    });
    // A customer of another company only: the reader's policies keep the name back.
    expect(subject(aboutOther)).toBeNull();
    expect(JSON.stringify(page)).not.toContain(names.other);
    expect(subject(untraced)).toBeNull();
    // A run's own page names it as the list does.
    const own = await read(inCompany, readAgentRunTrace, { entityId: E, runId: aboutLead.runId });
    expect(own.run.subject).toEqual(subject(aboutLead));
  });

  it('reaches back 30 days only', async () => {
    const old = (await recordRefused({ prompt: 'An old call', answer: '{}' })).runId;
    // The runs are append-only: the run is dated back with the triggers set aside.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update agent_runs set created_at = now() - interval '31 days' where id = ${old}`;
      }),
    );
    const page = await read(executive, listAgentRuns, { entityId: E, agent: 'agent:sizing' });
    expect(page.items.map((r) => r.runId)).not.toContain(old);
  });

  it('is refused to a General Manager, Accounts, an agent and for a company outside the request', async () => {
    for (const who of [gm, accounts, sizing()]) {
      await expect(read(who, listAgentRuns, { entityId: E })).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
    const ofOther = principalFor('executive', [OTHER], { id: executive.id });
    await expect(read(ofOther, listAgentRuns, { entityId: E })).rejects.toMatchObject({
      code: 'forbidden',
    });
  });

  it('refuses a cursor that is not its own', async () => {
    await expect(
      read(executive, listAgentRuns, { entityId: E, cursor: 'bm90IGEgY3Vyc29y' }),
    ).rejects.toMatchObject({ code: 'validation_failed' });
  });
});

describe('agents.runs.trace', () => {
  it('shows each model call’s masked prompt and answer as stored, without the instructions', async () => {
    const trace = await read(executive, readAgentRunTrace, { entityId: E, runId: traced.runId });
    expect(trace.run).toMatchObject({ runId: traced.runId, outcome: 'filtered', traced: true });
    expect(trace.calls).toEqual([
      {
        model: 'claude-haiku-5-5',
        prompt: 'The farmer said call me on [phone] about the pump.',
        answer: '{"lines":[{"choice":"C1","qty":"90"}]}',
      },
    ]);
    expect(JSON.stringify(trace)).not.toContain('fixed instructions');
  });

  it('shows a run that keeps no trace with no calls', async () => {
    const trace = await read(executive, readAgentRunTrace, { entityId: E, runId: untraced.runId });
    expect(trace).toMatchObject({ run: { traced: false }, calls: [] });
  });

  it('finds no run of another company or none at all', async () => {
    const elsewhere = principalFor('executive', [OTHER, E], { id: executive.id });
    for (const input of [
      { entityId: OTHER, runId: traced.runId },
      { entityId: E, runId: newId() },
    ]) {
      await expect(read(elsewhere, readAgentRunTrace, input)).rejects.toMatchObject({
        code: 'not_found',
        details: { reason: 'agent_run_missing' },
      });
    }
  });

  it('is refused to a General Manager, Accounts and an agent', async () => {
    for (const who of [gm, accounts, sizing()]) {
      await expect(
        read(who, readAgentRunTrace, { entityId: E, runId: traced.runId }),
      ).rejects.toMatchObject({ code: 'forbidden' });
    }
  });

  it('reads no trace under the policies without the audit trail, whatever the guard', async () => {
    // A principal past the guard but without audit.read at the database reads no calls.
    const rows = await asPrincipal(
      { ...executive, permissions: executive.permissions.filter((g) => g.key !== 'audit.read') },
      (context) =>
        context.tx.execute(
          sql`select count(*)::int as n from agent_run_traces where run_id = ${traced.runId}`,
        ),
    );
    const [row] = rows as unknown as { n: number }[];
    expect(row?.n).toBe(0);
  });
});
