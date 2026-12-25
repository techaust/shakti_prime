import { newId, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  principalFor,
  testPhone,
} from '@shakti/db/testing';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { agentPrincipal } from '../../src/ai/runtime';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { setAgentConfig, setKillSwitch } from '../../src/commands/agents/config';
import { recordAgentRun } from '../../src/commands/agents/record-run';
import { createLead } from '../../src/commands/crm/create-lead';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { countInbox, listInbox } from '../../src/queries/agents/inbox';
import { loadAgentSettings } from '../../src/queries/agents/settings';
import { configNow } from '../agent-page';

// The Agent Inbox and the agents screen's reads (docs/03-roadmap-appendix/phase1.md §7.1), on company 2. Each
// test writes its own settings, replacing any row a run left with the same key, and removes them.

const ENTITY = 2;
const madeConfigs: string[] = [];
afterAll(async () => {
  await asMigrator(async (m) => {
    await m`delete from agent_configs where id = any(${madeConfigs})`;
  });
  await closeDb();
});

function run(principal: Principal, command: AnyCommand, input: unknown): Promise<unknown> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  );
}

/** A setting for the Caller Co-pilot, or the agent named, written as the owner, replacing any row with its key. */
async function setting(row: {
  agent?: string;
  actionType?: string | null;
  entityId: number | null;
  autonomy?: string | null;
  cap?: number | null;
  enabled?: boolean;
}): Promise<string> {
  const id = newId();
  const agent = row.agent ?? 'agent:copilot';
  madeConfigs.push(id);
  await asMigrator(async (m) => {
    await m`delete from agent_configs where agent = ${agent}
                     and action_type is not distinct from ${row.actionType ?? null} and entity_id is not distinct from ${row.entityId}`;
    await m`insert into agent_configs (id, agent, action_type, entity_id, autonomy, daily_spend_cap_paise, enabled, created_by)
             values (${id}, ${agent}, ${row.actionType ?? null}, ${row.entityId}, ${row.autonomy ?? null},
                     ${row.cap ?? null}, ${row.enabled ?? true}, ${gm.id})`;
  });
  return id;
}

const drop = (id: string) => asMigrator((m) => m`delete from agent_configs where id = ${id}`);

let team: string;
let caller: Principal;
let otherCaller: Principal;
let gm: Principal;
let lead: string;

async function suggestFor(assignee: Principal, costPaise = 0): Promise<string> {
  const answer = (await run(agentPrincipal('agent:copilot', ENTITY), recordAgentRun, {
    entityId: ENTITY,
    agent: 'agent:copilot',
    purpose: 'follow_up',
    actionType: 'crm.task.create',
    model: null,
    tokensIn: 0,
    tokensOut: 0,
    costPaise,
    durationMs: 1,
    ended: 'completed',
    proposal: {
      input: {
        entityId: ENTITY,
        opportunityId: lead,
        kind: 'follow_up',
        dueAt: new Date(Date.now() + 86_400_000).toISOString(),
      },
      subjectType: 'opportunity',
      subjectId: lead,
      assigneeId: assignee.id,
    },
  })) as { inboxItemId: string };
  return answer.inboxItemId;
}

const inbox = (who: Principal, input: object = { limit: 50 }) =>
  asPrincipal(who, (ctx) => listInbox(ctx, input));

beforeAll(async () => {
  team = await createTestTeam(ENTITY, 'inbox list team');
  // Suggestions are only for people who work in the company (`agents.run.record`).
  const callerOf = async () => {
    const user = await createTestUser(
      [{ entityId: ENTITY, roleKey: 'tele_caller_cc', teamId: team }],
      {
        name: 'test tele_caller_cc',
      },
    );
    return createTestPrincipal('tele_caller_cc', [ENTITY], { id: user.id, teamId: team });
  };
  caller = await callerOf();
  otherCaller = await callerOf();
  gm = await createTestPrincipal('general_manager', [ENTITY]);
  // The caller's own lead: a suggestion is offered only to someone who may do its work.
  const made = (await run(caller, createLead, {
    entityId: ENTITY,
    pipelineKey: 'farmer_pumps',
    contact: {
      name: 'Inbox list customer',
      phone: testPhone(),
    },
    account: { type: 'farm', name: 'Inbox list farm' },
  })) as { id: string };
  lead = made.id;
  // The Caller Co-pilot's own row here names Suggest, whatever the journeys' seed left: it starts
  // in Shadow (A2), and these cases list what Suggest files.
  await setting({ entityId: ENTITY, autonomy: 'suggest' });
  await setting({ entityId: ENTITY, actionType: 'crm.task.create' });
});

describe('listInbox and countInbox', () => {
  it('lists the caller’s own open suggestions, newest first, a page at a time', async () => {
    const first = await suggestFor(caller);
    const second = await suggestFor(caller);
    const third = await suggestFor(caller);
    const page = await inbox(caller, { limit: 2 });
    expect(page.items.map((i) => i.id)).toEqual([third, second]);
    // Under Suggest the card shows what the task would be; the screen offers no edit.
    expect(page.items[0]).toMatchObject({
      agent: 'agent:copilot',
      actionType: 'crm.task.create',
      autonomy: 'suggest',
      subjectId: lead,
      assigneeId: caller.id,
      summary: [
        { name: 'assigneeId', kind: 'person', value: caller.id, label: 'test tele_caller_cc' },
        { name: 'kind', kind: 'code', value: 'follow_up', label: null },
      ],
      fields: [
        { name: 'dueAt', kind: 'date_time' },
        { name: 'title', kind: 'text', value: null, maxLength: 80 },
      ],
    });
    expect(page.nextCursor).not.toBeNull();
    const next = await inbox(caller, { limit: 2, cursor: page.nextCursor });
    expect(next.items.map((i) => i.id)).toContain(first);
    expect((await asPrincipal(caller, (ctx) => countInbox(ctx))).open).toBeGreaterThanOrEqual(3);
  });

  it('shows the fields a person may change under Needs approval', async () => {
    const mode = await setting({
      entityId: ENTITY,
      actionType: 'crm.task.create',
      autonomy: 'needs_approval',
    });
    try {
      const id = await suggestFor(caller);
      const item = (await inbox(caller)).items.find((i) => i.id === id);
      expect(item).toMatchObject({
        autonomy: 'needs_approval',
        fields: [
          { name: 'dueAt', kind: 'date_time' },
          { name: 'title', kind: 'text', value: null, maxLength: 80 },
        ],
      });
    } finally {
      await drop(mode);
    }
  });

  it('never shows another caller’s item; the company’s items show at company scope only', async () => {
    const mine = await suggestFor(caller);
    const other = (await inbox(otherCaller)).items.map((i) => i.id);
    expect(other).not.toContain(mine);
    const all = (await inbox(gm)).items.map((i) => i.id);
    expect(all).toContain(mine);
    expect(
      (await inbox(principalFor('general_manager', [1]))).items.map((i) => i.id),
    ).not.toContain(mine);
  });

  it('shows the customer’s name to whoever reads the lead', async () => {
    const id = await suggestFor(caller);
    const item = (await inbox(gm)).items.find((i) => i.id === id);
    expect(item?.subjectName).toBe('Inbox list farm');
  });

  it('is refused to a role without the inbox and to an agent', async () => {
    const field = principalFor('field_engineer', [ENTITY]);
    await expect(inbox(field)).rejects.toMatchObject({ code: 'forbidden' });
    const agent = principalFor('agent:copilot', [ENTITY], {
      permissions: [{ key: 'agents.inbox.act', scope: 'entity' }],
    });
    await expect(inbox(agent)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(asPrincipal(agent, (ctx) => countInbox(ctx))).rejects.toMatchObject({
      code: 'forbidden',
    });
  });

  it('refuses a cursor it did not make', async () => {
    await expect(inbox(caller, { limit: 2, cursor: 'bm8' })).rejects.toMatchObject({
      code: 'validation_failed',
    });
  });
});

describe('loadAgentSettings', () => {
  it('shows each agent’s switch, autonomy, caps and spend today at the company, and where each comes from', async () => {
    const company = await setting({
      entityId: ENTITY,
      autonomy: 'needs_approval',
      cap: 9000,
      enabled: false,
    });
    const group = await setting({ entityId: null, autonomy: 'suggest', cap: 50_000 });
    try {
      await suggestFor(caller, 40);
      const settings = await asPrincipal(gm, (ctx) => loadAgentSettings(ctx));
      expect(settings).toMatchObject({
        entityId: ENTITY,
        promotionRule: { windowDays: 90, minDecided: 200, minUneditedShare: 0.95 },
      });
      const copilot = settings.agents.find((a) => a.agent === 'agent:copilot');
      expect(copilot).toMatchObject({
        enabled: false,
        stopped: true,
        autonomy: 'needs_approval',
        effective: { autonomy: 'needs_approval', source: 'agent_company' },
        // The empty choice would take the group's setting.
        inherited: { autonomy: 'suggest', source: 'agent_group' },
        dailySpendCapPaise: 9000,
        groupCapPaise: 50_000,
        companies: [{ entityId: ENTITY, standing: 'stopped', stop: { everyAgent: false } }],
      });
      expect(copilot?.spentTodayPaise).toBeGreaterThanOrEqual(40);
      // Each of the Co-pilot's action types (its follow-ups, and with A2 the facts it heard and
      // its WhatsApp follow-ups) takes the company's setting.
      expect(copilot?.actionTypes.map((t) => t.actionType)).toEqual([
        'crm.task.create',
        'crm.lead.qualification.set',
        'messaging.template.request',
      ]);
      for (const type of copilot?.actionTypes ?? []) {
        expect(type).toMatchObject({
          autonomy: null,
          effective: { autonomy: 'needs_approval', source: 'agent_company', automaticHeld: false },
          inherited: { autonomy: 'needs_approval', source: 'agent_company', automaticHeld: false },
        });
      }
      expect(settings.agents.find((a) => a.agent === 'agent:chief')).toMatchObject({
        enabled: true,
        stopped: false,
        effective: { autonomy: 'suggest', source: 'default' },
        groupCapPaise: null,
      });
      // AG3: the Chief of Staff's one kind, its morning briefing, which proposes nothing and so
      // stays in Shadow whatever is set, with no sign-off.
      expect(
        settings.agents
          .find((a) => a.agent === 'agent:chief')
          ?.actionTypes.map((t) => ({
            actionType: t.actionType,
            shadowOnly: t.shadowOnly,
            automaticAvailable: t.automaticAvailable,
          })),
      ).toEqual([
        { actionType: 'agents.briefing.compose', shadowOnly: true, automaticAvailable: false },
      ]);
    } finally {
      await drop(group);
      await drop(company);
    }
  });

  describe('how an assistant stands in each company', () => {
    const everywhere = principalFor('executive', [1, 2, 3, 4]);
    const standings = async (who: Principal = everywhere) => {
      const settings = await asPrincipal(who, (ctx) => loadAgentSettings(ctx));
      return settings.agents.find((a) => a.agent === 'agent:sizing')?.companies ?? [];
    };
    const at = async (entityId: number, who?: Principal) =>
      (await standings(who)).find((c) => c.entityId === entityId);
    const own = (entityId: number | null, cap: number | undefined, enabled = true) =>
      setting({
        agent: 'agent:sizing',
        entityId,
        ...(cap === undefined ? {} : { cap }),
        enabled,
      });
    /** A run of the assistant in a company, as `agents.run.record` keeps it. */
    const ran = (entityId: number, outcome: string, costPaise = 0, minutesAgo = 0) =>
      asMigrator(
        (
          m,
        ) => m`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome,
                                         cost_paise, request_id, created_at)
                 values (${newId()}, ${entityId}, 'agent:sizing', ${gm.id}, 'standing',
                         'sales.quote.create', ${outcome}, ${costPaise}, ${newId()},
                         now() - make_interval(mins => ${minutesAgo}))`,
      );
    const forget = () =>
      asMigrator(async (m) => {
        await m`delete from agent_configs where agent = 'agent:sizing' or agent is null`;
      });
    // Runs are never deleted: whatever this database holds of today, each company's newest ones
    // went well, and the limits below that nothing should reach are far above what was spent.
    beforeEach(async () => {
      await forget();
      for (const entityId of [1, 2, 3, 4]) {
        for (let i = 0; i < 5; i += 1) await ran(entityId, 'nothing_to_do');
      }
    });
    afterEach(forget);

    it('works only where a limit above nothing applies', async () => {
      await own(1, 9_000_000);
      await own(2, 0);
      expect(await standings()).toEqual([
        { entityId: 1, standing: 'works', stop: null, unanswered: null },
        { entityId: 2, standing: 'no_limit', stop: null, unanswered: null },
        { entityId: 3, standing: 'no_limit', stop: null, unanswered: null },
        { entityId: 4, standing: 'no_limit', stop: null, unanswered: null },
      ]);
      // The limit of the group is one for each of them; a limit of nothing there stops them all.
      await own(null, 90_000_000);
      expect((await standings()).map((c) => c.standing)).toEqual([
        'works',
        'no_limit',
        'works',
        'works',
      ]);
    });

    it('says who stopped it and when, by which switch, and forgets it once it works again', async () => {
      const stopper = await createTestPrincipal('executive', [1]);
      const group = await createTestPrincipal('executive');
      await own(null, 90_000_000);
      const press = (who: Principal, agent: string | null, entityId: number | null, on: boolean) =>
        run(who, setKillSwitch, { agent, entityId, enabled: on });
      await press(stopper, null, 1, false);
      const stop = (await at(1))?.stop;
      expect(await at(1)).toMatchObject({
        standing: 'stopped',
        stop: { everyAgent: true, everyCompany: false },
      });
      const [who] = await asMigrator(
        (m) => m<{ name: string }[]>`
          select display_name as name from principals where id = ${stopper.id}`,
      );
      expect(stop?.by).toBe(who?.name);
      expect(Math.abs(Date.now() - Date.parse(stop?.at ?? ''))).toBeLessThan(60_000);
      // The others go on: no "Works in 4 companies" and no "Stopped" for the group.
      expect((await at(2))?.standing).toBe('works');
      // A change of its limit is not a new stop, whoever makes it.
      await run(group, setAgentConfig, {
        agent: 'agent:sizing',
        actionType: null,
        entityId: 1,
        dailySpendCapPaise: 8_000_000,
        seen: { autonomy: null, dailySpendCapPaise: 9_000_000 },
      });
      expect((await at(1))?.stop).toEqual(stop);
      await press(stopper, null, 1, true);
      expect(await at(1)).toEqual({ entityId: 1, standing: 'works', stop: null, unanswered: null });
      // The group's switch for this one stops it in each, and is named before a company's.
      await press(group, 'agent:sizing', null, false);
      await press(stopper, null, 1, false);
      expect(await at(1)).toMatchObject({ stop: { everyAgent: false, everyCompany: true } });
      expect((await standings()).every((c) => c.standing === 'stopped')).toBe(true);
    });

    /** What was spent today, in one company or in all. */
    const today = async (entityId: number | null) => {
      const [row] = await asMigrator(
        (m) => m<{ paise: string }[]>`
          select coalesce(sum(cost_paise), 0)::text as paise from agent_runs
           where agent = 'agent:sizing' and (${entityId}::int is null or entity_id = ${entityId})
             and created_at >= date_trunc('day', now() at time zone 'Asia/Kolkata')
                               at time zone 'Asia/Kolkata'`,
      );
      return Number(row?.paise ?? 0);
    };

    it('has stopped for the day once the limit is spent, or a run was refused for it', async () => {
      await own(1, (await today(1)) + 5000);
      await own(2, (await today(2)) + 5000);
      await ran(1, 'nothing_to_do', 4999);
      expect((await at(1))?.standing).toBe('works');
      await ran(1, 'nothing_to_do', 1);
      expect((await at(1))?.standing).toBe('limit_spent');
      // Refused before it would pass the limit, with less than the limit spent.
      await ran(2, 'cap_reached');
      expect((await at(2))?.standing).toBe('limit_spent');
    });

    it('says nothing of today by yesterday’s refusal', async () => {
      // Its own newest run may be of today on a database used before, so the read looks from the
      // day after tomorrow, when every run is an older day's.
      await own(3, 5000);
      await ran(3, 'cap_reached');
      const later = new Date(Date.now() + 2 * 86_400_000);
      const settings = await asPrincipal(everywhere, (ctx) =>
        loadAgentSettings(ctx, { now: later }),
      );
      const companies = settings.agents.find((a) => a.agent === 'agent:sizing')?.companies;
      expect(companies?.find((c) => c.entityId === 3)?.standing).toBe('works');
    });

    it('works again once the limit it was refused for is raised, and not by another change', async () => {
      const group = await createTestPrincipal('executive');
      const key = { agent: 'agent:sizing', actionType: null, entityId: 1 };
      const set = async (change: object) =>
        run(group, setAgentConfig, { ...key, ...change, seen: await configNow(key) });
      const cap = (await today(1)) + 5000;
      await set({ dailySpendCapPaise: cap });
      await ran(1, 'cap_reached');
      expect((await at(1))?.standing).toBe('limit_spent');
      // How far it may go, or a lower limit, does not let the next call through.
      await set({ autonomy: 'suggest' });
      expect((await at(1))?.standing).toBe('limit_spent');
      await set({ dailySpendCapPaise: cap - 1000 });
      expect((await at(1))?.standing).toBe('limit_spent');
      await set({ dailySpendCapPaise: cap + 5000 });
      expect((await at(1))?.standing).toBe('works');
      // Refused again under the new limit: off again.
      await ran(1, 'cap_reached');
      expect((await at(1))?.standing).toBe('limit_spent');
    });

    it('says the same of the group’s limit to whoever looks, and nobody another’s amount', async () => {
      await ran(1, 'nothing_to_do', 40);
      await ran(3, 'nothing_to_do', 14);
      const spent = await today(null);
      const elsewhere = spent - (await today(4));
      expect(elsewhere).toBeGreaterThan(0);
      const one = principalFor('executive', [4]);
      await own(null, spent + 1);
      expect((await standings()).map((c) => c.standing)).not.toContain('group_limit_spent');
      expect((await at(4, one))?.standing).not.toBe('group_limit_spent');
      // The companies' spend together reaches it, most of it in companies the viewer has not.
      await own(null, spent);
      expect((await standings()).map((c) => c.standing)).toEqual(
        [1, 2, 3, 4].map(() => 'group_limit_spent'),
      );
      expect((await at(4, one))?.standing).toBe('group_limit_spent');
      const read = await asPrincipal(one, (ctx) => loadAgentSettings(ctx));
      const sizing = read.agents.find((a) => a.agent === 'agent:sizing');
      expect(sizing?.spentTodayPaise).toBe(await today(4));
      expect(sizing?.companies).toHaveLength(1);
      // A company's own limit, raised or not, does not lift the group's.
      await own(4, 9_000_000);
      expect((await at(4, one))?.standing).toBe('group_limit_spent');
    });

    it('is down when its latest five runs in a company all found no service, and counts fewer', async () => {
      await own(4, (await today(4)) + 90_000);
      expect(await at(4)).toMatchObject({ standing: 'works', unanswered: null });
      for (let i = 0; i < 4; i += 1) await ran(4, 'unavailable');
      expect(await at(4)).toMatchObject({ standing: 'works', unanswered: { runs: 4, of: 5 } });
      await ran(4, 'unavailable');
      expect(await at(4)).toMatchObject({
        standing: 'service_down',
        unanswered: { runs: 5, of: 5 },
      });
      await ran(4, 'nothing_to_do');
      expect(await at(4)).toMatchObject({ standing: 'works', unanswered: { runs: 4, of: 5 } });
    });

    it('tells who views one company of that company only', async () => {
      await own(1, 5000);
      await own(2, 5000);
      expect((await standings(principalFor('executive', [2]))).map((c) => c.entityId)).toEqual([2]);
    });
  });

  it('reports a stored Automatic as Needs approval where only the sign-off could set it, with its note', async () => {
    // Only the owner could have stored it: `agents.config.set` never sets Automatic, and the
    // sign-off sets it only on one action type in one company (AU1).
    const automatic = await setting({ entityId: ENTITY, autonomy: 'automatic' });
    try {
      const settings = await asPrincipal(gm, (ctx) => loadAgentSettings(ctx));
      const copilot = settings.agents.find((a) => a.agent === 'agent:copilot');
      expect(copilot).toMatchObject({
        autonomy: 'automatic',
        effective: { autonomy: 'needs_approval', source: 'agent_company', automaticHeld: true },
      });
    } finally {
      await setting({ entityId: ENTITY });
      await drop(automatic);
    }
  });

  it('is refused without an agent control', async () => {
    await expect(asPrincipal(caller, (ctx) => loadAgentSettings(ctx))).rejects.toMatchObject({
      code: 'forbidden',
    });
  });
});
