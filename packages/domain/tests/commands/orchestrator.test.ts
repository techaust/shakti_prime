// AG2 the Project Orchestrator (docs/03-roadmap-appendix/phase6.md §5, the run file
// docs/runs/phase6/ag2-orchestrator.md): projects.sla.alert and projects.sla.dismiss, and the
// agent's three action types through agents.run.record and the Agent Inbox, on real Postgres.
// Projects are made in company 3 with the migrator connection, each with a customer of its own
// (a WhatsApp chat and a service consent when it asks for documents); company 4 is the wrong one.
// Visits are proposed far ahead for this file's own engineer, so no other suite's visits meet them.
// The Orchestrator's settings this file makes in company 3 are removed afterwards. Every customer,
// number and id here is made up.
import {
  AGENT_PRINCIPAL_IDS,
  newId,
  ORCHESTRATOR_ACTION_TYPES,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type AgentRunDto,
  type Principal,
  type SlaAlertDto,
} from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  principalFor,
  tierId,
  whatsappChannel,
  whatsappCustomer,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runOrchestrator } from '../../src/ai/orchestrator/run';
import { createAiProvider } from '../../src/ai/provider';
import { agentPrincipal } from '../../src/ai/runtime';
import { fakeModelTransport, fakeReply } from '../../src/ai/transport';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import {
  approveInboxItem,
  dismissInboxItem,
  rejectInboxItem,
} from '../../src/commands/agents/inbox';
import { listInbox } from '../../src/queries/agents/inbox';
import { recordAgentRun } from '../../src/commands/agents/record-run';
import { requestDocuments } from '../../src/commands/documents/request';
import { notifyEvent } from '../../src/commands/notifications/notify';
import { cancelSlot, confirmSlot, proposeSlot } from '../../src/commands/projects/schedule-slots';
import { alertLateStep, dismissLateStep } from '../../src/commands/projects/sla-alerts';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { memoryKeyValue } from '../../src/ports/key-value';
import { memoryLogger } from '../../src/ports/logger';
import { asShownNow } from '../schedule-shown';

const E = 3;
const OTHER = 4;
const ORCHESTRATOR = 'agent:orchestrator';
const { visit: VISIT, documents: DOCUMENTS, sla: SLA } = ORCHESTRATOR_ACTION_TYPES;
const reason = (r: string) => ({ details: expect.objectContaining({ reason: r }) as unknown });

let manager: Principal; // Project Manager of company 3, who runs this file's projects
let gm: Principal; // General Manager of company 3
let engineer: Principal; // Field Engineer of company 3, this file's own
let executive: Principal;
const orchestrator = (entityId = E) => agentPrincipal(ORCHESTRATOR, entityId);
const workers = (): Principal => ({
  ...principalFor('system:workers', [E]),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
  kind: 'system',
});

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(
    principal,
    async (context) =>
      (await runCommand(
        command,
        { context, audit, outbox, hosted: false },
        await asShownNow(command, input),
      )) as T,
  );
}

async function person(role: 'project_manager' | 'general_manager' | 'field_engineer') {
  const user = await createTestUser([{ entityId: E, roleKey: role }], {
    name: `orchestrator suite ${role}`,
  });
  return principalFor(role, [E], { id: user.id });
}

interface Project {
  projectId: string;
  accountId: string;
  /** The steps by key: survey (1), dispatch (2), install (3). */
  steps: Record<'survey' | 'dispatch' | 'install', string>;
}

/**
 * A standard project of company 3 for a new customer of its own, run by `owner` (none when null),
 * made `daysAgo` days ago, in `state`; with a WhatsApp chat and a service consent when `chat`.
 */
async function makeProject(
  options: { owner?: string | null; daysAgo?: number; state?: string; chat?: boolean } = {},
): Promise<Project> {
  const owner = options.owner === undefined ? manager.id : options.owner;
  const c = await whatsappCustomer(E);
  const channel = (await whatsappChannel(E)).channelId;
  const order = newId();
  const projectId = newId();
  const steps = { survey: newId(), dispatch: newId(), install: newId() };
  const state = options.state ?? 'active';
  const since = `${String(options.daysAgo ?? 20)} days`;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                 round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${E}, ${`AG2/SO/2098-99/${order.slice(-8)}`}, '2098-99', ${c.accountId},
                'farm', ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(),
                ${manager.id}, ${manager.id})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                 scheme, flow, state, hold_reason, owner_id, created_at, state_changed_at, created_by)
        values (${projectId}, ${E}, ${`AG2/PRJ/2098-99/${projectId.slice(-8)}`}, '2098-99', ${order},
                ${c.accountId}, 'farmer_pumps', 'none', 'standard', ${state},
                ${state === 'on_hold' ? 'orchestrator suite hold' : null}, ${owner},
                now() - ${since}::interval, now() - ${since}::interval, ${manager.id})`;
      await tx`insert into project_milestones (id, entity_id, project_id, position, key) values
        (${steps.survey}, ${E}, ${projectId}, 1, 'survey'),
        (${steps.dispatch}, ${E}, ${projectId}, 2, 'dispatch'),
        (${steps.install}, ${E}, ${projectId}, 3, 'install')`;
      if (options.chat === true) {
        await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id,
                   contact_phone_id, last_inbound_at, created_by)
          values (${newId()}, ${E}, ${channel}, ${c.waId}, ${c.accountId}, ${c.phoneId},
                  now() - interval '2 hours', ${c.owner.id})`;
        await tx`insert into consents (id, contact_id, channel, purpose, source, text_version, given_at, created_by)
          values (${newId()}, ${c.contactId}, 'whatsapp', 'service', 'whatsapp_opt_in', 'v1',
                  now() - interval '1 day', ${c.owner.id})`;
      }
    }),
  );
  return { projectId, accountId: c.accountId, steps };
}

/** Sets the Orchestrator's autonomy for one action type in company 3, as the owner. */
async function setAutonomy(actionType: string, autonomy: string): Promise<void> {
  await asMigrator(async (m) => {
    await m`delete from agent_configs where agent = ${ORCHESTRATOR} and entity_id = ${E}
              and action_type = ${actionType}`;
    await m`insert into agent_configs (id, agent, action_type, entity_id, autonomy, created_by)
            values (${newId()}, ${ORCHESTRATOR}, ${actionType}, ${E}, ${autonomy}, ${executive.id})`;
  });
}

async function autonomyOf(actionType: string) {
  const [row] = await asMigrator(
    (m) => m<{ autonomy: string | null; demotion_cause: string | null }[]>`
      select autonomy, demotion_cause from agent_configs
       where agent = ${ORCHESTRATOR} and entity_id = ${E} and action_type = ${actionType}`,
  );
  return row;
}

async function clearSettings(): Promise<void> {
  await asMigrator(
    (m) => m`delete from agent_configs where agent = ${ORCHESTRATOR} and entity_id = ${E}`,
  );
}

/** The agent records one proposal of `actionType` about the project. */
function propose(
  actionType: string,
  project: Project,
  input: Record<string, unknown>,
  assigneeId?: string,
): Promise<AgentRunDto> {
  return run<AgentRunDto>(orchestrator(), recordAgentRun, {
    entityId: E,
    agent: ORCHESTRATOR,
    purpose: 'project_orchestration',
    actionType,
    model: null,
    tokensIn: 0,
    tokensOut: 0,
    costPaise: 0,
    durationMs: 10,
    ended: 'completed',
    proposal: {
      input: { entityId: E, projectId: project.projectId, ...input },
      subjectType: 'project',
      subjectId: project.projectId,
      ...(assigneeId === undefined ? {} : { assigneeId }),
    },
  });
}

/** A visit by this file's engineer on `day` (far ahead) at 10:00 in India, two hours long. */
const visitAt = (project: Project, day: string) => ({
  milestoneId: project.steps.survey,
  engineerId: engineer.id,
  startsAt: new Date(`${day}T10:00:00+05:30`).toISOString(),
  endsAt: new Date(`${day}T12:00:00+05:30`).toISOString(),
});

/** Polls until a backend other than `holder` waits on a lock it holds; fails after 10 s. */
async function waitForLockWait(holder: number): Promise<void> {
  const deadline = Date.now() + 10_000;
  await asMigrator(async (m) => {
    for (;;) {
      const [row] = await m<{ waiting: number }[]>`
        select count(*)::int as waiting
          from pg_stat_activity
         where pid <> ${holder}
           and wait_event_type = 'Lock'
           and ${holder} = any (pg_blocking_pids(pid))`;
      if ((row?.waiting ?? 0) > 0) return;
      if (Date.now() > deadline) {
        throw new Error('the second dismissal did not wait on the first within 10 seconds');
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  });
}

async function actionOf(actionId: string | null) {
  const [row] = await asMigrator(
    (m) =>
      m<
        {
          state: string;
          autonomy: string;
          result_id: string | null;
          refusal_reason: string | null;
        }[]
      >`select state, autonomy, result_id, refusal_reason from agent_actions where id = ${actionId}`,
  );
  return row;
}

async function slotsOf(project: Project) {
  return asMigrator(
    (m) => m<{ id: string; state: string; proposed_by: string; confirmed_at: Date | null }[]>`
      select id, state, proposed_by, confirmed_at from schedule_slots
       where project_id = ${project.projectId} order by created_at`,
  );
}

async function alertsOf(project: Project) {
  return asMigrator(
    (m) => m<
      { id: string; recipient_id: string | null; created_by: string; days_late: number }[]
    >`select id, recipient_id, created_by, days_late from project_sla_alerts
       where project_id = ${project.projectId} order by created_at`,
  );
}

async function requestsOf(project: Project) {
  return asMigrator(
    (m) => m<{ requested_by: string; step_key: string }[]>`
      select requested_by, step_key from document_requests where project_id = ${project.projectId}`,
  );
}

async function noticesAbout(alertId: string) {
  return asMigrator(
    (m) => m<{ user_id: string; type: string; payload_json: Record<string, unknown> }[]>`
      select user_id, type, payload_json from notifications where subject_id = ${alertId}`,
  );
}

beforeAll(async () => {
  manager = await person('project_manager');
  gm = await person('general_manager');
  engineer = await person('field_engineer');
  executive = await createTestPrincipal('executive', [E, OTHER]);
  await whatsappChannel(E);
  // The company's approved template for asking for documents (J7's), unless one is there.
  await asMigrator(
    (m) => m`insert into whatsapp_templates (id, entity_id, name, label, category, status, purpose,
               params, created_by)
      select ${newId()}, ${E}, 'j7_documents_requested', 'Asking for documents', 'utility',
             'approved', 'documents_requested', '["documents"]'::jsonb, ${executive.id}
       where not exists (select 1 from whatsapp_templates
                          where entity_id = ${E} and purpose = 'documents_requested')`,
  );
  await clearSettings();
});

afterAll(async () => {
  await clearSettings();
  await closeDb();
});

describe('projects.sla.alert', () => {
  it('is refused to a Field Engineer, an agent without the action type and a company outside the request', async () => {
    const project = await makeProject();
    const input = { entityId: E, projectId: project.projectId, milestoneId: project.steps.survey };
    await expect(run(engineer, alertLateStep, input)).rejects.toMatchObject({ code: 'forbidden' });
    for (const agent of ['agent:copilot', 'agent:chief', 'agent:concierge'] as const) {
      await expect(run(agentPrincipal(agent, E), alertLateStep, input)).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
    await expect(run(manager, alertLateStep, { ...input, entityId: OTHER })).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(await alertsOf(project)).toEqual([]);
  });

  it('is refused when the step is not late, not current, the project on hold, or alerted within the repeat days', async () => {
    const fresh = await makeProject({ daysAgo: 2 });
    await expect(
      run(manager, alertLateStep, {
        entityId: E,
        projectId: fresh.projectId,
        milestoneId: fresh.steps.survey,
      }),
    ).rejects.toMatchObject(reason('sla_step_not_late'));

    const held = await makeProject({ state: 'on_hold' });
    await expect(
      run(manager, alertLateStep, {
        entityId: E,
        projectId: held.projectId,
        milestoneId: held.steps.survey,
      }),
    ).rejects.toMatchObject(reason('sla_project_not_active'));

    const late = await makeProject();
    await expect(
      run(manager, alertLateStep, {
        entityId: E,
        projectId: late.projectId,
        milestoneId: late.steps.dispatch,
      }),
    ).rejects.toMatchObject(reason('sla_step_not_current'));

    const input = { entityId: E, projectId: late.projectId, milestoneId: late.steps.survey };
    await run(manager, alertLateStep, input);
    await expect(run(gm, alertLateStep, input)).rejects.toMatchObject(
      reason('sla_alerted_recently'),
    );
    expect(await alertsOf(late)).toHaveLength(1);
  });

  it('tells the project’s owner, audited with no amount', async () => {
    const project = await makeProject({ daysAgo: 12 });
    const alert = await run<SlaAlertDto>(gm, alertLateStep, {
      entityId: E,
      projectId: project.projectId,
      milestoneId: project.steps.survey,
    });
    expect(alert).toMatchObject({
      projectId: project.projectId,
      milestoneId: project.steps.survey,
      recipientId: manager.id,
      daysLate: 5,
      dismissedAt: null,
    });
    const [event] = await asOutboxPublisher(
      (p) => p<{ type: string; payload: Record<string, unknown> }[]>`
        select type, payload_json as payload from outbox_events where aggregate_id = ${alert.id}`,
    );
    expect(event).toMatchObject({
      type: 'projects.sla.alerted',
      payload: { projectId: project.projectId, milestoneId: project.steps.survey },
    });
    const [audited] = await asMigrator(
      (m) => m<{ actor: string; after: Record<string, unknown> }[]>`
        select actor_principal_id as actor, after_json as after from audit_logs
         where aggregate_id = ${alert.id} and command = 'projects.sla.alert'`,
    );
    expect(audited).toEqual({ actor: gm.id, after: { daysLate: 5, recipientId: manager.id } });

    await run(workers(), notifyEvent, {
      event: 'projects.sla.alerted',
      entityId: E,
      eventId: newId(),
      alertId: alert.id,
    });
    expect(await noticesAbout(alert.id)).toEqual([
      {
        user_id: manager.id,
        type: 'project_step_late',
        payload_json: { accountId: project.accountId, projectId: project.projectId },
      },
    ]);
  });

  it('tells the company’s General Managers when the project has no owner', async () => {
    const project = await makeProject({ owner: null });
    const alert = await run<SlaAlertDto>(manager, alertLateStep, {
      entityId: E,
      projectId: project.projectId,
      milestoneId: project.steps.survey,
    });
    expect(alert.recipientId).toBeNull();
    await run(workers(), notifyEvent, {
      event: 'projects.sla.alerted',
      entityId: E,
      eventId: newId(),
      alertId: alert.id,
    });
    const told = (await noticesAbout(alert.id)).map((n) => n.user_id);
    expect(told).toContain(gm.id);
    expect(told).not.toContain(manager.id);
  });
});

describe('projects.sla.dismiss', () => {
  async function raised(owner: string | null = manager.id) {
    const project = await makeProject({ owner });
    const alert = await run<SlaAlertDto>(gm, alertLateStep, {
      entityId: E,
      projectId: project.projectId,
      milestoneId: project.steps.survey,
    });
    return { project, alert };
  }

  it('is the recipient’s, once', async () => {
    const { alert } = await raised();
    const input = { entityId: E, alertId: alert.id, reason: 'in_hand' };
    const dismissed = await run<SlaAlertDto>(manager, dismissLateStep, input);
    expect(dismissed).toMatchObject({ dismissedBy: manager.id, dismissReason: 'in_hand' });
    await expect(run(gm, dismissLateStep, input)).rejects.toMatchObject(
      reason('sla_alert_dismissed'),
    );
  });

  it('answers a dismissal that lost the race to another as already dismissed', async () => {
    const { alert } = await raised();
    let holding!: (pid: number) => void;
    const held = new Promise<number>((resolve) => {
      holding = resolve;
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    // The General Manager's dismissal is written and not committed yet.
    const first = asPrincipal(gm, async (context) => {
      await runCommand(
        dismissLateStep,
        { context, audit, outbox, hosted: false },
        { entityId: E, alertId: alert.id, reason: 'in_hand' },
      );
      const [me] = (await context.tx.execute(sql`select pg_backend_pid() as pid`)) as unknown as {
        pid: number;
      }[];
      holding(me?.pid ?? 0);
      await gate;
    });
    const holder = await held;
    let settled = false;
    // The owner reads the alert still open, so their update waits on the first one's row.
    const second = run(manager, dismissLateStep, {
      entityId: E,
      alertId: alert.id,
      reason: 'not_late',
    })
      .then(
        () => 'dismissed',
        (e: unknown) => e,
      )
      .finally(() => {
        settled = true;
      });
    try {
      await waitForLockWait(holder);
      expect(settled).toBe(false);
    } finally {
      release();
      await first;
    }
    expect(await second).toMatchObject(reason('sla_alert_dismissed'));
    const [row] = await asMigrator(
      (m) => m<{ dismissed_by: string; dismiss_reason: string }[]>`
        select dismissed_by, dismiss_reason from project_sla_alerts where id = ${alert.id}`,
    );
    expect(row).toEqual({ dismissed_by: gm.id, dismiss_reason: 'in_hand' });
  });

  it('is a writer of the company’s projects’ too, never someone else on the project or an agent', async () => {
    const { project, alert } = await raised();
    await asMigrator(
      (m) => m`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        values (${newId()}, ${E}, ${project.projectId}, ${engineer.id}, ${manager.id})`,
    );
    const input = { entityId: E, alertId: alert.id, reason: 'not_late' };
    await expect(run(engineer, dismissLateStep, input)).rejects.toMatchObject(
      reason('sla_dismiss_not_allowed'),
    );
    await expect(run(orchestrator(), dismissLateStep, input)).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(run(gm, dismissLateStep, { ...input, entityId: OTHER })).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(await run<SlaAlertDto>(gm, dismissLateStep, input)).toMatchObject({
      dismissedBy: gm.id,
      dismissReason: 'not_late',
    });
  });
});

describe('the Orchestrator’s runs', () => {
  const provider = (answer: string) =>
    createAiProvider({
      claude: fakeModelTransport([fakeReply(answer)]),
      voyage: undefined,
      keyValue: memoryKeyValue(),
      logger: memoryLogger(),
    });

  /** A spending limit for the agent in company 3, so its runs may call the model. */
  async function allowSpending(): Promise<void> {
    await asMigrator(async (m) => {
      await m`delete from agent_configs where agent = ${ORCHESTRATOR} and entity_id = ${E}
                and action_type is null`;
      await m`insert into agent_configs (id, agent, action_type, entity_id, daily_spend_cap_paise, enabled, created_by)
              values (${newId()}, ${ORCHESTRATOR}, null, ${E}, 100000, true, ${executive.id})`;
    });
  }

  it('in Shadow records only its actions: no visit, request, alert or notice', async () => {
    await clearSettings();
    await allowSpending();
    const project = await makeProject({ chat: true });
    const answer = JSON.stringify({ visit: { choice: 'S1', reason: 'shortest_trip' } });
    const { runs } = await runOrchestrator(
      { entityId: E, projectId: project.projectId, eventId: newId() },
      { provider: provider(answer) },
    );
    expect(runs.visit?.outcome).toBe('shadowed');
    expect(runs.documents?.outcome).toBe('shadowed');
    expect(runs.sla?.outcome).toBe('shadowed');
    for (const r of Object.values(runs)) {
      expect(r.inboxItemId).toBeNull();
      expect((await actionOf(r.actionId))?.state).toBe('shadowed');
    }
    expect(await slotsOf(project)).toEqual([]);
    expect(await requestsOf(project)).toEqual([]);
    expect(await alertsOf(project)).toEqual([]);
    // The run's trace names the project.
    const traces = await asMigrator(
      (m) => m<{ subject_type: string }[]>`
        select subject_type from agent_run_traces where run_id = ${runs.visit?.runId ?? null}`,
    );
    expect(traces).toEqual([{ subject_type: 'project' }]);
  });

  it('under Needs approval, an approval runs each command as the person', async () => {
    await clearSettings();
    await allowSpending();
    for (const type of [VISIT, DOCUMENTS, SLA]) await setAutonomy(type, 'needs_approval');
    const project = await makeProject({ chat: true });
    const eventId = newId();
    const answer = JSON.stringify({ visit: { choice: 'S1', reason: 'shortest_trip' } });
    const { runs } = await runOrchestrator(
      { entityId: E, projectId: project.projectId, eventId },
      { provider: provider(answer) },
    );
    expect(runs.visit?.outcome).toBe('proposed');
    expect(runs.documents?.outcome).toBe('proposed');
    expect(runs.sla?.outcome).toBe('proposed');
    // The same event again, and a new one, while the suggestions wait: nothing more is filed for
    // the same step.
    const replay = await runOrchestrator(
      { entityId: E, projectId: project.projectId, eventId },
      { provider: provider(answer) },
    );
    expect(replay.runs).toEqual({});
    const later = await runOrchestrator(
      { entityId: E, projectId: project.projectId, eventId: newId() },
      { provider: provider(answer) },
    );
    expect(later.runs).toEqual({});
    // The visit and documents are for the owner; the alert for the company's inbox.
    const items = await asMigrator(
      (m) => m<{ id: string; assignee_id: string | null }[]>`
        select id, assignee_id from inbox_items
         where id = any(${[runs.visit?.inboxItemId, runs.documents?.inboxItemId, runs.sla?.inboxItemId].filter((v): v is string => typeof v === 'string')})
         order by created_at`,
    );
    expect(items.map((i) => i.assignee_id)).toEqual([manager.id, manager.id, null]);

    for (const [who, r] of [
      [manager, runs.visit],
      [manager, runs.documents],
      [gm, runs.sla],
    ] as const) {
      await run(who, approveInboxItem, { entityId: E, itemId: r?.inboxItemId });
    }
    const [slot] = await slotsOf(project);
    expect(slot).toMatchObject({ state: 'proposed', proposed_by: manager.id, confirmed_at: null });
    expect(await requestsOf(project)).toEqual([{ requested_by: manager.id, step_key: 'survey' }]);
    expect(await alertsOf(project)).toMatchObject([
      { recipient_id: manager.id, created_by: gm.id },
    ]);
  });

  it('holds a suggestion a person rejected, and never offers the alert to the owner it is about', async () => {
    await clearSettings();
    await allowSpending();
    for (const type of [VISIT, DOCUMENTS, SLA]) await setAutonomy(type, 'needs_approval');
    const project = await makeProject();
    const answer = JSON.stringify({ visit: { choice: 'S1', reason: 'shortest_trip' } });
    const { runs } = await runOrchestrator(
      { entityId: E, projectId: project.projectId, eventId: newId() },
      { provider: provider(answer) },
    );
    const alert = runs.sla?.inboxItemId ?? null;
    expect(alert).not.toBeNull();
    const listed = (who: Principal) =>
      asPrincipal(who, (context) => listInbox(context, { limit: 100 })).then((page) =>
        page.items.map((i) => i.id),
      );
    // The owner the alert is about neither sees it nor decides it; a General Manager does.
    expect(await listed(manager)).not.toContain(alert);
    expect(await listed(gm)).toContain(alert);
    await expect(
      run(manager, rejectInboxItem, { entityId: E, itemId: alert }),
    ).rejects.toMatchObject(reason('sla_alert_own_project'));
    await run(gm, rejectInboxItem, { entityId: E, itemId: alert });
    // The next run, the next morning's included, files no alert for the step while the
    // rejection holds.
    const later = await runOrchestrator(
      { entityId: E, projectId: project.projectId, eventId: newId() },
      { provider: provider(answer) },
    );
    expect(later.runs.sla).toBeUndefined();
  });

  it('under Suggest, holds a suggestion a person dismissed as one rejected', async () => {
    await clearSettings();
    await allowSpending();
    for (const type of [VISIT, DOCUMENTS, SLA]) await setAutonomy(type, 'suggest');
    const project = await makeProject();
    const answer = JSON.stringify({ visit: { choice: 'S1', reason: 'shortest_trip' } });
    const { runs } = await runOrchestrator(
      { entityId: E, projectId: project.projectId, eventId: newId() },
      { provider: provider(answer) },
    );
    expect(runs.visit?.outcome).toBe('proposed');
    expect(runs.sla?.outcome).toBe('proposed');
    // A Suggest suggestion is met with a dismissal, never a rejection; the owner the alert is
    // about may not dismiss it either.
    await expect(
      run(gm, rejectInboxItem, { entityId: E, itemId: runs.sla?.inboxItemId }),
    ).rejects.toMatchObject(reason('agent_suggestion_only'));
    await expect(
      run(manager, dismissInboxItem, { entityId: E, itemId: runs.sla?.inboxItemId }),
    ).rejects.toMatchObject(reason('sla_alert_own_project'));
    await run(gm, dismissInboxItem, { entityId: E, itemId: runs.sla?.inboxItemId });
    await run(manager, dismissInboxItem, { entityId: E, itemId: runs.visit?.inboxItemId });
    for (const r of [runs.visit, runs.sla]) {
      expect((await actionOf(r?.actionId ?? null))?.state).toBe('dismissed');
    }
    // The next run, the next morning's included, files neither again while the dismissals hold.
    const later = await runOrchestrator(
      { entityId: E, projectId: project.projectId, eventId: newId() },
      { provider: provider(answer) },
    );
    expect(later.runs).toEqual({});
  });

  it('never runs documents.request.create as the agent, even with Automatic stored', async () => {
    await clearSettings();
    await setAutonomy(DOCUMENTS, 'automatic');
    const project = await makeProject({ chat: true });
    const r = await propose(DOCUMENTS, project, { stepKey: 'survey' }, manager.id);
    expect(r.outcome).toBe('proposed');
    expect(await actionOf(r.actionId)).toMatchObject({
      state: 'proposed',
      autonomy: 'needs_approval',
      result_id: null,
    });
    expect(await requestsOf(project)).toEqual([]);
    // Nor may the agent run it directly.
    await expect(
      run(orchestrator(), requestDocuments, {
        entityId: E,
        projectId: project.projectId,
        stepKey: 'survey',
      }),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('under Automatic leaves a proposed visit only, and files one over a conflict for approval', async () => {
    await clearSettings();
    await setAutonomy(VISIT, 'automatic');
    const project = await makeProject();
    const r = await propose(VISIT, project, visitAt(project, '2096-05-04'), manager.id);
    expect(r.outcome).toBe('acted');
    const [slot] = await slotsOf(project);
    expect(slot).toMatchObject({
      state: 'proposed',
      proposed_by: AGENT_PRINCIPAL_IDS[ORCHESTRATOR],
      confirmed_at: null,
    });
    expect(await actionOf(r.actionId)).toMatchObject({ state: 'executed', result_id: slot?.id });
    const [executed] = await asOutboxPublisher(
      (p) => p<{ payload: Record<string, unknown> }[]>`
        select payload_json as payload from outbox_events where aggregate_id = ${r.actionId}`,
    );
    expect(executed?.payload).toMatchObject({
      subjectType: 'project',
      subjectId: project.projectId,
    });

    // A person confirms another visit of the engineer at the same time; the agent's next
    // proposal there clashes, is refused, and waits for a person with the reason.
    const other = await makeProject();
    const booked = await run<{ id: string }>(manager, proposeSlot, {
      entityId: E,
      projectId: other.projectId,
      ...visitAt(other, '2096-05-05'),
    });
    await run(manager, confirmSlot, { entityId: E, slotId: booked.id });
    const third = await makeProject();
    const clash = await propose(VISIT, third, visitAt(third, '2096-05-05'), manager.id);
    expect(clash.outcome).toBe('proposed');
    expect(await actionOf(clash.actionId)).toMatchObject({
      state: 'proposed',
      autonomy: 'needs_approval',
      refusal_reason: 'schedule_conflict',
      result_id: null,
    });
  });

  it('is demoted when a person cancels its proposed visit, not one a person confirmed first', async () => {
    await clearSettings();
    await setAutonomy(VISIT, 'automatic');
    const confirmedFirst = await makeProject();
    const kept = await propose(VISIT, confirmedFirst, visitAt(confirmedFirst, '2096-06-01'));
    const keptSlot = (await actionOf(kept.actionId))?.result_id;
    await run(manager, confirmSlot, { entityId: E, slotId: keptSlot });
    // Confirmed, the visit is the person's: cancelling it later undoes nothing of the agent's.
    await run(manager, cancelSlot, { entityId: E, slotId: keptSlot, reason: 'Customer away' });
    expect(await autonomyOf(VISIT)).toEqual({ autonomy: 'automatic', demotion_cause: null });
    expect(
      await asMigrator(
        (m) => m<{ reversed: boolean }[]>`
          select reversed_at is not null as reversed from agent_actions where id = ${kept.actionId}`,
      ),
    ).toEqual([{ reversed: false }]);

    const project = await makeProject();
    const r = await propose(VISIT, project, visitAt(project, '2096-06-02'));
    const slotId = (await actionOf(r.actionId))?.result_id;
    await run(manager, cancelSlot, { entityId: E, slotId, reason: 'Not needed yet' });
    expect(await autonomyOf(VISIT)).toEqual({
      autonomy: 'needs_approval',
      demotion_cause: 'reversed',
    });
  });

  it('is demoted when the person told says that the step was not late, never when they are on it (D1)', async () => {
    await clearSettings();
    await setAutonomy(SLA, 'automatic');
    const right = await makeProject();
    const first = await propose(SLA, right, { milestoneId: right.steps.survey });
    expect(first.outcome).toBe('acted');
    const [answered] = await alertsOf(right);
    await run(manager, dismissLateStep, { entityId: E, alertId: answered?.id, reason: 'in_hand' });
    expect(await autonomyOf(SLA)).toEqual({ autonomy: 'automatic', demotion_cause: null });
    expect(
      await asMigrator(
        (m) => m<{ reversed: boolean }[]>`
          select reversed_at is not null as reversed from agent_actions where id = ${first.actionId}`,
      ),
    ).toEqual([{ reversed: false }]);

    const project = await makeProject();
    const r = await propose(SLA, project, { milestoneId: project.steps.survey });
    expect(r.outcome).toBe('acted');
    const [alert] = await alertsOf(project);
    expect(alert).toMatchObject({
      recipient_id: manager.id,
      created_by: AGENT_PRINCIPAL_IDS[ORCHESTRATOR],
    });
    await run(manager, dismissLateStep, { entityId: E, alertId: alert?.id, reason: 'not_late' });
    expect(await autonomyOf(SLA)).toEqual({
      autonomy: 'needs_approval',
      demotion_cause: 'reversed',
    });
  });
});
