import {
  AGENT_PRINCIPAL_IDS,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
} from '@shakti/contracts';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
} from '../../src/testing/index';

// AU1 (docs/03-roadmap-appendix/phase6.md §5, docs/runs/phase6/au1-autonomy.md): Automatic is set
// only with the Executive's sign-off, on one action type in one company; a demotion is written only
// by the two demotion definers; an executed action's undo is recorded only by the reversal definer;
// and each definer checks who calls it.

const made: string[] = [];
afterAll(async () => {
  await asMigrator((m) => m`delete from agent_configs where id = any(${made})`);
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
const ACTION = 'au1.rls.check';

let executive: Principal;
let withoutSignoff: Principal;
let caller: Principal;

beforeAll(async () => {
  executive = await createTestPrincipal('executive');
  withoutSignoff = {
    ...executive,
    permissions: executive.permissions.filter((g) => g.key !== 'agents.promotion.signoff'),
  };
  caller = await createTestPrincipal('tele_caller_cc', [4]);
  // A run stopped half way leaves its rows; each run starts without them.
  await asMigrator(
    (m) =>
      m`delete from agent_configs where agent = 'agent:chief' and action_type like 'au1.rls.%'`,
  );
});

const insertConfig = (
  id: string,
  extra: { actionType?: string | null; entityId?: number | null; autonomy?: string } = {},
) =>
  sql`insert into agent_configs (id, agent, action_type, entity_id, autonomy, created_by)
      values (${id}, 'agent:chief', ${extra.actionType === undefined ? ACTION : extra.actionType},
              ${extra.entityId === undefined ? 4 : extra.entityId}, ${extra.autonomy ?? 'automatic'},
              ${executive.id})`;

describe('Automatic in agent_configs', () => {
  it('needs agents.promotion.signoff, on one action type in one company', async () => {
    expect(await failure(runAs(withoutSignoff, insertConfig(newId())))).toMatch(
      /needs the sign-off/,
    );
    expect(await failure(runAs(executive, insertConfig(newId(), { actionType: null })))).toMatch(
      /one action type in one company/,
    );
    expect(await failure(runAs(executive, insertConfig(newId(), { entityId: null })))).toMatch(
      /one action type in one company/,
    );
    const id = newId();
    made.push(id);
    await runAs(executive, insertConfig(id, { autonomy: 'needs_approval' }));
    expect(
      await failure(
        runAs(
          withoutSignoff,
          sql`update agent_configs set autonomy = 'automatic' where id = ${id}`,
        ),
      ),
    ).toMatch(/needs the sign-off/);
    await runAs(executive, sql`update agent_configs set autonomy = 'automatic' where id = ${id}`);
    // Taking it back by hand needs only agents.autonomy.write.
    await runAs(
      withoutSignoff,
      sql`update agent_configs set autonomy = 'needs_approval' where id = ${id}`,
    );
  });

  it('records a demotion only through the demotion definers', async () => {
    expect(
      await failure(
        runAs(
          executive,
          sql`insert into agent_configs (id, agent, action_type, entity_id, autonomy, created_by, demoted_at, demotion_cause)
              values (${newId()}, 'agent:chief', ${ACTION}, 4, 'needs_approval', ${executive.id}, now(), 'reversed')`,
        ),
      ),
    ).toMatch(/only by the demotion check/);
    const id = newId();
    made.push(id);
    await runAs(
      executive,
      insertConfig(id, { actionType: 'au1.rls.demotion', autonomy: 'suggest' }),
    );
    expect(
      await failure(
        runAs(
          executive,
          sql`update agent_configs set demoted_at = now(), demotion_cause = 'reversed' where id = ${id}`,
        ),
      ),
    ).toMatch(/permission denied/);
  });
});

describe('an executed action’s undo', () => {
  it('is never written by a request, and only once by the owner', async () => {
    const runId = newId();
    const actionId = newId();
    await asMigrator(async (m) => {
      await m`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, request_id)
              values (${runId}, 4, 'agent:copilot', ${COPILOT}, 'rls_check', 'crm.task.create', 'acted', 'rls')`;
      await m`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy, state, result_id, created_by)
              values (${actionId}, 4, ${runId}, 'agent:copilot', 'crm.task.create', '{}'::jsonb,
                      'automatic', 'executed', ${newId()}, ${COPILOT})`;
    });
    // An agent cannot file an action already undone.
    const agent = principalFor('agent:copilot', [4], { id: COPILOT });
    expect(
      await failure(
        runAs(
          agent,
          sql`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy, state, result_id, reversed_at, reversed_by, created_by)
              values (${newId()}, 4, ${runId}, 'agent:copilot', 'crm.task.create', '{}'::jsonb,
                      'automatic', 'executed', ${newId()}, now(), ${caller.id}, ${COPILOT})`,
        ),
      ),
    ).toMatch(/row-level security/);
    expect(
      await failure(
        runAs(
          executive,
          sql`update agent_actions set reversed_at = now(), reversed_by = ${executive.id} where id = ${actionId}`,
        ),
      ),
    ).toMatch(/permission denied/);
    // The owner records the undo once, and changes nothing else with it.
    await asMigrator(
      (m) =>
        m`update agent_actions set reversed_at = now(), reversed_by = ${executive.id} where id = ${actionId}`,
    );
    expect(
      await failure(
        asMigrator(
          (m) =>
            m`update agent_actions set reversed_at = now() + interval '1 day' where id = ${actionId}`,
        ),
      ),
    ).toMatch(/changes only its decision/);
    expect(
      await failure(
        asMigrator(
          (m) => m`update agent_actions set result_id = ${newId()} where id = ${actionId}`,
        ),
      ),
    ).toMatch(/changes only its decision/);
  });

  it('keeps a result only on an executed action, and a refusal only on one filed for approval', async () => {
    const runId = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, request_id)
              values (${runId}, 4, 'agent:copilot', ${COPILOT}, 'rls_check', 'crm.task.create', 'proposed', 'rls')`,
    );
    const action = (autonomy: string, made: { resultId: string | null; refusal: string | null }) =>
      asMigrator(
        (
          m,
        ) => m`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy, state, result_id, refusal_reason, created_by)
                 values (${newId()}, 4, ${runId}, 'agent:copilot', 'crm.task.create', '{}'::jsonb,
                         ${autonomy}, 'proposed', ${made.resultId}, ${made.refusal}, ${COPILOT})`,
      );
    expect(await failure(action('needs_approval', { resultId: newId(), refusal: null }))).toMatch(
      /agent_actions_result_check/,
    );
    expect(await failure(action('suggest', { resultId: null, refusal: 'forbidden' }))).toMatch(
      /agent_actions_refusal_check/,
    );
    await action('needs_approval', { resultId: null, refusal: 'forbidden' });
  });
});

describe('the demotion definers', () => {
  const workers = (entityIds: number[]): Principal => ({
    ...principalFor('system:workers', entityIds),
    id: SYSTEM_WORKERS_PRINCIPAL_ID,
    kind: 'system',
  });
  const check = (entityId: number) =>
    sql`select * from app.agent_demotion_check(${entityId}::smallint, now() - interval '7 days', now(), 0.9)`;
  const reversal = (entityId: number) =>
    sql`select * from app.agent_note_reversal(${entityId}::smallint, 'crm.task.create', ${newId()}::uuid, now() - interval '7 days')`;

  it('the nightly check is the platform’s alone, in a company of the request', async () => {
    expect(await failure(runAs(executive, check(4)))).toMatch(/agents\.autonomy\.demote/);
    expect(await failure(runAs(workers([1]), check(4)))).toMatch(/outside the request/);
    expect(await runAs(workers([4]), check(4))).toEqual([]);
  });

  it('the undo is a person’s alone, in a company of the request', async () => {
    const agent = principalFor('agent:copilot', [4], { id: COPILOT });
    expect(await failure(runAs(agent, reversal(4)))).toMatch(/only a person/);
    expect(await failure(runAs(workers([4]), reversal(4)))).toMatch(/only a person/);
    expect(await failure(runAs(caller, reversal(1)))).toMatch(/outside the request/);
    expect(await runAs(caller, reversal(4))).toEqual([]);
  });
});

describe('the AU1 definers in DATABASE §4.1', () => {
  it('are each a row of the definers table, with who may call it', async () => {
    const doc = readFileSync(
      fileURLToPath(new URL('../../../../docs/05-database.md', import.meta.url)),
      'utf8',
    );
    const names = [
      'agent_demotion_check',
      'agent_note_reversal',
      'agent_run_of_caller',
      'notice_executives',
      'purge_agent_run_traces',
      'drop_anonymised_agent_traces',
    ];
    const defined = await asMigrator(
      (m) => m<{ name: string; definer: boolean }[]>`
        select p.proname as name, p.prosecdef as definer from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'app' and p.proname = any(${names})`,
    );
    expect(defined.map((d) => d.name).sort()).toEqual([...names].sort());
    for (const d of defined)
      expect({ name: d.name, definer: d.definer }).toEqual({ name: d.name, definer: true });
    for (const name of names) {
      expect({ name, row: doc.includes(`| \`app.${name}(`) }).toEqual({ name, row: true });
    }
  });
});
