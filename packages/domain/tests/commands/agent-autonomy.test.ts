import {
  AGENT_MATRIX,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
} from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  principalFor,
  testPhone,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { agentPrincipal } from '../../src/ai/runtime';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { setAgentConfig } from '../../src/commands/agents/config';
import { checkDemotions, noteReversal } from '../../src/commands/agents/demotion';
import { signOffPromotion } from '../../src/commands/agents/promotion';
import { recordAgentRun } from '../../src/commands/agents/record-run';
import { createLead } from '../../src/commands/crm/create-lead';
import { setLeadQualification } from '../../src/commands/crm/lead-qualification';
import { notifyEvent } from '../../src/commands/notifications/notify';
import { WORKSHOP_DEFAULTS } from '../../src/workshop-defaults';
import { cancelTask, createTask } from '../../src/commands/crm/tasks';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { loadPromotionReport } from '../../src/queries/agents/promotion-report';
import { loadAgentSettings } from '../../src/queries/agents/settings';
import { listInbox } from '../../src/queries/agents/inbox';
import { listNotices } from '../../src/queries/notifications/notices';
import { farMoments } from '../fixtures/free-period';

// AU1 (docs/03-roadmap-appendix/phase6.md §5, docs/runs/phase6/au1-autonomy.md): the promotion
// report, the Executive's sign-off, Automatic execution as the agent, and demotion by the nightly
// check and by a person's undo. Every test works in company 2 on the Caller Co-pilot's facts of a
// lead (`crm.lead.qualification.set`), which it may run on its own. The suites never clean
// `agent_actions`, so the figures a test counts are written at a moment far in the future, its
// own, and read with the window ending there; the settings it makes are removed afterwards, so no
// other suite finds an agent acting on its own.

const ENTITY = 2;
const FACTS = 'crm.lead.qualification.set';
const TASK = 'crm.task.create';
const DAY = 86_400_000;
const reason = (r: string) => ({ details: { reason: r } });

/**
 * A moment of this case's own, far in the future, so neither an earlier run's records nor another
 * case's fall in its windows (`farMoments()`).
 */
let ownMoment: () => Date;

function run(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
  now?: Date,
): Promise<unknown> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox, ...(now === undefined ? {} : { now }) }, input),
  );
}

const copilot = (entityId = ENTITY) => agentPrincipal('agent:copilot', entityId);

const workers = (entityId: number = ENTITY): Principal => ({
  ...principalFor('system:workers', [entityId]),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
  kind: 'system',
});

let teamId: string;
let caller: Principal;
let accounts: Principal;
let gm: Principal;
let executive: Principal;
let executiveOfOne: Principal;

beforeAll(async () => {
  ownMoment = await farMoments(ENTITY);
  teamId = await createTestTeam(ENTITY, 'autonomy team');
  const user = await createTestUser([{ entityId: ENTITY, roleKey: 'tele_caller_cc', teamId }]);
  caller = await createTestPrincipal('tele_caller_cc', [ENTITY], { id: user.id, teamId });
  accounts = await createTestPrincipal('accounts', [ENTITY]);
  gm = await createTestPrincipal('general_manager', [ENTITY]);
  executive = await createTestPrincipal('executive');
  executiveOfOne = await createTestPrincipal('executive', [1]);
  await clearSettings();
});

afterAll(async () => {
  await clearSettings();
  await closeDb();
});

/** Removes the Co-pilot's settings for its facts and tasks in company 2, whoever made them. */
async function clearSettings(): Promise<void> {
  await asMigrator(
    (m) => m`delete from agent_configs
              where agent = 'agent:copilot' and entity_id = ${ENTITY}
                and action_type = any(${[FACTS, TASK]})`,
  );
}

/** The Co-pilot's facts in company 2 set to `autonomy`, as the owner (the sign-off is tested). */
async function setAutonomy(autonomy: string, actionType = FACTS): Promise<string> {
  const id = newId();
  await asMigrator(async (m) => {
    await m`delete from agent_configs where agent = 'agent:copilot' and entity_id = ${ENTITY}
              and action_type = ${actionType}`;
    await m`insert into agent_configs (id, agent, action_type, entity_id, autonomy, created_by)
            values (${id}, 'agent:copilot', ${actionType}, ${ENTITY}, ${autonomy}, ${executive.id})`;
  });
  return id;
}

async function settingOf(actionType = FACTS) {
  const [row] = await asMigrator(
    (m) => m<{ autonomy: string | null; demotion_cause: string | null; demoted: boolean }[]>`
      select autonomy, demotion_cause, demoted_at is not null as demoted from agent_configs
       where agent = 'agent:copilot' and entity_id = ${ENTITY} and action_type = ${actionType}`,
  );
  return row;
}

/**
 * Decisions on the Co-pilot's Needs approval facts in company 2, decided at `at`, and executions
 * made at `at`, written as the owner: `unedited` approved as proposed, `edited` approved after a
 * change, `rejected`, `executed` run on its own and `reversed` of those undone.
 */
async function record(
  at: Date,
  counts: {
    unedited?: number;
    edited?: number;
    rejected?: number;
    executed?: number;
    reversed?: number;
  },
): Promise<void> {
  const runId = newId();
  const agent = copilot().id;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, request_id)
               values (${runId}, ${ENTITY}, 'agent:copilot', ${agent}, 'record', ${FACTS}, 'proposed', 'record')`;
      const decided = (n: number, state: string, edited: boolean) =>
        tx`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy, state, edited, decided_by, decided_at, created_by)
           select gen_random_uuid(), ${ENTITY}, ${runId}, 'agent:copilot', ${FACTS}, '{}'::jsonb,
                  'needs_approval', ${state}, ${edited}, ${executive.id}, ${at}, ${agent}
             from generate_series(1, ${n})`;
      if ((counts.unedited ?? 0) > 0) await decided(counts.unedited ?? 0, 'approved', false);
      if ((counts.edited ?? 0) > 0) await decided(counts.edited ?? 0, 'approved', true);
      if ((counts.rejected ?? 0) > 0) await decided(counts.rejected ?? 0, 'rejected', false);
      const executed = counts.executed ?? 0;
      const reversed = counts.reversed ?? 0;
      if (executed > 0) {
        await tx`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy, state, result_id, reversed_at, reversed_by, created_at, created_by)
                 select gen_random_uuid(), ${ENTITY}, ${runId}, 'agent:copilot', ${FACTS}, '{}'::jsonb,
                        'automatic', 'executed', gen_random_uuid(),
                        case when g <= ${reversed} then ${at}::timestamptz end,
                        case when g <= ${reversed} then ${caller.id}::uuid end,
                        ${at}, ${agent}
                   from generate_series(1, ${executed}) g`;
      }
    }),
  );
}

async function leadOf(): Promise<string> {
  const lead = (await run(caller, createLead, {
    entityId: ENTITY,
    pipelineKey: 'farmer_pumps',
    contact: { name: 'Autonomy customer', phone: testPhone() },
    account: { type: 'farm' },
  })) as { id: string };
  return lead.id;
}

interface RunAnswer {
  runId: string;
  outcome: string;
  actionId: string | null;
  inboxItemId: string | null;
}

/** The Co-pilot proposes the facts it heard on a lead of company 2. */
function proposeFacts(
  opportunityId: string,
  facts: Record<string, unknown>,
  agent: Principal = copilot(),
): Promise<RunAnswer> {
  return run(agent, recordAgentRun, {
    entityId: ENTITY,
    agent: 'agent:copilot',
    purpose: 'call_summary',
    actionType: FACTS,
    model: 'claude-haiku-5-5',
    tokensIn: 900,
    tokensOut: 60,
    costPaise: 3,
    durationMs: 700,
    ended: 'completed',
    proposal: {
      input: { entityId: ENTITY, opportunityId, facts },
      subjectType: 'opportunity',
      subjectId: opportunityId,
    },
  }) as Promise<RunAnswer>;
}

async function actionOf(actionId: string | null) {
  const [row] = await asMigrator(
    (m) => m<
      {
        state: string;
        autonomy: string;
        result_id: string | null;
        refusal_reason: string | null;
        reversed: boolean;
      }[]
    >`select state, autonomy, result_id, refusal_reason, reversed_at is not null as reversed
        from agent_actions where id = ${actionId}`,
  );
  return row;
}

async function eventsOf(aggregateId: string) {
  return asOutboxPublisher(
    (p) => p<{ type: string; payload: Record<string, unknown> }[]>`
      select type, payload_json as payload from outbox_events
       where aggregate_id = ${aggregateId} order by created_at`,
  );
}

describe('the promotion report', () => {
  it('counts the decisions of the window per agent and action type, under the viewer', async () => {
    const at = ownMoment();
    await record(at, { unedited: 12, edited: 2, rejected: 1 });
    const read = (p: Principal, entityId = ENTITY) =>
      asPrincipal(p, (context) =>
        loadPromotionReport(context, { entityId }, { now: new Date(at.getTime() + DAY) }),
      );
    const report = await read(executive);
    expect(report).toMatchObject({ entityId: ENTITY, windowDays: 90, minDecided: 200 });
    const facts = report.rows.find((r) => r.agent === 'agent:copilot' && r.actionType === FACTS);
    expect(facts).toEqual({
      agent: 'agent:copilot',
      actionType: FACTS,
      runs: 0,
      decided: 15,
      unedited: 12,
      edited: 2,
      rejected: 1,
      uneditedShare: 0.8,
      meetsRule: false,
      automaticAvailable: true,
    });
    // A command for people only never runs on its own.
    const template = report.rows.find((r) => r.actionType === 'messaging.template.request');
    expect(template?.automaticAvailable).toBe(false);
    // A General Manager reads it with the kill switch; a caller with neither control does not.
    const ofCopilot = (r: { agent: string; actionType: string }) =>
      r.agent === 'agent:copilot' && r.actionType === FACTS;
    expect((await read(gm)).rows.find(ofCopilot)?.decided).toBe(15);
    await expect(read(caller)).rejects.toMatchObject({ code: 'forbidden' });
    // A company outside the request.
    await expect(read(executiveOfOne)).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('agents.promotion.signoff', () => {
  const input = { entityId: ENTITY, agent: 'agent:copilot', actionType: FACTS };

  it('is refused to a General Manager, a caller and an agent, and for a company outside the request', async () => {
    await expect(run(gm, signOffPromotion, input)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(run(caller, signOffPromotion, input)).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(run(copilot(), signOffPromotion, input)).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(run(executiveOfOne, signOffPromotion, input)).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(await settingOf()).toBeUndefined();
  });

  it('is refused below the rule, counted again in its own transaction', async () => {
    const at = ownMoment();
    const now = new Date(at.getTime() + DAY);
    // Nothing decided at all.
    await expect(run(executive, signOffPromotion, input, now)).rejects.toMatchObject(
      reason('promotion_rule_not_met'),
    );
    // 199 decided, every one unedited: one short of the 200.
    await record(at, { unedited: 199 });
    await expect(run(executive, signOffPromotion, input, now)).rejects.toMatchObject(
      reason('promotion_rule_not_met'),
    );
    // 200 decided at 94.5% unedited.
    await record(at, { rejected: 11 });
    await expect(run(executive, signOffPromotion, input, now)).rejects.toMatchObject(
      reason('promotion_rule_not_met'),
    );
    // Decisions older than the 90 days do not count.
    await expect(
      run(executive, signOffPromotion, input, new Date(at.getTime() + 91 * DAY)),
    ).rejects.toMatchObject(reason('promotion_rule_not_met'));
    expect(await settingOf()).toBeUndefined();
  });

  it('is refused for an action type that never runs on its own, or one the agent does not take', async () => {
    await expect(
      run(executive, signOffPromotion, { ...input, actionType: 'messaging.template.request' }),
    ).rejects.toMatchObject(reason('agent_action_not_automatic'));
    await expect(
      run(executive, signOffPromotion, { ...input, actionType: 'crm.opportunity.assign' }),
    ).rejects.toMatchObject(reason('agent_action_unknown'));
  });

  it('an Executive signs off once the rule holds: Automatic, with the figures it saw audited', async () => {
    const at = ownMoment();
    await record(at, { unedited: 200, edited: 5, rejected: 5 });
    const answer = (await run(
      executive,
      signOffPromotion,
      input,
      new Date(at.getTime() + DAY),
    )) as { configId: string };
    expect(answer).toMatchObject({
      entityId: ENTITY,
      agent: 'agent:copilot',
      actionType: FACTS,
      autonomy: 'automatic',
      decided: 210,
      unedited: 200,
      uneditedShare: 0.9524,
    });
    expect(await settingOf()).toEqual({
      autonomy: 'automatic',
      demotion_cause: null,
      demoted: false,
    });
    const [row] = await asMigrator(
      (m) => m<{ actor: string; after: Record<string, unknown> }[]>`
        select actor_principal_id as actor, after_json as after from audit_logs
         where aggregate_id = ${answer.configId} and command = 'agents.promotion.signoff'`,
    );
    expect(row).toEqual({
      actor: executive.id,
      after: {
        autonomy: 'automatic',
        decided: 210,
        unedited: 200,
        editedCount: 5,
        rejectedCount: 5,
        uneditedPct: 95.24,
        windowDays: 90,
      },
    });
  });

  it('the settings say what waits for the sign-off, company by company, until it is given', async () => {
    await clearSettings();
    const at = ownMoment();
    const now = new Date(at.getTime() + DAY);
    const screen = (p: Principal) =>
      asPrincipal(p, (context) => loadAgentSettings(context, { now }));
    // 199 of 199 is one short of the rule.
    await record(at, { unedited: 199 });
    expect((await screen(executive)).earned).toEqual([]);
    await record(at, { unedited: 1, edited: 2 });
    const facts = {
      entityId: ENTITY,
      agent: 'agent:copilot',
      actionType: FACTS,
      decided: 202,
      unedited: 200,
    };
    // While every company is viewed too, where no record is added up over the companies.
    const group = await screen(executive);
    expect(group).toMatchObject({ entityId: null, coversGroup: true, earned: [facts] });
    // A General Manager is told of their own company's; another company's is nobody's there.
    expect(await screen(gm)).toMatchObject({
      entityId: ENTITY,
      coversGroup: false,
      earned: [facts],
    });
    expect(await screen(executiveOfOne)).toMatchObject({ coversGroup: false, earned: [] });
    // Once it does it on its own, nothing waits.
    await run(executive, signOffPromotion, input, now);
    expect((await screen(executive)).earned).toEqual([]);
    await clearSettings();
  });

  it('leaves Automatic to the sign-off: the settings command refuses it everywhere', async () => {
    for (const at of [
      { actionType: FACTS, entityId: ENTITY },
      { actionType: null, entityId: ENTITY },
      { actionType: FACTS, entityId: null },
    ]) {
      await expect(
        run(executive, setAgentConfig, {
          agent: 'agent:copilot',
          ...at,
          autonomy: 'automatic',
          seen: { autonomy: null, dailySpendCapPaise: null },
        }),
      ).rejects.toMatchObject(reason('autonomy_automatic_by_signoff'));
    }
  });
});

describe('Automatic', () => {
  it('runs a proposal through its command as the agent, keeps what it made and tells its people', async () => {
    await setAutonomy('automatic');
    const lead = await leadOf();
    const answer = await proposeFacts(lead, { pumpDepthFt: 120 });
    expect(answer).toMatchObject({ outcome: 'acted', inboxItemId: null });
    expect(await actionOf(answer.actionId)).toEqual({
      state: 'executed',
      autonomy: 'automatic',
      result_id: lead,
      refusal_reason: null,
      reversed: false,
    });
    const [facts] = await asMigrator(
      (m) => m<{ depth: number; by: string }[]>`
        select pump_depth_ft as depth, updated_by as by from lead_qualifications
         where opportunity_id = ${lead}`,
    );
    expect(facts).toEqual({ depth: 120, by: copilot().id });
    expect(await eventsOf(answer.actionId ?? '')).toEqual([
      {
        type: 'agents.action.executed',
        payload: {
          v: 1,
          agent: 'agent:copilot',
          actionType: FACTS,
          subjectType: 'opportunity',
          subjectId: lead,
          assigneeId: null,
        },
      },
    ]);
  });

  it('a command the policies refuse files the proposal for approval with the reason, and writes nothing', async () => {
    await setAutonomy('automatic');
    const lead = await leadOf();
    // The Co-pilot's write reaches only its own leads here: the policies refuse the facts.
    const narrowed: Principal = {
      ...copilot(),
      permissions: AGENT_MATRIX['agent:copilot'].map((g) =>
        g.key === 'crm.lead.write' ? { ...g, scope: 'own' } : g,
      ),
    };
    const answer = await proposeFacts(lead, { pumpDepthFt: 90 }, narrowed);
    expect(answer).toMatchObject({ outcome: 'proposed' });
    expect(answer.inboxItemId).not.toBeNull();
    const action = await actionOf(answer.actionId);
    expect(action).toMatchObject({
      state: 'proposed',
      autonomy: 'needs_approval',
      result_id: null,
      reversed: false,
    });
    expect(action?.refusal_reason).toMatch(/^[a-z_]+$/);
    // The person deciding it sees that the agent tried and what stopped it.
    const page = await asPrincipal(gm, (context) =>
      listInbox(context, { limit: 10, subjectId: lead }),
    );
    expect(page.items.map((i) => i.refusalReason)).toEqual([action?.refusal_reason]);
    const [facts] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from lead_qualifications where opportunity_id = ${lead}`,
    );
    expect(facts?.n).toBe(0);
    expect(await eventsOf(answer.actionId ?? '')).toEqual([]);
  });

  it('a command for people only, or one refused by the agent’s own permissions, waits for a person', async () => {
    // The Co-pilot cannot give a task to someone else (it holds no crm.lead.assign).
    await setAutonomy('automatic', TASK);
    const lead = await leadOf();
    const answer = (await run(copilot(), recordAgentRun, {
      entityId: ENTITY,
      agent: 'agent:copilot',
      purpose: 'follow_up',
      actionType: TASK,
      model: 'claude-haiku-5-5',
      tokensIn: 1,
      tokensOut: 1,
      costPaise: 0,
      durationMs: 1,
      ended: 'completed',
      proposal: {
        input: {
          entityId: ENTITY,
          opportunityId: lead,
          kind: 'follow_up',
          dueAt: new Date(Date.now() + DAY).toISOString(),
        },
        subjectType: 'opportunity',
        subjectId: lead,
        assigneeId: caller.id,
      },
    })) as RunAnswer;
    expect(answer.outcome).toBe('proposed');
    expect(await actionOf(answer.actionId)).toMatchObject({
      state: 'proposed',
      autonomy: 'needs_approval',
    });
    // It cannot hold the lead's customer as the command does before anything else.
    expect((await actionOf(answer.actionId))?.refusal_reason).toBe('account_missing');
  });
});

describe('demotion on a reversal', () => {
  it('a person changing a fact the agent set on its own demotes the action type at once', async () => {
    await setAutonomy('automatic');
    const lead = await leadOf();
    const acted = await proposeFacts(lead, { pumpDepthFt: 140 });
    expect(acted.outcome).toBe('acted');
    // The agent setting the same fact again, and a person saving the same value, undo nothing.
    const again = await proposeFacts(lead, { pumpDepthFt: 140 });
    expect(again.outcome).toBe('acted');
    await run(caller, setLeadQualification, {
      entityId: ENTITY,
      opportunityId: lead,
      facts: { pumpDepthFt: 140, requiredHp: 5 },
    });
    expect(await settingOf()).toMatchObject({ autonomy: 'automatic', demoted: false });

    await run(caller, setLeadQualification, {
      entityId: ENTITY,
      opportunityId: lead,
      facts: { pumpDepthFt: 180 },
    });
    expect(await settingOf()).toEqual({
      autonomy: 'needs_approval',
      demotion_cause: 'reversed',
      demoted: true,
    });
    // The latest execution that set the fact is the one undone.
    expect(await actionOf(again.actionId)).toMatchObject({ state: 'executed', reversed: true });
    expect(await actionOf(acted.actionId)).toMatchObject({ state: 'executed', reversed: false });
    const [config] = await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from agent_configs where agent = 'agent:copilot' and entity_id = ${ENTITY}
           and action_type = ${FACTS}`,
    );
    expect(await eventsOf(config?.id ?? '')).toEqual([
      {
        type: 'agents.autonomy.demoted',
        payload: { v: 1, agent: 'agent:copilot', actionType: FACTS, cause: 'reversed' },
      },
    ]);
    const audited = await asMigrator(
      (m) => m<{ actor: string; after: Record<string, unknown> }[]>`
        select actor_principal_id as actor, after_json as after from audit_logs
         where aggregate_id = ${config?.id ?? ''} and command = 'agents.reversal.note'`,
    );
    expect(audited).toEqual([
      {
        actor: caller.id,
        after: { autonomy: 'needs_approval', demotionCause: 'reversed' },
      },
    ]);
  });

  it('reads a fact as its column keeps it: a value rounded on the way in is not a change', async () => {
    await setAutonomy('automatic');
    const lead = await leadOf();
    const acted = await proposeFacts(lead, { requiredHp: 7.555 });
    expect(acted.outcome).toBe('acted');
    // The column keeps 7.56; a person saving another fact of the lead undoes nothing.
    await run(caller, setLeadQualification, {
      entityId: ENTITY,
      opportunityId: lead,
      facts: { monthlyBillRupees: 2400 },
    });
    expect(await settingOf()).toMatchObject({ autonomy: 'automatic', demoted: false });
    expect(await actionOf(acted.actionId)).toMatchObject({ reversed: false });
    // Changing the agent's own fact does.
    await run(caller, setLeadQualification, {
      entityId: ENTITY,
      opportunityId: lead,
      facts: { requiredHp: 7.5 },
    });
    expect(await settingOf()).toMatchObject({ autonomy: 'needs_approval', demoted: true });
    expect(await actionOf(acted.actionId)).toMatchObject({ reversed: true });
  });

  it('a cancelled task a person made demotes nothing', async () => {
    await setAutonomy('automatic');
    const lead = await leadOf();
    const task = (await run(caller, createTask, {
      entityId: ENTITY,
      opportunityId: lead,
      kind: 'follow_up',
      dueAt: new Date(Date.now() + DAY).toISOString(),
    })) as { id: string };
    await run(caller, cancelTask, { entityId: ENTITY, taskId: task.id });
    expect(await settingOf()).toMatchObject({ autonomy: 'automatic', demoted: false });
  });

  it('the note is for people only, with the undo’s own permission, and refused for a company outside the request', async () => {
    const note = { entityId: ENTITY, actionType: FACTS, resultId: newId() };
    await expect(run(copilot(), noteReversal, note)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(run(accounts, noteReversal, note)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(run(caller, noteReversal, { ...note, entityId: 1 })).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(
      run(caller, noteReversal, { ...note, actionType: 'messaging.template.request' }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    expect(await run(caller, noteReversal, note)).toEqual({ demoted: false });
  });
});

describe('agents.autonomy.demote_check', () => {
  it('demotes an Automatic action type whose last seven days fall under 90% unedited', async () => {
    await clearSettings();
    const configId = await setAutonomy('automatic');
    const at = ownMoment();
    const now = new Date(at.getTime() + DAY);
    // 9 of 10 approved as proposed: 90%, not under the rule.
    await record(at, { unedited: 9, rejected: 1 });
    expect(await run(workers(), checkDemotions, { entityId: ENTITY }, now)).toEqual({
      checked: 1,
      demoted: 0,
    });
    expect(await settingOf()).toMatchObject({ autonomy: 'automatic', demoted: false });
    // An execution a person undid counts among the decisions, not the unedited: 9 of 11.
    await record(at, { executed: 1, reversed: 1 });
    // Eight days on, none of it is in the window.
    expect(
      await run(workers(), checkDemotions, { entityId: ENTITY }, new Date(at.getTime() + 8 * DAY)),
    ).toEqual({ checked: 1, demoted: 0 });
    expect(await run(workers(), checkDemotions, { entityId: ENTITY }, now)).toEqual({
      checked: 1,
      demoted: 1,
    });
    expect(await settingOf()).toEqual({
      autonomy: 'needs_approval',
      demotion_cause: 'unedited_share_low',
      demoted: true,
    });
    // Admin › Agents shows the last demotion and why, at the company.
    const screen = await asPrincipal(
      principalFor('executive', [ENTITY], { id: executive.id }),
      (context) => loadAgentSettings(context),
    );
    const facts = screen.agents
      .find((a) => a.agent === 'agent:copilot')
      ?.actionTypes.find((t) => t.actionType === FACTS);
    expect(facts).toMatchObject({
      autonomy: 'needs_approval',
      automaticAvailable: true,
      lastDemotion: { cause: 'unedited_share_low' },
    });
    const [row] = await asMigrator(
      (m) => m<{ after: Record<string, unknown> }[]>`
        select after_json as after from audit_logs
         where aggregate_id = ${configId} and command = 'agents.autonomy.demote_check'`,
    );
    expect(row?.after).toEqual({
      autonomy: 'needs_approval',
      demotionCause: 'unedited_share_low',
      decided: 11,
      unedited: 9,
      uneditedPct: 81.82,
    });
    expect(await eventsOf(configId)).toEqual([
      {
        type: 'agents.autonomy.demoted',
        payload: { v: 1, agent: 'agent:copilot', actionType: FACTS, cause: 'unedited_share_low' },
      },
    ]);
  });

  it('counts executions nobody undid as unedited, and writes nothing on a night with nothing to do', async () => {
    await clearSettings();
    const configId = await setAutonomy('automatic');
    const at = ownMoment();
    await record(at, { executed: 30, rejected: 3 });
    expect(
      await run(workers(), checkDemotions, { entityId: ENTITY }, new Date(at.getTime() + DAY)),
    ).toEqual({ checked: 1, demoted: 0 });
    const [count] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from audit_logs
         where aggregate_id = ${configId} and command = 'agents.autonomy.demote_check'`,
    );
    expect(count?.n).toBe(0);
  });

  it('is the platform’s alone, and refused for a company outside the request', async () => {
    await expect(run(executive, checkDemotions, { entityId: ENTITY })).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(run(copilot(), checkDemotions, { entityId: ENTITY })).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(run(workers(1), checkDemotions, { entityId: ENTITY })).rejects.toMatchObject({
      code: 'forbidden',
    });
  });
});

describe('the notices (AU1)', () => {
  async function noticesOf(dedupeKey: string) {
    return asMigrator(
      (m) => m<{ user_id: string; type: string; subject_type: string; payload: unknown }[]>`
        select user_id, type, subject_type, payload_json as payload from notifications
         where dedupe_key = ${dedupeKey} order by user_id`,
    );
  }

  it('tells the lead’s owner an agent acted on its own for them, once an action', async () => {
    const lead = await leadOf();
    const actionId = newId();
    const input = {
      event: 'agents.action.executed',
      entityId: ENTITY,
      eventId: newId(),
      actionId,
      subjectType: 'opportunity',
      subjectId: lead,
      assigneeId: null,
    };
    await run(workers(), notifyEvent, input);
    await run(workers(), notifyEvent, { ...input, eventId: newId() });
    const notices = await noticesOf(`agent_acted:${actionId}`);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({
      user_id: caller.id,
      type: 'agent_acted',
      subject_type: 'opportunity',
      payload: { opportunityId: lead },
    });
  });

  it('tells every Executive of the company an agent went back to asking for approval', async () => {
    const user = await createTestUser([{ entityId: ENTITY, roleKey: 'executive' }]);
    const eventId = newId();
    const configId = newId();
    await run(workers(), notifyEvent, {
      event: 'agents.autonomy.demoted',
      entityId: ENTITY,
      eventId,
      configId,
      agent: 'agent:copilot',
      actionType: FACTS,
    });
    const notices = await noticesOf(`agent_demoted:${eventId}`);
    expect(notices.map((n) => n.user_id)).toContain(user.id);
    expect(notices.map((n) => n.user_id)).not.toContain(caller.id);
    for (const n of notices) {
      expect(n).toMatchObject({
        type: 'agent_demoted',
        subject_type: 'agent_config',
        payload: { agent: 'agent:copilot', actionType: FACTS },
      });
    }
    // The Executive's centre names the agent, its kind of action and the company.
    const page = await asPrincipal(
      principalFor('executive', [ENTITY], { id: user.id }),
      (context) => listNotices(context, { limit: 10 }),
    );
    expect(page.items.find((n) => n.subjectId === configId)).toMatchObject({
      type: 'agent_demoted',
      agent: 'agent:copilot',
      actionType: FACTS,
      companyName: expect.any(String) as unknown,
    });
  });
});

describe('the run traces’ sweep', () => {
  it('keeps traces the days WORKSHOP_DEFAULTS names', async () => {
    const [job] = await asMigrator(
      (m) =>
        m<
          { command: string }[]
        >`select command from cron.job where jobname = 'agent-run-traces-purge'`,
    );
    expect(job?.command).toContain(
      `app.purge_agent_run_traces(${String(WORKSHOP_DEFAULTS.retention.agentTraceDays)})`,
    );
  });
});
