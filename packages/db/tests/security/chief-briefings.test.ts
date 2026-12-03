import {
  AGENT_PRINCIPAL_IDS,
  AGENT_ROLE_KEYS,
  newId,
  roleMayHold,
  STAFF_ROLE_KEYS,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withRequestContext } from '../../src/context';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  principalFor,
  withoutContext,
} from '../../src/testing/index';

// AG3 (docs/runs/phase6/ag3-chief-of-staff.md point 7): a company's morning briefing is written
// once a day, only by agent:chief for a run it recorded itself; it is read on both pools only by
// whoever holds, in its company, every grant the Chief read it with at company scope or wider;
// no request changes or removes it; and agents.briefing.write is held by agent roles alone.

afterAll(async () => {
  await closeDb();
});

const CHIEF = AGENT_PRINCIPAL_IDS['agent:chief'];
const chief = (entityIds: number[] = [1]) => principalFor('agent:chief', entityIds, { id: CHIEF });
const workers = (entityIds: number[] = [1]): Principal => ({
  ...principalFor('system:workers', entityIds),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
  kind: 'system',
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

const runAs = (who: Principal, statement: SQL, reader = false) =>
  withRequestContext(
    who,
    {},
    async ({ tx }) => (await tx.execute(statement)) as unknown as unknown[],
    reader ? { reader: true } : {},
  );

/** A day no other run of the suite writes. */
const someDay = () =>
  `${String(4000 + Math.floor(Math.random() * 5000))}-05-${String(1 + Math.floor(Math.random() * 28)).padStart(2, '0')}`;

const insertRun = (id: string, entityId = 1, agent = 'agent:chief', principal = CHIEF) =>
  sql`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, request_id)
      values (${id}, ${entityId}, ${agent}, ${principal}, 'chief_briefing', 'agents.briefing.compose',
              'nothing_to_do', 'briefing')`;
const insertBriefing = (
  id: string,
  runId: string,
  day: string,
  entityId = 1,
  createdBy: string = CHIEF,
) =>
  sql`insert into chief_briefings (id, entity_id, briefing_date, narrative, facts_json, agent_run_id, created_by)
      values (${id}, ${entityId}, ${day}, 'The checks below say what waits.', '{}'::jsonb, ${runId}, ${createdBy})`;

async function reads(who: Principal, id: string, reader = false): Promise<number> {
  const rows = (await runAs(
    who,
    sql`select count(*)::int as n from chief_briefings where id = ${id}`,
    reader,
  )) as { n: number }[];
  return rows[0]?.n ?? -1;
}

let executive: Principal;
let gm: Principal;
let teamLead: Principal;
let caller: Principal;
let otherGm: Principal;
const briefing = newId();

beforeAll(async () => {
  executive = await createTestPrincipal('executive', [1]);
  gm = await createTestPrincipal('general_manager', [1]);
  teamLead = await createTestPrincipal('sales_team_lead', [1]);
  caller = await createTestPrincipal('tele_caller_cc', [1]);
  otherGm = await createTestPrincipal('general_manager', [2]);
  const run = newId();
  await runAs(chief(), insertRun(run));
  await runAs(chief(), insertBriefing(briefing, run, someDay()));
});

describe('chief_briefings', () => {
  it('is read by the Executive and the company’s General Manager on both pools, and by no one else', async () => {
    for (const reader of [false, true]) {
      expect(await reads(executive, briefing, reader)).toBe(1);
      expect(await reads(gm, briefing, reader)).toBe(1);
      expect(await reads(teamLead, briefing, reader)).toBe(0);
      expect(await reads(caller, briefing, reader)).toBe(0);
      expect(await reads(otherGm, briefing, reader)).toBe(0);
      expect(
        await reads(principalFor('executive', [2], { id: executive.id }), briefing, reader),
      ).toBe(0);
    }
    const [row] = await withoutContext<{ n: number }>(
      sql`select count(*)::int as n from chief_briefings`,
    );
    expect(row?.n).toBe(0);
  });

  it('is written only by agent:chief, for a run it recorded itself in the company', async () => {
    const run = newId();
    await runAs(chief(), insertRun(run));
    // A person, another agent and the workers are refused.
    for (const who of [
      executive,
      principalFor('agent:copilot', [1], { id: AGENT_PRINCIPAL_IDS['agent:copilot'] }),
      workers(),
    ]) {
      expect(await failure(runAs(who, insertBriefing(newId(), run, someDay(), 1, who.id)))).toMatch(
        /row-level security|permission denied/,
      );
    }
    // Another agent's run, or one of another company, is refused even to the Chief.
    const triageRun = newId();
    const triage = AGENT_PRINCIPAL_IDS['agent:triage'];
    await runAs(
      principalFor('agent:triage', [1], { id: triage }),
      sql`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, request_id)
          values (${triageRun}, 1, 'agent:triage', ${triage}, 'trace_check', 'crm.task.create', 'proposed', 'briefing')`,
    );
    expect(await failure(runAs(chief(), insertBriefing(newId(), triageRun, someDay())))).toMatch(
      /row-level security/,
    );
    expect(await failure(runAs(chief([2]), insertBriefing(newId(), run, someDay(), 2)))).toMatch(
      /row-level security|violates foreign key/,
    );
    // As itself only.
    expect(
      await failure(runAs(chief(), insertBriefing(newId(), run, someDay(), 1, executive.id))),
    ).toMatch(/row-level security/);
    const ok = newId();
    await runAs(chief(), insertBriefing(ok, run, someDay()));
    expect(await reads(executive, ok)).toBe(1);
  });

  it('holds one briefing a company a day', async () => {
    const day = someDay();
    const [a, b] = [newId(), newId()];
    await runAs(chief(), insertRun(a));
    await runAs(chief(), insertRun(b));
    await runAs(chief(), insertBriefing(newId(), a, day));
    expect(await failure(runAs(chief(), insertBriefing(newId(), b, day)))).toMatch(
      /chief_briefings_entity_date_unique/,
    );
  });

  it('is never changed or removed by a request; the sweep alone removes it', async () => {
    for (const who of [executive, chief()]) {
      expect(
        await failure(
          runAs(who, sql`update chief_briefings set narrative = 'changed' where id = ${briefing}`),
        ),
      ).toMatch(/permission denied/);
      expect(
        await failure(runAs(who, sql`delete from chief_briefings where id = ${briefing}`)),
      ).toMatch(/permission denied/);
    }
    // Even the owner cannot change one.
    expect(
      await failure(
        asMigrator(
          (m) => m`update chief_briefings set narrative = 'changed' where id = ${briefing}`,
        ),
      ),
    ).toMatch(/append-only/);
    const [grants] = await withoutContext<Record<string, boolean>>(sql`
      select has_function_privilege('app_user', 'app.purge_chief_briefings(integer)', 'execute') as app,
             has_function_privilege('app_reader', 'app.purge_chief_briefings(integer)', 'execute') as reader`);
    expect(grants).toEqual({ app: false, reader: false });
  });
});

describe('agents.briefing.write', () => {
  it('is refused to every role but an agent’s, in the database and in the contracts alike', async () => {
    const roles = [...STAFF_ROLE_KEYS, ...AGENT_ROLE_KEYS, 'system:workers'];
    for (const role of roles) {
      const [row] = await withoutContext<{ ok: boolean }>(
        sql`select app.role_may_hold(${role}, 'agents.briefing.write') as ok`,
      );
      expect({ role, ok: row?.ok }).toEqual({ role, ok: role.startsWith('agent:') });
      expect({ role, ok: roleMayHold(role, 'agents.briefing.write') }).toEqual({
        role,
        ok: role.startsWith('agent:'),
      });
    }
  });
});
