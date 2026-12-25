import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type AgentRoleKey,
  type AgentRunDto,
  type Principal,
  type VoiceCommandSpoken,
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
  testTag,
  tierId,
  whatsappCustomer,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { agentPrincipal } from '../../src/ai/runtime';
import { SIZING_PURPOSE } from '../../src/ai/sizing/run-sizing';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { voiceSessionPrincipal } from '../../src/auth/voice-principal';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand } from '../../src/command/execute';
import { runCommand } from '../../src/command/run-command';
import { checkDemotions } from '../../src/commands/agents/demotion';
import { approveInboxItem, editInboxItem, rejectInboxItem } from '../../src/commands/agents/inbox';
import { signOffPromotion } from '../../src/commands/agents/promotion';
import { recordAgentRun } from '../../src/commands/agents/record-run';
import { createLead } from '../../src/commands/crm/create-lead';
import { recordSizing } from '../../src/commands/crm/record-sizing';
import { setAccountTier } from '../../src/commands/crm/set-account-tier';
import { notifyEvent } from '../../src/commands/notifications/notify';
import { cancelSlot } from '../../src/commands/projects/schedule-slots';
import { dismissLateStep } from '../../src/commands/projects/sla-alerts';
import { withdrawQuote } from '../../src/commands/sales/withdraw-quote';
import { proposeVoiceCommand } from '../../src/commands/voice/commands';
import { startVoiceSession } from '../../src/commands/voice/sessions';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { previewQuote } from '../../src/queries/sales/quote-builder';
import { loadPromotionReport } from '../../src/queries/agents/promotion-report';
import { loadAgentSettings } from '../../src/queries/agents/settings';
import { farMoments } from '../fixtures/free-period';
import { asShownNow } from '../schedule-shown';

// G6 (docs/runs/phase6/g6-phase6-exit.md point 9, ROADMAP §8's exit gate): the promotion path end
// to end, for each Phase 6 action type that may run on its own (`sales.quote.create`,
// `projects.slot.propose`, `projects.sla.alert`), in company 3. Decisions are filed through
// `agents.run.record` and decided through the Inbox's commands; the figures the sign-off and the
// nightly check count are topped up in bulk at a moment far in the future, the run's own, as AU1's
// tests write them (`tests/commands/agent-autonomy.test.ts`, which proves the same steps for the
// Phase 1 action types). Then the Executive's sign-off, a run under Automatic as the agent, the
// person's undo and the nightly check each demote, and Admin › Agents shows it. What never runs on
// its own: `documents.request.create`, the Chief's kind and a voice proposal. Quotes come from this
// file's own tier, list and items, with synthetic test prices made for this file (never a client
// figure); projects are the file's own, with a customer each. The settings, quotes and tax rows it
// makes are removed afterwards. Every name, number and id here is made up.

const E = 3;
const DAY = 86_400_000;
const P = '01990000-0000-7000-8000-000000c7';
const fixed = (n: number) => `${P}${n.toString(16).padStart(4, '0')}`;
const ids = {
  tier: fixed(0x0001),
  list: fixed(0x0002),
  pump: fixed(0x0003),
  cable: fixed(0x0004),
  pipe: fixed(0x0005),
  priced: [fixed(0x0010), fixed(0x0011), fixed(0x0012)],
  rates: [fixed(0x0020), fixed(0x0021), fixed(0x0022)],
  curve: [fixed(0x0030), fixed(0x0031)],
};
/** Synthetic list prices of this file's pump, cable and pipe. */
const PRICES = ['41000.00', '88.00', '120.00'];

const SIZING = 'agent:sizing';
const ORCHESTRATOR = 'agent:orchestrator';
const QUOTE = 'sales.quote.create';
const VISIT = 'projects.slot.propose';
const SLA = 'projects.sla.alert';
const DOCUMENTS = 'documents.request.create';
const CHIEF_KIND = 'agents.briefing.compose';
const reason = (r: string) => ({ details: expect.objectContaining({ reason: r }) as unknown });

let lc: Principal; // the leads' owner (a tele-caller of company 3)
let manager: Principal; // the projects' owner
let gm: Principal; // a General Manager of company 3
let engineer: Principal; // this file's own engineer, whom no other suite books
let executive: Principal;

const workers = (): Principal => ({
  ...principalFor('system:workers', [E]),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
  kind: 'system',
});

function run<T = unknown>(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
  now?: Date,
): Promise<T> {
  return asPrincipal(
    principal,
    async (context) =>
      (await runCommand(
        command,
        { context, audit, outbox, ...(now === undefined ? {} : { now }) },
        await asShownNow(command, input),
      )) as T,
  );
}

/**
 * A moment of this case's own, far in the future, so neither an earlier run's records nor another
 * case's fall in its windows (`farMoments()`).
 */
let ownMoment: () => Date;

// --- The leads and the projects --------------------------------------------------------------

/** A pump lead of company 3 owned by the tele-caller, on this file's tier, sized by them. */
async function sizedLead(): Promise<{ leadId: string; sizingId: string }> {
  const lead = await run<{ id: string; account: { id: string } }>(lc, createLead, {
    entityId: E,
    pipelineKey: 'farmer_pumps',
    contact: { name: 'Promotion path customer', phone: testPhone() },
    account: { type: 'household' },
    site: { type: 'borewell', village: 'Promotion path village' },
  });
  await run(executive, setAccountTier, {
    entityId: E,
    accountId: lead.account.id,
    tierId: ids.tier,
    seen: { tierId: null },
  });
  const sizing = await run<{ id: string }>(lc, recordSizing, {
    entityId: E,
    opportunityId: lead.id,
    sizing: {
      kind: 'pump',
      itemId: ids.pump,
      inputs: {
        pumpType: 'submersible',
        drive: 'grid',
        pipeMaterial: 'hdpe',
        staticLevelM: 30,
        drawdownM: 5,
        deliveryHeightM: 2,
        pipeLengthM: 50,
        pipeInnerDiameterMm: 50,
        flowLph: 18_000,
      },
    },
  });
  return { leadId: lead.id, sizingId: sizing.id };
}

const PUMP_LINES = [
  { itemId: ids.pump, qty: '1', worksContract: false },
  { itemId: ids.cable, qty: '30', worksContract: false },
  { itemId: ids.pipe, qty: '40', worksContract: false },
];

interface Project {
  projectId: string;
  accountId: string;
  surveyId: string;
}

/** An active standard project of company 3 run by the manager, made 20 days ago: its survey is late. */
async function makeProject(): Promise<Project> {
  const c = await whatsappCustomer(E);
  const order = newId();
  const projectId = newId();
  const surveyId = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                 round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${E}, ${`G6/SO/2098-99/${order.slice(-8)}`}, '2098-99', ${c.accountId},
                'farm', ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(),
                ${manager.id}, ${manager.id})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                 scheme, flow, state, owner_id, created_at, state_changed_at, created_by)
        values (${projectId}, ${E}, ${`G6/PRJ/2098-99/${projectId.slice(-8)}`}, '2098-99', ${order},
                ${c.accountId}, 'farmer_pumps', 'none', 'standard', 'active', ${manager.id},
                now() - interval '20 days', now() - interval '20 days', ${manager.id})`;
      await tx`insert into project_milestones (id, entity_id, project_id, position, key) values
        (${surveyId}, ${E}, ${projectId}, 1, 'survey'),
        (${newId()}, ${E}, ${projectId}, 2, 'dispatch'),
        (${newId()}, ${E}, ${projectId}, 3, 'install')`;
    }),
  );
  return { projectId, accountId: c.accountId, surveyId };
}

let visitDay = 0;
/** A two-hour visit by this file's engineer at 10:00 in India, on a day far ahead no visit used. */
function nextVisit(project: Project) {
  visitDay += 1;
  const day = new Date(Date.UTC(2097, 2, 1) + visitDay * DAY).toISOString().slice(0, 10);
  return {
    milestoneId: project.surveyId,
    engineerId: engineer.id,
    startsAt: new Date(`${day}T10:00:00+05:30`).toISOString(),
    endsAt: new Date(`${day}T12:00:00+05:30`).toISOString(),
  };
}

// --- The three paths ---------------------------------------------------------------------------

interface Filed {
  answer: AgentRunDto;
  /** Who the work is for, who decides it in the inbox, and who undoes it. */
  person: Principal;
  /** The lead or project the proposal is about. */
  subject: { type: 'opportunity' | 'project'; id: string };
}

interface PromotionPath {
  agent: typeof SIZING | typeof ORCHESTRATOR;
  actionType: string;
  /** The agent files one proposal about a subject of its own, as its run does. */
  file: () => Promise<Filed>;
  /** A person's change of an editable field in the inbox; null when nothing is editable. */
  edit: ((filed: Filed) => Record<string, string>) | null;
  /** What the page the person changes it on shows them, for a command held to that. */
  shown?: (filed: Filed, changes: Record<string, string>) => Promise<unknown>;
  /** Who decides it in the inbox: the person it is for, or a General Manager for an alert. */
  decider: (filed: Filed) => Principal;
  /** What the run under Automatic made, read back: state and maker. */
  made: (resultId: string) => Promise<Record<string, unknown> | undefined>;
  /** What it made, as a person who never touched it reads it. */
  madeAsExpected: Record<string, unknown>;
  /** The person's undo of what it made. */
  undo: (filed: Filed, resultId: string) => Promise<unknown>;
}

function recordRun(agent: AgentRoleKey, actionType: string, purpose: string, proposal: unknown) {
  return run<AgentRunDto>(agentPrincipal(agent, E), recordAgentRun, {
    entityId: E,
    agent,
    purpose,
    actionType,
    model: null,
    tokensIn: 0,
    tokensOut: 0,
    costPaise: 0,
    durationMs: 10,
    ended: 'completed',
    proposal,
  });
}

const PATHS: PromotionPath[] = [
  {
    agent: SIZING,
    actionType: QUOTE,
    async file() {
      const { leadId, sizingId } = await sizedLead();
      const answer = await recordRun(SIZING, QUOTE, SIZING_PURPOSE, {
        input: { entityId: E, opportunityId: leadId, scheme: 'none', sizingId, lines: PUMP_LINES },
        subjectType: 'opportunity',
        subjectId: leadId,
        assigneeId: lc.id,
      });
      return { answer, person: lc, subject: { type: 'opportunity', id: leadId } };
    },
    edit: () => ({ lines: JSON.stringify([PUMP_LINES[0], { ...PUMP_LINES[1], qty: '35' }]) }),
    shown: (filed, { lines = '[]' }) =>
      asPrincipal(filed.person, async (ctx) => {
        const input = { entityId: E, opportunityId: filed.subject.id, scheme: 'none' };
        const quote = await previewQuote(ctx, { ...input, lines: JSON.parse(lines) as unknown });
        return { grandTotal: quote.totals.grandTotal };
      }),
    decider: (filed) => filed.person,
    made: async (id) => {
      const [row] = await asMigrator(
        (m) => m<{ state: string; created_by: string }[]>`
          select state, created_by from quotes where id = ${id}`,
      );
      return row;
    },
    // A draft, never sent.
    madeAsExpected: { state: 'draft', created_by: agentPrincipal(SIZING, E).id },
    undo: (filed, quoteId) =>
      run(filed.person, withdrawQuote, { entityId: E, quoteId, reason: 'Not wanted yet' }),
  },
  {
    agent: ORCHESTRATOR,
    actionType: VISIT,
    async file() {
      const project = await makeProject();
      const answer = await recordRun(ORCHESTRATOR, VISIT, 'project_orchestration', {
        input: { entityId: E, projectId: project.projectId, ...nextVisit(project) },
        subjectType: 'project',
        subjectId: project.projectId,
        assigneeId: manager.id,
      });
      return { answer, person: manager, subject: { type: 'project', id: project.projectId } };
    },
    edit: () => {
      visitDay += 1;
      const day = new Date(Date.UTC(2097, 2, 1) + visitDay * DAY).toISOString().slice(0, 10);
      return { startsAt: `${day}T14:00:00+05:30`, endsAt: `${day}T16:00:00+05:30` };
    },
    decider: (filed) => filed.person,
    made: async (id) => {
      const [row] = await asMigrator(
        (m) => m<{ state: string; proposed_by: string; confirmed_at: Date | null }[]>`
          select state, proposed_by, confirmed_at from schedule_slots where id = ${id}`,
      );
      return row;
    },
    // Left proposed, for a person to confirm on the board.
    madeAsExpected: {
      state: 'proposed',
      proposed_by: agentPrincipal(ORCHESTRATOR, E).id,
      confirmed_at: null,
    },
    undo: (filed, slotId) =>
      run(filed.person, cancelSlot, { entityId: E, slotId, reason: 'Not needed yet' }),
  },
  {
    agent: ORCHESTRATOR,
    actionType: SLA,
    async file() {
      const project = await makeProject();
      const answer = await recordRun(ORCHESTRATOR, SLA, 'project_orchestration', {
        input: { entityId: E, projectId: project.projectId, milestoneId: project.surveyId },
        subjectType: 'project',
        subjectId: project.projectId,
      });
      return { answer, person: manager, subject: { type: 'project', id: project.projectId } };
    },
    edit: null,
    // The company's inbox, never the owner the alert is about.
    decider: () => gm,
    made: async (id) => {
      const [row] = await asMigrator(
        (m) => m<{ recipient_id: string | null; created_by: string }[]>`
          select recipient_id, created_by from project_sla_alerts where id = ${id}`,
      );
      return row;
    },
    madeAsExpected: { created_by: agentPrincipal(ORCHESTRATOR, E).id },
    undo: (filed, alertId) =>
      run(filed.person, dismissLateStep, { entityId: E, alertId, reason: 'not_late' }),
  },
];

// --- Settings and figures --------------------------------------------------------------------

/** Removes every setting of the two agents in company 3, and Automatic of the voice test's types. */
async function clearSettings(): Promise<void> {
  await asMigrator(async (m) => {
    await m`delete from agent_configs where entity_id = ${E} and agent = any(${[SIZING, ORCHESTRATOR]})`;
    await m`delete from agent_configs where entity_id = ${E}
              and agent = any(${['agent:copilot', 'agent:concierge']})
              and action_type = 'crm.task.create'`;
  });
}

/** One action type of an agent in company 3 set to `autonomy`, as the owner would store it. */
async function setAutonomy(agent: string, actionType: string, autonomy: string): Promise<void> {
  await asMigrator(async (m) => {
    await m`delete from agent_configs where agent = ${agent} and entity_id = ${E}
              and action_type = ${actionType}`;
    await m`insert into agent_configs (id, agent, action_type, entity_id, autonomy, created_by)
            values (${newId()}, ${agent}, ${actionType}, ${E}, ${autonomy}, ${executive.id})`;
  });
}

async function settingOf(path: { agent: string; actionType: string }) {
  const [row] = await asMigrator(
    (m) => m<
      { id: string; autonomy: string | null; demotion_cause: string | null; demoted: boolean }[]
    >`select id, autonomy, demotion_cause, demoted_at is not null as demoted from agent_configs
       where agent = ${path.agent} and entity_id = ${E} and action_type = ${path.actionType}`,
  );
  return row;
}

/**
 * Decisions on the action type's Needs approval proposals in company 3, decided at `at`, written
 * as the owner, as AU1's tests write them: `unedited` approved as proposed, `edited` approved after
 * a change, and `rejected`.
 */
async function record(
  path: { agent: AgentRoleKey; actionType: string },
  at: Date,
  counts: { unedited?: number; edited?: number; rejected?: number; overtaken?: number },
): Promise<void> {
  const runId = newId();
  const agent = agentPrincipal(path.agent, E).id;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, request_id)
               values (${runId}, ${E}, ${path.agent}, ${agent}, 'record', ${path.actionType}, 'proposed', 'record')`;
      const decided = (
        n: number,
        state: string,
        edited: boolean,
        overtaken: string | null = null,
      ) =>
        tx`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy, state, edited, overtaken_by, decided_by, decided_at, created_by)
           select gen_random_uuid(), ${E}, ${runId}, ${path.agent}, ${path.actionType}, '{}'::jsonb,
                  'needs_approval', ${state}, ${edited}, ${overtaken}, ${executive.id}, ${at}, ${agent}
             from generate_series(1, ${n})`;
      if ((counts.unedited ?? 0) > 0) await decided(counts.unedited ?? 0, 'approved', false);
      if ((counts.edited ?? 0) > 0) await decided(counts.edited ?? 0, 'approved', true);
      if ((counts.rejected ?? 0) > 0) await decided(counts.rejected ?? 0, 'rejected', false);
      if ((counts.overtaken ?? 0) > 0)
        await decided(counts.overtaken ?? 0, 'rejected', false, 'step_visit');
    }),
  );
}

/** The promotion report's row for the action type, read as the Executive at `now`. */
async function reportRow(path: { agent: string; actionType: string }, now = new Date()) {
  const report = await asPrincipal(executive, (context) =>
    loadPromotionReport(context, { entityId: E }, { now }),
  );
  return report.rows.find((r) => r.agent === path.agent && r.actionType === path.actionType);
}

/** Figures that meet the rule at a moment of the run's own, and the Executive's sign-off on them. */
async function signOff(path: PromotionPath, at = ownMoment()) {
  await record(path, at, { unedited: 200 });
  return run<{ configId: string }>(
    executive,
    signOffPromotion,
    { entityId: E, agent: path.agent, actionType: path.actionType },
    new Date(at.getTime() + DAY),
  );
}

async function actionOf(actionId: string | null) {
  const [row] = await asMigrator(
    (m) => m<
      { state: string; autonomy: string; result_id: string | null; reversed: boolean }[]
    >`select state, autonomy, result_id, reversed_at is not null as reversed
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

async function auditOf(aggregateId: string, command: string) {
  return asMigrator(
    (m) => m<{ actor: string; after: Record<string, unknown> | null }[]>`
      select actor_principal_id as actor, after_json as after from audit_logs
       where aggregate_id = ${aggregateId} and command = ${command} order by created_at`,
  );
}

/** Admin › Agents' row of the action type, read as an Executive of the company. */
async function adminRow(path: { agent: string; actionType: string }) {
  const screen = await asPrincipal(
    principalFor('executive', [E], { id: executive.id }),
    (context) => loadAgentSettings(context),
  );
  return screen.agents
    .find((a) => a.agent === path.agent)
    ?.actionTypes.find((t) => t.actionType === path.actionType);
}

// --- Set-up ------------------------------------------------------------------------------------

async function removeQuoteRows(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`alter table quote_lines disable trigger quote_lines_append_only`;
      await tx`alter table quote_versions disable trigger quote_versions_append_only`;
      const quotes = tx`select id from quotes where price_list_id = ${ids.list}`;
      await tx`delete from quote_versions where quote_id in (${quotes})`;
      await tx`delete from quote_lines where quote_id in (${quotes})`;
      await tx`update quotes set supersedes_id = null where price_list_id = ${ids.list}`;
      await tx`delete from quotes where price_list_id = ${ids.list}`;
      await tx`alter table quote_lines enable trigger quote_lines_append_only`;
      await tx`alter table quote_versions enable trigger quote_versions_append_only`;
      await tx`delete from tax_rates where id = any(${ids.rates})`;
    }),
  );
}

async function person(role: 'project_manager' | 'general_manager' | 'field_engineer') {
  const user = await createTestUser([{ entityId: E, roleKey: role }], {
    name: `promotion path ${role}`,
  });
  return principalFor(role, [E], { id: user.id });
}

beforeAll(async () => {
  ownMoment = await farMoments(E);
  await removeQuoteRows();
  executive = await createTestPrincipal('executive');
  await clearSettings();
  const teamId = await createTestTeam(E, 'promotion path team');
  const user = await createTestUser([{ entityId: E, roleKey: 'tele_caller_lc', teamId }]);
  lc = await createTestPrincipal('tele_caller_lc', [E], { id: user.id, teamId });
  manager = await person('project_manager');
  gm = await person('general_manager');
  engineer = await person('field_engineer');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into price_tiers (id, code, name) values (${ids.tier}, 't_promotion_path', 'Promotion path test tier')
        on conflict (id) do update set is_active = true, archived_at = null`;
      await tx`insert into items (id, sku, name, category, hsn, unit, is_dcr, specs_json) values
        (${ids.pump}, 'PP-PUMP', 'promotion path test pump', 'pump', '8413', 'nos', false,
         ${tx.json({ hp: 7.5, kw: 5.5, phase: 'three', pumpType: 'submersible', outletMm: 50, maxHeadM: 50 })}),
        (${ids.cable}, 'PP-CABLE', 'promotion path test cable', 'cable', '8544', 'metre', false, '{}'::jsonb),
        (${ids.pipe}, 'PP-PIPE', 'promotion path test pipe', 'pipe', '3917', 'metre', false,
         ${tx.json({ nominalSizeMm: 50, material: 'HDPE' })})
        on conflict (id) do nothing`;
      await tx`insert into pump_curves (id, item_id, head_m, flow_lph) values
        (${ids.curve[0] ?? ''}, ${ids.pump}, 30.00, 20000.00), (${ids.curve[1] ?? ''}, ${ids.pump}, 50.00, 16000.00)
        on conflict (id) do nothing`;
      await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, approved_by, approved_at)
        values (${ids.list}, ${ids.tier}, ${E}, 1, '2026-04-01', ${executive.id}, now())
        on conflict (id) do update set archived_at = null, approved_by = ${executive.id}, approved_at = now()`;
      await tx`alter table price_list_items disable trigger price_list_items_log_change`;
      await tx`delete from price_list_items where price_list_id = ${ids.list}`;
      for (const [i, itemId] of [ids.pump, ids.cable, ids.pipe].entries()) {
        await tx`insert into price_list_items (id, price_list_id, item_id, kit_id, price)
          values (${ids.priced[i] ?? ''}, ${ids.list}, ${itemId}, null, ${PRICES[i] ?? ''})`;
        await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref)
          values (${ids.rates[i] ?? ''}, ${itemId}, 12.00, '2026-04-01', 'promotion path test')`;
      }
      await tx`alter table price_list_items enable trigger price_list_items_log_change`;
    }),
  );
});

afterAll(async () => {
  await clearSettings();
  await removeQuoteRows();
  await asMigrator(async (m) => {
    await m`update price_lists set archived_at = now() where id = ${ids.list}`;
    await m`update price_tiers set is_active = false, archived_at = now() where id = ${ids.tier}`;
  });
  await closeDb();
});

// --- The path, per action type -----------------------------------------------------------------

describe.each(PATHS.map((p) => [p.actionType, p] as const))(
  'the promotion path of %s',
  (_, path) => {
    const input = { entityId: E, agent: path.agent, actionType: path.actionType };

    it('counts each decision made through the Inbox in the promotion report', async () => {
      await clearSettings();
      await setAutonomy(path.agent, path.actionType, 'needs_approval');
      const before = await reportRow(path);
      const approved = await path.file();
      const rejected = await path.file();
      for (const filed of [approved, rejected]) expect(filed.answer.outcome).toBe('proposed');
      const item = (filed: Filed) => ({ entityId: E, itemId: filed.answer.inboxItemId });
      expect(await run(path.decider(approved), approveInboxItem, item(approved))).toMatchObject({
        state: 'approved',
        edited: false,
      });
      expect(await run(path.decider(rejected), rejectInboxItem, item(rejected))).toMatchObject({
        state: 'rejected',
      });
      let edited = 0;
      if (path.edit !== null) {
        const changed = await path.file();
        const changes = path.edit(changed);
        const seen = await path.shown?.(changed, changes);
        expect(
          await run(path.decider(changed), editInboxItem, {
            ...item(changed),
            changes,
            ...(seen === undefined ? {} : { seen }),
          }),
        ).toMatchObject({ state: 'approved', edited: true });
        edited = 1;
      }
      const after = await reportRow(path);
      expect({
        decided: (after?.decided ?? 0) - (before?.decided ?? 0),
        unedited: (after?.unedited ?? 0) - (before?.unedited ?? 0),
        edited: (after?.edited ?? 0) - (before?.edited ?? 0),
        rejected: (after?.rejected ?? 0) - (before?.rejected ?? 0),
      }).toEqual({ decided: 2 + edited, unedited: 1, edited, rejected: 1 });
      expect(after?.automaticAvailable).toBe(true);
    });

    it('refuses the sign-off at 199 decided, at 94.5 % unedited, and to a General Manager', async () => {
      await clearSettings();
      // 199 decided, every one unedited: one short of the 200.
      const short = ownMoment();
      await record(path, short, { unedited: 199 });
      await expect(
        run(executive, signOffPromotion, input, new Date(short.getTime() + DAY)),
      ).rejects.toMatchObject(reason('promotion_rule_not_met'));
      // 200 decided, 189 of them unedited: 94.5 %.
      const low = ownMoment();
      await record(path, low, { unedited: 189, edited: 6, rejected: 5 });
      expect(await reportRow(path, new Date(low.getTime() + DAY))).toMatchObject({
        decided: 200,
        unedited: 189,
        uneditedShare: 0.945,
        meetsRule: false,
      });
      await expect(
        run(executive, signOffPromotion, input, new Date(low.getTime() + DAY)),
      ).rejects.toMatchObject(reason('promotion_rule_not_met'));
      // The rule met, but a General Manager holds no sign-off.
      const met = ownMoment();
      await record(path, met, { unedited: 200 });
      await expect(
        run(gm, signOffPromotion, input, new Date(met.getTime() + DAY)),
      ).rejects.toMatchObject({ code: 'forbidden' });
      expect(await settingOf(path)).toBeUndefined();
    });

    it('signs off at 200 decided and 95 % unedited, its audit row holding the figures', async () => {
      await clearSettings();
      const at = ownMoment();
      await record(path, at, { unedited: 190, edited: 6, rejected: 4 });
      const answer = await run<{ configId: string }>(
        executive,
        signOffPromotion,
        input,
        new Date(at.getTime() + DAY),
      );
      expect(answer).toMatchObject({
        ...input,
        autonomy: 'automatic',
        decided: 200,
        unedited: 190,
        uneditedShare: 0.95,
      });
      expect(await settingOf(path)).toMatchObject({ autonomy: 'automatic', demoted: false });
      expect(await auditOf(answer.configId, 'agents.promotion.signoff')).toEqual([
        {
          actor: executive.id,
          after: {
            autonomy: 'automatic',
            decided: 200,
            unedited: 190,
            editedCount: 6,
            rejectedCount: 4,
            uneditedPct: 95,
            windowDays: 90,
          },
        },
      ]);
    });

    it('runs the next proposal as the agent through its own command, and tells its person', async () => {
      await clearSettings();
      await signOff(path);
      const filed = await path.file();
      expect(filed.answer).toMatchObject({ outcome: 'acted', inboxItemId: null });
      const action = await actionOf(filed.answer.actionId);
      expect(action).toMatchObject({ state: 'executed', autonomy: 'automatic', reversed: false });
      const resultId = action?.result_id ?? '';
      expect(await path.made(resultId)).toMatchObject(path.madeAsExpected);
      // Through the action type's own command, audited as the agent.
      expect((await auditOf(resultId, path.actionType)).map((r) => r.actor)).toEqual([
        agentPrincipal(path.agent, E).id,
      ]);
      expect(await eventsOf(filed.answer.actionId ?? '')).toMatchObject([
        {
          type: 'agents.action.executed',
          payload: {
            agent: path.agent,
            actionType: path.actionType,
            subjectType: filed.subject.type,
            subjectId: filed.subject.id,
          },
        },
      ]);
      const executed = (await eventsOf(filed.answer.actionId ?? ''))[0]?.payload ?? {};
      await run(workers(), notifyEvent, {
        event: 'agents.action.executed',
        entityId: E,
        eventId: newId(),
        actionId: filed.answer.actionId,
        subjectType: executed.subjectType,
        subjectId: executed.subjectId,
        assigneeId: executed.assigneeId ?? null,
      });
      const notices = await asMigrator(
        (m) => m<{ user_id: string; type: string }[]>`
        select user_id, type from notifications
         where dedupe_key = ${`agent_acted:${filed.answer.actionId ?? ''}`}`,
      );
      expect(notices).toEqual([{ user_id: filed.person.id, type: 'agent_acted' }]);
      if (path.actionType === SLA) {
        // The alert itself tells the project's owner the step is late.
        expect(await path.made(resultId)).toMatchObject({ recipient_id: manager.id });
        await run(workers(), notifyEvent, {
          event: 'projects.sla.alerted',
          entityId: E,
          eventId: newId(),
          alertId: resultId,
        });
        const late = await asMigrator(
          (m) => m<{ user_id: string; type: string }[]>`
          select user_id, type from notifications where subject_id = ${resultId}`,
        );
        expect(late).toEqual([{ user_id: manager.id, type: 'project_step_late' }]);
      }
    });

    it('a person’s undo demotes the action type at once, audited, with its event', async () => {
      await clearSettings();
      const { configId } = await signOff(path);
      const filed = await path.file();
      expect(filed.answer.outcome).toBe('acted');
      const resultId = (await actionOf(filed.answer.actionId))?.result_id ?? '';
      await path.undo(filed, resultId);
      expect(await actionOf(filed.answer.actionId)).toMatchObject({ reversed: true });
      expect(await settingOf(path)).toMatchObject({
        id: configId,
        autonomy: 'needs_approval',
        demotion_cause: 'reversed',
        demoted: true,
      });
      expect(await auditOf(configId, 'agents.reversal.note')).toEqual([
        {
          actor: filed.person.id,
          after: { autonomy: 'needs_approval', demotionCause: 'reversed' },
        },
      ]);
      expect(await eventsOf(configId)).toEqual([
        {
          type: 'agents.autonomy.demoted',
          payload: { v: 1, agent: path.agent, actionType: path.actionType, cause: 'reversed' },
        },
      ]);
      expect(await adminRow(path)).toMatchObject({
        autonomy: 'needs_approval',
        lastDemotion: { cause: 'reversed' },
      });
      // The next proposal waits for a person again.
      expect((await path.file()).answer.outcome).toBe('proposed');
    });

    it('the nightly check demotes it after a fresh sign-off once its 7-day share is under 90 %', async () => {
      await clearSettings();
      const at = ownMoment();
      // Signed off on figures a month old, outside the check's seven days.
      await record(path, new Date(at.getTime() - 30 * DAY), { unedited: 200 });
      const { configId } = await run<{ configId: string }>(executive, signOffPromotion, input, at);
      const night = new Date(at.getTime() + DAY);
      const check = () =>
        run<{ demoted: number }>(workers(), checkDemotions, { entityId: E }, night);
      // 9 of 10 approved as proposed: 90 %, not under the rule.
      await record(path, at, { unedited: 9, rejected: 1 });
      expect(await check()).toMatchObject({ demoted: 0 });
      expect(await settingOf(path)).toMatchObject({ autonomy: 'automatic', demoted: false });
      // Rejections of suggestions overtaken by a visit or the project's end count for nothing.
      await record(path, at, { overtaken: 5 });
      expect(await check()).toMatchObject({ demoted: 0 });
      // 9 of 11.
      await record(path, at, { rejected: 1 });
      expect(await check()).toMatchObject({ demoted: 1 });
      expect(await settingOf(path)).toMatchObject({
        autonomy: 'needs_approval',
        demotion_cause: 'unedited_share_low',
        demoted: true,
      });
      expect(await auditOf(configId, 'agents.autonomy.demote_check')).toEqual([
        {
          actor: SYSTEM_WORKERS_PRINCIPAL_ID,
          after: {
            autonomy: 'needs_approval',
            demotionCause: 'unedited_share_low',
            decided: 11,
            unedited: 9,
            uneditedPct: 81.82,
          },
        },
      ]);
      expect(await eventsOf(configId)).toEqual([
        {
          type: 'agents.autonomy.demoted',
          payload: {
            v: 1,
            agent: path.agent,
            actionType: path.actionType,
            cause: 'unedited_share_low',
          },
        },
      ]);
      // Admin › Agents, read as the Executive, shows the last demotion and why.
      expect(await adminRow(path)).toMatchObject({
        autonomy: 'needs_approval',
        automaticAvailable: true,
        lastDemotion: { cause: 'unedited_share_low' },
      });
    });
  },
);

// --- What never runs on its own ------------------------------------------------------------------

describe('what never runs on its own', () => {
  it('documents.request.create: no sign-off, and Automatic stored still files it for a person', async () => {
    await clearSettings();
    await expect(
      run(executive, signOffPromotion, { entityId: E, agent: ORCHESTRATOR, actionType: DOCUMENTS }),
    ).rejects.toMatchObject(reason('agent_action_not_automatic'));
    await setAutonomy(ORCHESTRATOR, DOCUMENTS, 'automatic');
    const project = await makeProject();
    const answer = await recordRun(ORCHESTRATOR, DOCUMENTS, 'project_orchestration', {
      input: { entityId: E, projectId: project.projectId, stepKey: 'survey' },
      subjectType: 'project',
      subjectId: project.projectId,
      assigneeId: manager.id,
    });
    expect(answer.outcome).toBe('proposed');
    expect(await actionOf(answer.actionId)).toMatchObject({
      state: 'proposed',
      autonomy: 'needs_approval',
      result_id: null,
    });
    const requests = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from document_requests where project_id = ${project.projectId}`,
    );
    expect(requests[0]?.n).toBe(0);
    expect(
      (await adminRow({ agent: ORCHESTRATOR, actionType: DOCUMENTS }))?.automaticAvailable,
    ).toBe(false);
  });

  it('the Chief of Staff’s kind offers no sign-off', async () => {
    await expect(
      run(executive, signOffPromotion, {
        entityId: E,
        agent: 'agent:chief',
        actionType: CHIEF_KIND,
      }),
    ).rejects.toMatchObject(reason('agent_action_not_automatic'));
    expect(
      (await reportRow({ agent: 'agent:chief', actionType: CHIEF_KIND }))?.automaticAvailable,
    ).toBe(false);
  });

  it('a voice proposal stays proposed with every agent’s task Automatic, and counts in no figures', async () => {
    await clearSettings();
    for (const agent of ['agent:copilot', 'agent:concierge']) {
      await setAutonomy(agent, 'crm.task.create', 'automatic');
    }
    const name = `Prakash t${testTag(24)}`;
    const lead = await run<{ id: string }>(executive, createLead, {
      entityId: E,
      pipelineKey: 'farmer_pumps',
      contact: { name, phone: testPhone() },
      account: { type: 'farm' },
      site: { type: 'borewell', village: `Gaon ${name}`, pin: '422001' },
    });
    const speaker = principalFor('executive', [E], { id: executive.id });
    const before = await Promise.all(
      ['agent:copilot', 'agent:concierge'].map((agent) =>
        reportRow({ agent, actionType: 'crm.task.create' }),
      ),
    );
    const grant = await executeCommand(speaker, { entityIds: [E] }, startVoiceSession, {
      mode: 'command',
      consentRecording: false,
    });
    const voice = voiceSessionPrincipal(speaker, grant.sessionId, grant.entity_ids);
    if (voice === undefined) throw new Error('no voice principal');
    const tomorrow = new Date(Date.now() + DAY + 330 * 60_000).toISOString().slice(0, 10);
    const spoken: VoiceCommandSpoken = {
      actionType: 'crm.task.create',
      lead: name,
      person: 'self',
      kind: 'callback',
      date: tomorrow,
      time: '10:00',
    };
    const filed = await executeCommand(voice, { entityIds: [E] }, proposeVoiceCommand, spoken);
    expect(filed).toMatchObject({ outcome: 'filed', choices: 1 });
    const rows = await asMigrator(
      (m) => m<{ state: string; result_id: string | null }[]>`
        select state, result_id from voice_commands where group_id = ${filed.groupId ?? newId()}`,
    );
    expect(rows).toEqual([{ state: 'proposed', result_id: null }]);
    const [counts] = await asMigrator(
      (m) => m<{ tasks: number; actions: number }[]>`
        select (select count(*)::int from tasks where opportunity_id = ${lead.id}) as tasks,
               (select count(*)::int from agent_actions
                 where entity_id = ${E} and input_json ->> 'opportunityId' = ${lead.id}) as actions`,
    );
    expect(counts).toEqual({ tasks: 0, actions: 0 });
    const after = await Promise.all(
      ['agent:copilot', 'agent:concierge'].map((agent) =>
        reportRow({ agent, actionType: 'crm.task.create' }),
      ),
    );
    expect(after.map((r) => r?.decided)).toEqual(before.map((r) => r?.decided));
  });
});
