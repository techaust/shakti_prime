import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type AgentConfigDto,
  type AgentRoleKey,
  type Principal,
  type SavedAgentSettingsDto,
} from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import { asMigrator, closeDb, createTestPrincipal, principalFor } from '@shakti/db/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { agentPrincipal } from '../../src/ai/runtime';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { saveAgentSettings, setAgentConfig } from '../../src/commands/agents/config';
import { checkDemotions } from '../../src/commands/agents/demotion';
import { executeCommand } from '../../src/command/execute';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { loadAgentSettings } from '../../src/queries/agents/settings';
import { configNow, pageNow, shownOn } from '../agent-page';
import { expectHeldToPage } from '../held-to-page';

// agents.settings.save (docs/runs/phase7/vs-settings-systems.md point 5): one assistant's page
// saved with one press, its daily limit and its kinds of work together, under the checks of
// agents.config.set, against the values the person saw. Every test works on two agents in company
// 3 and at the group, starts from no setting of theirs and removes what it made, so no other suite
// finds one.

const ENTITY = 3;
const COPILOT = 'agent:copilot';
const SIZING = 'agent:sizing';
const FACTS = 'crm.lead.qualification.set';
const TASK = 'crm.task.create';
const TEMPLATE = 'messaging.template.request';
const QUOTE = 'sales.quote.create';
const DAY = 86_400_000;
const reason = (r: string) => ({ details: { reason: r } });

interface Options {
  requestId?: string;
  idempotencyKey?: string;
  now?: Date;
}

function run(principal: Principal, command: AnyCommand, input: unknown, options: Options = {}) {
  const { requestId, ...rest } = options;
  return withRequestContext(principal, requestId === undefined ? {} : { requestId }, (context) =>
    runCommand(command, { context, audit, outbox, ...rest }, input),
  );
}

/** What a press changes, each thing with what the page showed of it; the rest is as it stands. */
interface Press {
  agent?: AgentRoleKey;
  entityId?: number | null;
  dailySpendCapPaise?: { seen: number | null; value: number | null };
  autonomies?: { actionType: string | null; seen: string | null; value: string | null }[];
}

/** The page's own input: all it showed (`seen`), and of its boxes only those that were changed. */
async function inputOf({
  agent = COPILOT,
  entityId = ENTITY,
  dailySpendCapPaise: cap,
  autonomies = [],
}: Press) {
  const now = await pageNow(agent, entityId);
  return {
    agent,
    entityId,
    seen: {
      dailySpendCapPaise: cap === undefined ? now.dailySpendCapPaise : cap.seen,
      autonomies: now.autonomies.map(({ actionType, autonomy }) => {
        const named = autonomies.find((a) => a.actionType === actionType);
        return { actionType, autonomy: named === undefined ? autonomy : named.seen };
      }),
    },
    ...(cap === undefined || cap.value === cap.seen ? {} : { dailySpendCapPaise: cap.value }),
    autonomies: autonomies
      .filter((a) => a.value !== a.seen)
      .map(({ actionType, value }) => ({ actionType, autonomy: value })),
  };
}

const save = async (who: Principal, press: Press, options?: Options) =>
  run(who, saveAgentSettings, await inputOf(press), options) as Promise<SavedAgentSettingsDto>;

let executive: Principal;
let ofOneCompany: Principal;
let gm: Principal;
let caller: Principal;
let accounts: Principal;

const clear = () =>
  asMigrator(
    (m) => m`delete from agent_configs where agent = any(${[COPILOT, SIZING]})
               and (entity_id = ${ENTITY} or entity_id is null)`,
  );

beforeAll(async () => {
  executive = await createTestPrincipal('executive');
  ofOneCompany = principalFor('executive', [ENTITY], { id: executive.id });
  gm = await createTestPrincipal('general_manager', [ENTITY]);
  caller = await createTestPrincipal('tele_caller_cc', [ENTITY]);
  accounts = await createTestPrincipal('accounts', [ENTITY]);
});
beforeEach(clear);
afterAll(async () => {
  await clear();
  await closeDb();
});

/** A setting as the owner writes it, for a state no command gives (Automatic). */
async function stored(
  actionType: string | null,
  row: { autonomy?: string; cap?: number },
  agent: AgentRoleKey = COPILOT,
  entityId: number | null = ENTITY,
): Promise<string> {
  const id = newId();
  await asMigrator(
    (
      m,
    ) => m`insert into agent_configs (id, agent, action_type, entity_id, autonomy, daily_spend_cap_paise, created_by)
             values (${id}, ${agent}, ${actionType}, ${entityId}, ${row.autonomy ?? null},
                     ${row.cap ?? null}, ${executive.id})`,
  );
  return id;
}

/** What is stored now for the agent at the level: each kind's autonomy, and the limit. */
async function settingsNow(agent: AgentRoleKey = COPILOT, entityId: number | null = ENTITY) {
  const rows = await asMigrator(
    (m) => m<{ kind: string | null; autonomy: string | null; cap: string | null }[]>`
      select action_type as kind, autonomy, daily_spend_cap_paise::text as cap from agent_configs
       where agent = ${agent} and entity_id is not distinct from ${entityId}`,
  );
  return Object.fromEntries(rows.map((r) => [r.kind ?? 'agent', [r.autonomy, r.cap]]));
}

const auditOf = (requestId: string) =>
  asMigrator(
    (m) => m<
      { aggregate_id: string; entity_id: number | null; before: unknown; after: unknown }[]
    >`select aggregate_id, entity_id, before_json as before, after_json as after from audit_logs
       where request_id = ${requestId} and command = 'agents.settings.save' and outcome = 'ok'
       order by id`,
  );

describe('agents.settings.save', () => {
  it('saves the limit and two kinds of work together, with one audit row for each', async () => {
    const taskRow = await stored(TASK, { autonomy: 'suggest' });
    await stored(TEMPLATE, { autonomy: 'needs_approval' });
    const requestId = `save-${newId()}`;
    const answer = await save(
      executive,
      {
        dailySpendCapPaise: { seen: null, value: 50_000 },
        autonomies: [
          { actionType: FACTS, seen: null, value: 'needs_approval' },
          { actionType: TASK, seen: 'suggest', value: null },
          { actionType: TEMPLATE, seen: 'needs_approval', value: 'needs_approval' },
        ],
      },
      { requestId },
    );
    expect(await settingsNow()).toEqual({
      agent: [null, '50000'],
      [FACTS]: ['needs_approval', null],
      [TASK]: [null, null],
      [TEMPLATE]: ['needs_approval', null],
    });
    // Three settings changed: three rows answered and three audited, the fourth left alone.
    const byKind = (kind: string | null): AgentConfigDto | undefined =>
      answer.settings.find((s) => s.actionType === kind);
    expect(answer.settings).toHaveLength(3);
    expect(byKind(null)).toMatchObject({
      agent: COPILOT,
      entityId: ENTITY,
      dailySpendCapPaise: 50_000,
    });
    expect(byKind(TASK)).toMatchObject({ id: taskRow, autonomy: null });
    const rows = await auditOf(requestId);
    expect(rows).toEqual([
      {
        aggregate_id: byKind(null)?.id,
        entity_id: ENTITY,
        before: null,
        after: { autonomy: null, dailySpendCap: '500.00' },
      },
      {
        aggregate_id: byKind(FACTS)?.id,
        entity_id: ENTITY,
        before: null,
        after: { autonomy: 'needs_approval', dailySpendCap: null },
      },
      {
        aggregate_id: taskRow,
        entity_id: ENTITY,
        before: { autonomy: 'suggest', dailySpendCap: null },
        after: { autonomy: null, dailySpendCap: null },
      },
    ]);
  });

  it('sets the agent’s own autonomy beside its limit, and clears both', async () => {
    await save(executive, {
      dailySpendCapPaise: { seen: null, value: 10_000 },
      autonomies: [{ actionType: null, seen: null, value: 'needs_approval' }],
    });
    expect(await settingsNow()).toEqual({ agent: ['needs_approval', '10000'] });
    await save(executive, {
      dailySpendCapPaise: { seen: 10_000, value: null },
      autonomies: [{ actionType: null, seen: 'needs_approval', value: null }],
    });
    expect(await settingsNow()).toEqual({ agent: [null, null] });
  });

  it('is refused to a General Manager, Accounts, a caller and an agent', async () => {
    const input = { autonomies: [{ actionType: TASK, seen: null, value: 'suggest' }] };
    // An agent holding the very permission is still refused: the settings are for people only.
    const agent = agentPrincipal(COPILOT, ENTITY);
    const armed: Principal = {
      ...agent,
      permissions: [...agent.permissions, { key: 'agents.autonomy.write', scope: 'all' }],
    };
    for (const who of [gm, accounts, caller]) {
      // By the command's own permission, before the table's policy is asked.
      await expect(save(who, input)).rejects.toMatchObject({
        code: 'forbidden',
        details: { permission: 'agents.autonomy.write', scope: 'all' },
      });
    }
    for (const who of [agent, armed]) {
      await expect(save(who, input)).rejects.toMatchObject({
        code: 'forbidden',
        ...reason('people_only'),
      });
    }
    expect(await settingsNow()).toEqual({});
  });

  it('is refused for a company outside the request, and for the group from one company', async () => {
    const autonomies = [{ actionType: TASK, seen: null, value: 'suggest' }];
    await expect(save(ofOneCompany, { entityId: 2, autonomies })).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(save(ofOneCompany, { entityId: null, autonomies })).rejects.toMatchObject(
      reason('agents_need_all_companies'),
    );
    expect(await settingsNow(COPILOT, null)).toEqual({});
    // The same person sets the group's level while every company is viewed, and theirs from one.
    await save(executive, { entityId: null, autonomies });
    expect(await settingsNow(COPILOT, null)).toEqual({ [TASK]: ['suggest', null] });
    await save(ofOneCompany, { autonomies });
    expect(await settingsNow()).toEqual({ [TASK]: ['suggest', null] });
  });

  it('refuses On its own at every level and for every kind, with the rest of the save', async () => {
    for (const [entityId, actionType] of [
      [ENTITY, FACTS],
      [ENTITY, null],
      [null, FACTS],
    ] as const) {
      await expect(
        save(executive, {
          entityId,
          dailySpendCapPaise: { seen: null, value: 1_000 },
          autonomies: [{ actionType, seen: null, value: 'automatic' }],
        }),
      ).rejects.toMatchObject({ code: 'conflict', ...reason('autonomy_automatic_by_signoff') });
    }
    expect(await settingsNow()).toEqual({});
    expect(await settingsNow(COPILOT, null)).toEqual({});
  });

  it('gives On its own to nobody who says they saw it there', async () => {
    await stored(FACTS, { autonomy: 'needs_approval' });
    await expect(
      save(executive, {
        dailySpendCapPaise: { seen: null, value: 1_000 },
        autonomies: [{ actionType: FACTS, seen: 'automatic', value: 'automatic' }],
      }),
    ).rejects.toMatchObject(reason('changed_since_read'));
    expect(await settingsNow()).toEqual({ [FACTS]: ['needs_approval', null] });
  });

  it('refuses a kind of work the agent does not take, one that does not exist and one that only practises', async () => {
    const one = (agent: AgentRoleKey, actionType: string, value: string | null) =>
      save(executive, { agent, autonomies: [{ actionType, seen: null, value }] });
    await expect(one(COPILOT, QUOTE, 'suggest')).rejects.toMatchObject(
      reason('agent_action_unknown'),
    );
    await expect(one(COPILOT, 'crm.nothing.known', 'suggest')).rejects.toMatchObject(
      reason('agent_action_unknown'),
    );
    await expect(one('agent:triage', 'triage.score.adjust', 'suggest')).rejects.toMatchObject(
      reason('agent_action_shadow_only'),
    );
    expect(await settingsNow()).toEqual({});
  });

  it('refuses the whole save when someone changed a setting meanwhile, one left alone too', async () => {
    await stored(TASK, { autonomy: 'suggest' });
    const opened = await inputOf({
      dailySpendCapPaise: { seen: null, value: 50_000 },
      autonomies: [{ actionType: FACTS, seen: null, value: 'needs_approval' }],
    });
    await run(executive, setAgentConfig, {
      agent: COPILOT,
      actionType: TASK,
      entityId: ENTITY,
      autonomy: 'needs_approval',
      seen: { autonomy: 'suggest', dailySpendCapPaise: null },
    });
    await expect(run(executive, saveAgentSettings, opened)).rejects.toMatchObject({
      code: 'conflict',
      ...reason('changed_since_read'),
    });
    expect(await settingsNow()).toEqual({ [TASK]: ['needs_approval', null] });

    // And when the limit is not the one they saw.
    await run(executive, setAgentConfig, {
      agent: COPILOT,
      actionType: null,
      entityId: ENTITY,
      dailySpendCapPaise: 20_000,
      seen: { autonomy: null, dailySpendCapPaise: null },
    });
    await expect(
      save(executive, { dailySpendCapPaise: { seen: null, value: 50_000 } }),
    ).rejects.toMatchObject(reason('changed_since_read'));
    expect(await settingsNow()).toMatchObject({ agent: [null, '20000'] });
  });

  it('takes one of two saves made at once from the same page', async () => {
    const press = (value: number) =>
      inputOf({
        dailySpendCapPaise: { seen: null, value },
        autonomies: [{ actionType: TASK, seen: null, value: 'suggest' }],
      });
    const both = [await press(1_000), await press(2_000)];
    const ended = await Promise.allSettled(
      both.map((input) => run(executive, saveAgentSettings, input)),
    );
    expect(ended.map((e) => e.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(ended.find((e) => e.status === 'rejected')).toMatchObject({
      reason: reason('changed_since_read'),
    });
  });

  it('is held to its page while another person saves it, in either order, and says who did', async () => {
    const other = await createTestPrincipal('executive');
    const [name] = await asMigrator(
      (m) => m<{ name: string }[]>`
        select display_name as name from principals where id = ${other.id}`,
    );
    const theirs = async (press: Press) => ({
      by: other,
      command: saveAgentSettings,
      input: await inputOf(press),
    });
    // Three settings stand; the other person raises the limit, then gives one kind another level.
    await stored(null, { cap: 10_000 });
    await stored(TASK, { autonomy: 'suggest' });
    const { seen, told, answer } = await expectHeldToPage({
      reader: executive,
      page: async (ctx) => {
        const settings = await loadAgentSettings({ ...ctx, entityIds: [ENTITY] });
        const setting = settings.agents.find((a) => a.agent === COPILOT);
        if (setting === undefined) throw new Error('the assistant is not listed');
        return shownOn(setting);
      },
      first: await theirs({ dailySpendCapPaise: { seen: 10_000, value: 20_000 } }),
      second: () =>
        theirs({ autonomies: [{ actionType: TASK, seen: 'suggest', value: 'needs_approval' }] }),
      press: (page) =>
        executeCommand(executive, {}, saveAgentSettings, {
          agent: COPILOT,
          entityId: ENTITY,
          seen: page,
          autonomies: [{ actionType: FACTS, autonomy: 'suggest' }],
        }),
      record: () => settingsNow(),
    });
    expect(seen.dailySpendCapPaise).toBe(10_000);
    expect(told).toMatchObject({
      changed: ['dailySpendCapPaise'],
      by: { kind: 'person', name: name?.name },
      now: { dailySpendCapPaise: 20_000 },
    });
    // What the other person did stands beside the one box that was changed here.
    expect(answer.settings.map((s) => s.actionType)).toEqual([FACTS]);
    expect(await settingsNow()).toEqual({
      agent: [null, '20000'],
      [TASK]: ['needs_approval', null],
      [FACTS]: ['suggest', null],
    });
  });

  it('holds agents.config.set to the setting as it was read, whoever is first', async () => {
    const other = await createTestPrincipal('executive');
    const key = { agent: COPILOT, actionType: null, entityId: ENTITY };
    await stored(null, { cap: 10_000 });
    const theirs = async (cap: number) => ({
      by: other,
      command: setAgentConfig,
      input: { ...key, dailySpendCapPaise: cap, seen: await configNow(key) },
    });
    const { told, answer } = await expectHeldToPage({
      reader: executive,
      page: () => configNow(key),
      first: await theirs(20_000),
      second: () => theirs(30_000),
      press: (seen) =>
        executeCommand(executive, {}, setAgentConfig, { ...key, autonomy: 'suggest', seen }),
      record: () => settingsNow(),
    });
    expect(told).toMatchObject({ changed: ['dailySpendCapPaise'], by: { kind: 'person' } });
    expect(answer).toMatchObject({ autonomy: 'suggest', dailySpendCapPaise: 30_000 });
  });

  it('acts once on a double press', async () => {
    const idempotencyKey = newId();
    const requestId = `save-${newId()}`;
    const input = await inputOf({
      autonomies: [{ actionType: TASK, seen: null, value: 'suggest' }],
    });
    const press = () =>
      run(executive, saveAgentSettings, input, { idempotencyKey, requestId }) as Promise<unknown>;
    const first = await press();
    expect(await press()).toEqual(first);
    expect(await auditOf(requestId)).toHaveLength(1);
  });

  it('refuses a save with nothing to change, and a kind named twice', async () => {
    for (const input of [
      {},
      { dailySpendCapPaise: { seen: 500, value: 500 } },
      {
        autonomies: [
          { actionType: TASK, seen: null, value: 'suggest' },
          { actionType: TASK, seen: null, value: 'needs_approval' },
        ],
      },
    ]) {
      await expect(save(executive, input)).rejects.toMatchObject({ code: 'validation_failed' });
    }
  });
});

describe('agents.settings.save beside the nightly check', () => {
  const workers: Principal = {
    ...principalFor('system:workers', [ENTITY]),
    id: SYSTEM_WORKERS_PRINCIPAL_ID,
    kind: 'system',
  };

  /** Ten decisions, eight of them approved as they were, at a moment of this run's own. */
  async function poorRecord(): Promise<Date> {
    const at = new Date(Date.now() + (50 * 365 + Math.floor(Math.random() * 10_000) * 200) * DAY);
    const runId = newId();
    const agent = agentPrincipal(SIZING, ENTITY).id;
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, request_id)
                 values (${runId}, ${ENTITY}, ${SIZING}, ${agent}, 'record', ${QUOTE}, 'proposed', 'record')`;
        await tx`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy, state, decided_by, decided_at, created_by)
                 select gen_random_uuid(), ${ENTITY}, ${runId}, ${SIZING}, ${QUOTE}, '{}'::jsonb,
                        'needs_approval', case when g <= 8 then 'approved' else 'rejected' end,
                        ${executive.id}, ${at}, ${agent}
                   from generate_series(1, 10) g`;
      }),
    );
    return at;
  }

  it('leaves On its own as the sign-off left it when only the limit changes', async () => {
    await stored(QUOTE, { autonomy: 'automatic' }, SIZING);
    await save(executive, {
      agent: SIZING,
      dailySpendCapPaise: { seen: null, value: 50_000 },
      autonomies: [{ actionType: QUOTE, seen: 'automatic', value: 'automatic' }],
    });
    expect(await settingsNow(SIZING)).toEqual({
      agent: [null, '50000'],
      [QUOTE]: ['automatic', null],
    });
  });

  it('never gives On its own back after the check took it between opening and saving', async () => {
    await stored(QUOTE, { autonomy: 'automatic' }, SIZING);
    const at = await poorRecord();
    const demoted: unknown = await run(workers, checkDemotions, { entityId: ENTITY }, { now: at });
    expect(demoted).toMatchObject({ demoted: 1 });
    // The page still shows On its own: a new limit, and then a kind of work changed by hand.
    for (const input of [
      {
        dailySpendCapPaise: { seen: null, value: 50_000 },
        autonomies: [{ actionType: QUOTE, seen: 'automatic', value: 'automatic' }],
      },
      { autonomies: [{ actionType: QUOTE, seen: 'automatic', value: 'suggest' }] },
    ]) {
      await expect(save(executive, { agent: SIZING, ...input })).rejects.toMatchObject({
        code: 'conflict',
        ...reason('changed_since_read'),
      });
    }
    expect(await settingsNow(SIZING)).toEqual({ [QUOTE]: ['needs_approval', null] });
  });

  it('takes On its own back by hand', async () => {
    await stored(QUOTE, { autonomy: 'automatic' }, SIZING);
    await save(executive, {
      agent: SIZING,
      autonomies: [{ actionType: QUOTE, seen: 'automatic', value: 'needs_approval' }],
    });
    expect(await settingsNow(SIZING)).toEqual({ [QUOTE]: ['needs_approval', null] });
  });
});
