import {
  ErrorEnvelope,
  newId,
  OrchestratorScanWorkerBody,
  OrchestratorScanWorkerResponse,
  type Principal,
} from '@shakti/contracts';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  createTestUser,
  principalFor,
  tierId,
} from '@shakti/db/testing';
import {
  createAiProvider,
  fakeModelTransport,
  fakeReply,
  memoryKeyValue,
  memoryLogger,
  scanProjects,
} from '@shakti/domain';
import { createHash, createHmac } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST } from '../src/app/api/v1/workers/agents/orchestrator/route';

import { runOrchestratorScan } from '../src/workers/orchestrator/scan';

// The Project Orchestrator's daily scan outside a Next.js request (AG2): the signature check, the
// agent runtime and the database are real; the model is the fake transport. The scan reads each
// live company's projects in progress as the agent, longest unchanged first, and a second call the
// same day records nothing more for a project. What the agent proposes, and how each autonomy
// treats it, is proved in packages/domain (orchestrator.test.ts). This file works in company 4,
// with a spending limit of its own for the agent, and has one project of its own in company 1, the
// first company a scan reads. The limit, the projects and what the agent recorded about them are
// removed afterwards, and a stopped run's in the set-up, so the next run's scan reaches its own first.

const E = 4;
let manager: Principal;
let executive: Principal;
let projectId: string;
let secondId: string;

/**
 * Removes this file's projects, orders and customer, found by the orders' and projects' numbers
 * (`AG2W/…`), and the agent's runs and proposals about those projects, as the table owner with the
 * append-only triggers set aside.
 */
async function removeRows(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const projects = tx`select id from projects where project_no like 'AG2W/%'`;
      // A run that proposed nothing names its project in its trace alone.
      const actions = await tx<{ run_id: string }[]>`
        delete from agent_actions where agent = 'agent:orchestrator'
           and input_json ->> 'projectId' in (select p.id::text from (${projects}) p)
        returning run_id`;
      const traces = await tx<{ run_id: string }[]>`
        delete from agent_run_traces where agent = 'agent:orchestrator'
           and subject_id in (${projects})
        returning run_id`;
      const runs = [...new Set([...actions, ...traces].map((r) => r.run_id))];
      await tx`delete from agent_runs where id = any(${runs})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      const customers = await tx<{ account_id: string }[]>`
        select distinct account_id from sales_orders where so_no like 'AG2W/%'`;
      const accounts = customers.map((c) => c.account_id);
      await tx`delete from projects where project_no like 'AG2W/%'`;
      await tx`delete from sales_orders where so_no like 'AG2W/%'`;
      await tx`delete from account_entities where account_id = any(${accounts})`;
      await tx`delete from accounts where id = any(${accounts})`;
    }),
  );
}

afterAll(async () => {
  await asMigrator(
    (m) => m`delete from agent_configs where agent = 'agent:orchestrator' and entity_id = ${E}`,
  );
  await removeRows();
  await closeOutboxDb();
  await closeDb();
});

// Low-entropy phrases, so the secret scan never mistakes them for real keys (CLAUDE.md).
const CURRENT_KEY = 'orchestrator-scan-test-current-signing-key';
const ROUTE_URL = 'http://localhost:3000/api/v1/workers/agents/orchestrator';
const QSTASH_ENV = ['QSTASH_TOKEN', 'QSTASH_CURRENT_SIGNING_KEY', 'QSTASH_NEXT_SIGNING_KEY'];

const saved = new Map<string, string | undefined>();
beforeEach(() => {
  for (const name of [...QSTASH_ENV, 'BETTER_AUTH_URL']) saved.set(name, process.env[name]);
  process.env.QSTASH_TOKEN = 'orchestrator-scan-test-token';
  process.env.QSTASH_CURRENT_SIGNING_KEY = CURRENT_KEY;
  process.env.QSTASH_NEXT_SIGNING_KEY = 'orchestrator-scan-test-next-signing-key';
  process.env.BETTER_AUTH_URL = 'http://localhost:3000';
});
afterEach(() => {
  for (const [name, value] of saved) {
    if (value === undefined) Reflect.deleteProperty(process.env, name);
    else process.env[name] = value;
  }
});

const base64url = (value: string | Buffer) => Buffer.from(value).toString('base64url');

/** A signature as QStash makes it: an HS256 token naming the route and the body's hash. */
function sign(body: string, key = CURRENT_KEY, address = ROUTE_URL): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const claims = base64url(
    JSON.stringify({
      iss: 'Upstash',
      sub: address,
      iat: now,
      nbf: now,
      exp: now + 300,
      jti: newId(),
      body: createHash('sha256').update(body).digest('base64url'),
    }),
  );
  const signature = createHmac('sha256', key).update(`${header}.${claims}`).digest('base64url');
  return `${header}.${claims}.${signature}`;
}

function call(body: string, signature?: string): Promise<Response> {
  const headers = new Headers({ 'content-type': 'application/json' });
  if (signature !== undefined) headers.set('upstash-signature', signature);
  return POST(new Request(ROUTE_URL, { method: 'POST', headers, body }));
}

beforeAll(async () => {
  await removeRows();
  const user = await createTestUser([{ entityId: E, roleKey: 'project_manager' }], {
    name: 'orchestrator scan manager',
  });
  manager = principalFor('project_manager', [E], { id: user.id });
  executive = await createTestPrincipal('executive', [E]);
  // A project of company 4 in progress, its first step waiting twenty days, and unchanged longest
  // of all, so the scan reaches it first.
  const account = newId();
  const order = newId();
  projectId = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', 'orchestrator scan customer', ${manager.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${account}, ${E}, ${manager.id}, ${manager.id})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                 round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${E}, ${`AG2W/SO/2098-99/${order.slice(-8)}`}, '2098-99', ${account},
                'farm', ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(),
                ${manager.id}, ${manager.id})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                 scheme, flow, owner_id, created_at, state_changed_at, updated_at, created_by)
        values (${projectId}, ${E}, ${`AG2W/PRJ/2098-99/${projectId.slice(-8)}`}, '2098-99', ${order},
                ${account}, 'farmer_pumps', 'none', 'standard', ${manager.id},
                now() - interval '20 days', now() - interval '20 days', '2000-01-01', ${manager.id})`;
      await tx`insert into project_milestones (id, entity_id, project_id, position, key)
        values (${newId()}, ${E}, ${projectId}, 1, 'survey')`;
      // A second project, unchanged next longest, so a call cut short after the first has more.
      const secondOrder = newId();
      const second = newId();
      secondId = second;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                 round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${secondOrder}, ${E}, ${`AG2W/SO/2098-99/${secondOrder.slice(-8)}`}, '2098-99', ${account},
                'farm', ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(),
                ${manager.id}, ${manager.id})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                 scheme, flow, owner_id, updated_at, created_by)
        values (${second}, ${E}, ${`AG2W/PRJ/2098-99/${second.slice(-8)}`}, '2098-99', ${secondOrder},
                ${account}, 'farmer_pumps', 'none', 'standard', ${manager.id}, '2000-01-02',
                ${manager.id})`;
      // One in company 1, where a scan that names no company starts: with nothing there to run, a
      // call out of time would go on to company 4, whatever another suite left before this one.
      const firstOrder = newId();
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${account}, 1, ${manager.id}, ${manager.id})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                 round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${firstOrder}, 1, ${`AG2W/SO/2098-99/${firstOrder.slice(-8)}`}, '2098-99', ${account},
                'farm', ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(),
                ${manager.id}, ${manager.id})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                 scheme, flow, owner_id, created_by)
        values (${newId()}, 1, ${`AG2W/PRJ/2098-99/${firstOrder.slice(-8)}`}, '2098-99', ${firstOrder},
                ${account}, 'farmer_pumps', 'none', 'standard', ${manager.id}, ${manager.id})`;
      await tx`delete from agent_configs where agent = 'agent:orchestrator' and entity_id = ${E}`;
      await tx`insert into agent_configs (id, agent, action_type, entity_id, daily_spend_cap_paise, enabled, created_by)
        values (${newId()}, 'agent:orchestrator', null, ${E}, 100000, true, ${executive.id})`;
    }),
  );
});

/** The Orchestrator's runs about the project, by action type. */
async function runsOf(): Promise<{ action_type: string; outcome: string }[]> {
  return asMigrator(
    (m) => m<{ action_type: string; outcome: string }[]>`
      select r.action_type, r.outcome from agent_runs r
        join agent_actions a on a.run_id = r.id
       where r.agent = 'agent:orchestrator' and a.input_json ->> 'projectId' = ${projectId}
       order by r.action_type`,
  );
}

describe('POST /api/v1/workers/agents/orchestrator', () => {
  it.each([
    ['no signature', () => undefined],
    ['a signature made with another key', (body: string) => sign(body, 'some-other-signing-key')],
    [
      'a signature for another route',
      (body: string) =>
        sign(body, CURRENT_KEY, 'http://localhost:3000/api/v1/workers/agents/demotion'),
    ],
  ])('refuses a call with %s', async (_label, signatureFor) => {
    const body = '{}';
    const response = await call(body, signatureFor(body));
    expect(response.status).toBe(401);
    expect(ErrorEnvelope.parse(await response.json()).error.code).toBe('unauthorized');
  });

  it('refuses for good a body that is not a scan’s', async () => {
    const body = JSON.stringify({ after: { updatedAt: 'yesterday', id: 'x' } });
    const response = await call(body, sign(body));
    expect(response.status).toBe(400);
    expect(response.headers.get('upstash-nonretryable-error')).toBe('true');
  });
});

describe('the scan', () => {
  const deps = () => ({
    provider: createAiProvider({
      claude: fakeModelTransport([
        fakeReply(JSON.stringify({ visit: { choice: 'S1', reason: 'shortest_trip' } })),
      ]),
      voyage: undefined,
      keyValue: memoryKeyValue(),
      logger: memoryLogger(),
    }),
  });

  /** A hand-over the test keeps instead of sending it through QStash. */
  function keep() {
    const sent: { next: OrchestratorScanWorkerBody; id: string }[] = [];
    const handOn = (next: OrchestratorScanWorkerBody, id: string) => {
      sent.push({ next, id });
      return Promise.resolve();
    };
    return { sent, handOn };
  }

  it('hands on from the start when its time is spent before any project', async () => {
    const { sent, handOn } = keep();
    const result = await runOrchestratorScan({}, { budgetMs: 0, deps: deps(), handOn });
    expect(result).toMatchObject({ projects: 0, runs: 0, done: false });
    const day = sent[0]?.next.day ?? '';
    expect(sent).toEqual([
      { next: { entityId: 1, scanned: 0, day }, id: `orchestrator-scan-${day}-1-start` },
    ]);
    expect(OrchestratorScanWorkerBody.safeParse(sent[0]?.next).success).toBe(true);
  });

  it('runs a project in progress as the agent, in Shadow, once a day', async () => {
    const first = OrchestratorScanWorkerResponse.parse(
      await runOrchestratorScan({}, { budgetMs: 600_000, deps: deps() }),
    );
    expect(first.done).toBe(true);
    expect(first.companies).toBeGreaterThanOrEqual(E);
    const recorded = await runsOf();
    // The step has waited past its days: its alert is recorded in Shadow, as any proposal is.
    expect(recorded).toContainEqual({ action_type: 'projects.sla.alert', outcome: 'shadowed' });
    expect(recorded.every((r) => r.outcome === 'shadowed')).toBe(true);
    // The same day again: answered from the day's records, nothing more recorded.
    await runOrchestratorScan({}, { budgetMs: 600_000, deps: deps() });
    expect(await runsOf()).toEqual(recorded);
    // A hand-over to company 2 goes on from there to the last company.
    const fromTwo = await runOrchestratorScan({ entityId: 2 }, { budgetMs: 600_000, deps: deps() });
    expect(fromTwo).toMatchObject({ companies: first.companies - 1, done: true });
  }, 600_000);

  it('hands a call cut short on from the project it stopped after, and the next call goes on', async () => {
    const { sent, handOn } = keep();
    // The clock reads the start, then the check before the first project of company 4 (this
    // file's, unchanged longest), then is out of time before the second.
    let reads = 0;
    const now = () => (reads++ < 2 ? 0 : 1_000);
    const cut = await runOrchestratorScan(
      { entityId: E },
      { budgetMs: 500, now, deps: deps(), handOn },
    );
    expect(cut).toMatchObject({ companies: 1, projects: 1, done: false });
    const next = sent[0]?.next;
    expect(next).toMatchObject({ entityId: E, scanned: 1, after: { id: projectId } });
    expect(sent[0]?.id).toBe(`orchestrator-scan-${next?.day ?? ''}-${String(E)}-${projectId}`);
    // The next call reads the company after that project: the second one first, never the first
    // again (read from the start, the first comes first).
    const after = next?.after ?? null;
    expect(after).not.toBeNull();
    expect((await scanProjects(E, null, 1)).map((p) => p.id)).toEqual([projectId]);
    const following = (await scanProjects(E, after, 200)).map((p) => p.id);
    expect(following[0]).toBe(secondId);
    expect(following).not.toContain(projectId);
    // So the next call never runs it again, and it finishes the run.
    const before = await runsOf();
    const rest = await runOrchestratorScan(next ?? {}, { budgetMs: 600_000, deps: deps(), handOn });
    expect(rest.done).toBe(true);
    expect(await runsOf()).toEqual(before);
    expect(sent).toHaveLength(1);
  }, 600_000);
});
