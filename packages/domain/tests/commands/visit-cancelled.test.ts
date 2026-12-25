import {
  AGENT_PRINCIPAL_IDS,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type InboundWhatsAppRecorded,
  type Principal,
  type WhatsAppMilestoneSent,
  type WhatsAppTemplateDto,
} from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  onFormerNumber,
  principalFor,
  testTag,
  tierId,
  whatsappChannel,
  whatsappCustomer,
  type WhatsAppChannelFixture,
  type WhatsAppCustomerFixture,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { executeQuery } from '../../src/command/execute';
import { runCommand } from '../../src/command/run-command';
import {
  sendWhatsAppMilestone,
  setWhatsAppMilestone,
} from '../../src/commands/messaging/milestones';
import {
  claimWhatsAppMessage,
  recordInboundWhatsApp,
  recordWhatsAppOptOut,
  recordWhatsAppSend,
} from '../../src/commands/messaging/platform';
import { registerWhatsAppTemplate } from '../../src/commands/messaging/templates';
import { archiveEntityChannel, restoreEntityChannel } from '../../src/commands/org/channels';
import { notifyEvent } from '../../src/commands/notifications/notify';
import { cancelForOrder } from '../../src/commands/projects/cancel-for-order';
import { cancelProject } from '../../src/commands/projects/move-project';
import { cancelSlot } from '../../src/commands/projects/schedule-slots';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import {
  readActsWaiting,
  readVisitUntold,
  visitProjectsWaiting,
} from '../../src/queries/messaging/milestones';
import { waitingOutOfUse, waitingUnanswered } from '../../src/queries/messaging/whatsapp';
import { visitCancelCheck } from '../../src/queries/projects/project-visits';
import { heldCommand, meets, waitUntilOneWaitsOn } from '../held-command';
import { asShownNow } from '../schedule-shown';

// What a cancelled visit gives its customer's message (docs/runs/phase7/fu-visit-cancelled.md), on
// real Postgres: the act's event, the rules of the milestone `visit_cancelled`, the check a person
// reads before they cancel against what the queue then answers, and the races, with two
// transactions really open. The whole way from the event to WhatsApp is
// apps/web/tests/visit-cancelled.test.ts. Company 4 is the suite's, company 1 the wrong one. Every
// name and number here is made up.
const E = 4;
const OTHER = 1;
const DAY_MS = 86_400_000;
const RUN = testTag(8);

let exec: Principal;
let manager: Principal;
let otherManager: Principal;
let engineer: Principal;
let caller: Principal;
let channel: WhatsAppChannelFixture;
let approved: WhatsAppTemplateDto;

const workers = (entityIds: number[] = [E]): Principal => ({
  ...principalFor('system:workers', entityIds),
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

async function template(name: string, ok: boolean): Promise<WhatsAppTemplateDto> {
  const made = await run<WhatsAppTemplateDto>(exec, registerWhatsAppTemplate, {
    entityId: E,
    name: `${name}_${RUN}`,
    label: 'Cancelled visit test template',
    category: 'utility',
    params: ['Days'],
  });
  if (ok) {
    await asMigrator(
      (m) => m`update whatsapp_templates set status = 'approved' where id = ${made.id}`,
    );
  }
  return made;
}

const mapTo = (made: WhatsAppTemplateDto, isActive = true) =>
  run(exec, setWhatsAppMilestone, {
    entityId: E,
    milestone: 'visit_cancelled',
    templateId: made.id,
    isActive,
  });

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  const person = async (entityId: number, role: 'project_manager' | 'field_engineer') => {
    const user = await createTestUser([{ entityId, roleKey: role }]);
    return principalFor(role, [entityId], { id: user.id });
  };
  manager = await person(E, 'project_manager');
  otherManager = await person(OTHER, 'project_manager');
  engineer = await person(E, 'field_engineer');
  caller = await createTestPrincipal('tele_caller_cc', [E]);
  channel = await whatsappChannel(E);
  approved = await template('fvcd_approved', true);
});

beforeEach(async () => {
  await mapTo(approved);
});

afterAll(async () => {
  await asMigrator(
    (m) => m`delete from whatsapp_milestones where template_id in
      (select id from whatsapp_templates where name like ${`fvcd\\_%\\_${RUN}`})`,
  );
  await closeDb();
});

interface Customer extends WhatsAppCustomerFixture {
  threadId: string | null;
}

async function customer(options: { chat?: boolean; consent?: boolean } = {}): Promise<Customer> {
  const fixture = await whatsappCustomer(E);
  if (options.consent !== false) {
    await asMigrator(
      (
        m,
      ) => m`insert into consents (id, contact_id, channel, purpose, source, text_version, given_at, created_by)
               values (${newId()}, ${fixture.contactId}, 'whatsapp', 'service', 'whatsapp_opt_in',
                       'cancelled-visit-test', now() - interval '1 day', ${fixture.owner.id})`,
    );
  }
  if (options.chat === false) return { ...fixture, threadId: null };
  const inbound = await run<InboundWhatsAppRecorded>(workers(), recordInboundWhatsApp, {
    phoneNumberId: channel.phoneNumberId,
    waId: fixture.waId,
    providerMessageId: `wamid.${newId()}`,
    kind: 'text',
    body: 'When can someone come?',
    buttonPayload: null,
    sentAt: new Date().toISOString(),
    handledBy: 'people',
  });
  return { ...fixture, threadId: inbound.threadId };
}

interface Project {
  projectId: string;
  orderId: string;
  stepId: string;
}

async function projectOf(accountId: string, entityId = E): Promise<Project> {
  const p = { projectId: newId(), orderId: newId(), stepId: newId() };
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                 round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${p.orderId}, ${entityId}, ${`VD/SO/2098-99/${p.orderId.slice(-8)}`}, '2098-99', ${accountId},
                'farm', ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(),
                ${manager.id}, ${manager.id})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                 scheme, flow, state, owner_id, created_at, state_changed_at, created_by)
        values (${p.projectId}, ${entityId}, ${`VD/PRJ/2098-99/${p.projectId.slice(-8)}`}, '2098-99', ${p.orderId},
                ${accountId}, 'farmer_pumps', 'none', 'standard', 'active', ${manager.id},
                now() - interval '20 days', now() - interval '20 days', ${manager.id})`;
      await tx`insert into project_milestones (id, entity_id, project_id, position, key, state)
        values (${p.stepId}, ${entityId}, ${p.projectId}, 1, 'survey', 'open')`;
    }),
  );
  return p;
}

interface Visit {
  id: string;
  startsAt: Date;
}

async function visitOf(
  project: Project,
  inMs: number | Date,
  state: 'confirmed' | 'proposed' = 'confirmed',
): Promise<Visit> {
  const person = await createTestUser([{ entityId: E, roleKey: 'field_engineer' }]);
  const id = newId();
  const startsAt = inMs instanceof Date ? inMs : new Date(Date.now() + inMs);
  startsAt.setUTCSeconds(0, 0);
  const at = state === 'confirmed' ? new Date() : null;
  await asMigrator(
    (
      m,
    ) => m`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at,
             ends_at, state, proposed_by, confirmed_at, confirmed_by, created_by)
      values (${id}, ${E}, ${project.projectId}, ${project.stepId}, ${person.id}, ${startsAt},
              ${new Date(startsAt.getTime() + 3_600_000)}, ${state}, ${manager.id}, ${at},
              ${at === null ? null : manager.id}, ${manager.id})`,
  );
  return { id, startsAt };
}

const byHand = (visit: Visit) => ({
  entityId: E,
  slotId: visit.id,
  reason: 'The engineer is unwell',
});
const theEnd = (project: Project) => ({
  entityId: E,
  projectId: project.projectId,
  reason: 'The customer left',
});

async function payloadsOf(visits: readonly Visit[]) {
  const rows = await asOutboxPublisher(
    (p) => p<{ visit: string; payload: Record<string, unknown> }[]>`
      select aggregate_id::text as visit, payload_json as payload from outbox_events
       where type = 'projects.visit.cancelled'
         and aggregate_id = any(${visits.map((v) => v.id)}::text[])
       order by sequence`,
  );
  return rows.map((r) => ({
    visit: r.visit,
    cancelledBy: r.payload.cancelledBy,
    visits: r.payload.visits,
  }));
}
const listed = (visits: readonly Visit[]) =>
  visits.map((v) => ({ slotId: v.id, startsAt: v.startsAt.toISOString() }));

/** What the visit worker asks for one cancelled visit. */
const ask = (project: Project, visit: Visit, more: Record<string, unknown> = {}) => ({
  entityId: E,
  milestone: 'visit_cancelled',
  subjectKind: 'project',
  subjectId: project.projectId,
  values: ['Thursday 03-12-2026, 10:30 am'],
  requestedBy: manager.id,
  slotId: visit.id,
  visitTimes: [visit.startsAt.toISOString()],
  ...more,
});
const queue = (project: Project, visit: Visit, more: Record<string, unknown> = {}) =>
  run<WhatsAppMilestoneSent>(workers(), sendWhatsAppMilestone, ask(project, visit, more));

async function check(principal: Principal, projectId: string, entityId = E) {
  const [row] = (await asPrincipal(principal, (ctx) =>
    ctx.tx.execute(
      sql`select app.visit_cancel_check(${entityId}::smallint, ${projectId}::uuid) as answer`,
    ),
  )) as unknown as { answer: string | null }[];
  return row?.answer ?? null;
}

const sendsOf = (project: Project) =>
  asMigrator(
    (m) => m<{ outcome: string; thread_id: string | null }[]>`
      select outcome, thread_id::text as thread_id from whatsapp_milestone_sends
       where milestone = 'visit_cancelled' and subject_id = ${project.projectId}`,
  );

describe('the event of a cancelled visit names its act', () => {
  it('by hand: the person and the one visit, also when its time has come', async () => {
    const project = await projectOf((await customer()).accountId);
    const visit = await visitOf(project, 3 * DAY_MS);
    const past = await visitOf(project, -DAY_MS);
    const proposed = await visitOf(project, 4 * DAY_MS, 'proposed');
    for (const v of [visit, past, proposed]) await run(manager, cancelSlot, byHand(v));
    expect(await payloadsOf([visit, past, proposed])).toEqual([
      { visit: visit.id, cancelledBy: manager.id, visits: listed([visit]) },
      // The customer may have been told a later time, which only the visit worker knows.
      { visit: past.id, cancelledBy: manager.id, visits: listed([past]) },
    ]);
  });

  it('a project ended by a person: every confirmed visit to come, on the last event alone', async () => {
    const project = await projectOf((await customer()).accountId);
    const later = await visitOf(project, 8 * DAY_MS);
    const first = await visitOf(project, 2 * DAY_MS);
    const others = [
      await visitOf(project, 9 * DAY_MS, 'proposed'),
      await visitOf(project, -DAY_MS),
    ];
    await run(manager, cancelProject, theEnd(project));
    expect(await payloadsOf([later, first, ...others])).toEqual([
      { visit: first.id, cancelledBy: manager.id, visits: [] },
      { visit: later.id, cancelledBy: manager.id, visits: listed([first, later]) },
    ]);
  });

  it('a project ended by the platform with its order: nobody', async () => {
    const project = await projectOf((await customer()).accountId);
    const visit = await visitOf(project, 2 * DAY_MS);
    await asMigrator(
      (m) => m`update sales_orders set state = 'cancelled', cancel_reason = 'cancelled visit suite'
                where id = ${project.orderId}`,
    );
    await run(workers(), cancelForOrder, { entityId: E, orderId: project.orderId });
    expect(await payloadsOf([visit])).toEqual([
      { visit: visit.id, cancelledBy: null, visits: listed([visit]) },
    ]);
  });
});

describe('the milestone visit_cancelled', () => {
  it('is due for a cancelled visit still to come alone, at the time the message says', async () => {
    const c = await customer();
    const project = await projectOf(c.accountId);
    const visit = await visitOf(project, 3 * DAY_MS);
    expect(await queue(project, visit)).toMatchObject({ outcome: 'not_due' });
    await run(manager, cancelSlot, byHand(visit));
    const at = new Date(visit.startsAt.getTime() + 3_600_000).toISOString();
    expect(await queue(project, visit, { visitTimes: [at] })).toMatchObject({ outcome: 'not_due' });
    const past = await visitOf(project, -DAY_MS);
    await run(manager, cancelSlot, byHand(past));
    expect(await queue(project, past)).toMatchObject({ outcome: 'not_due' });
    expect(await sendsOf(project)).toEqual([]);

    expect(await queue(project, visit)).toMatchObject({
      outcome: 'queued',
      threadId: c.threadId,
    });
    expect(await queue(project, visit)).toMatchObject({ outcome: 'already', messageId: null });
  });

  it('goes to the project’s own customer, on this company’s chat', async () => {
    const c = await customer();
    // The customer has a later chat with another company, and another customer one with this one.
    const elsewhere = await whatsappChannel(OTHER);
    await run(workers([OTHER]), recordInboundWhatsApp, {
      phoneNumberId: elsewhere.phoneNumberId,
      waId: c.waId,
      providerMessageId: `wamid.${newId()}`,
      kind: 'text',
      body: 'Hello',
      buttonPayload: null,
      sentAt: new Date().toISOString(),
      handledBy: 'people',
    });
    const stranger = await customer();
    const project = await projectOf(c.accountId);
    const visit = await visitOf(project, 3 * DAY_MS);
    await run(manager, cancelSlot, byHand(visit));
    expect(await queue(project, visit, { threadId: stranger.threadId })).toMatchObject({
      outcome: 'queued',
      threadId: c.threadId,
    });
    // A visit of another project is no subject of this one.
    const other = await projectOf(stranger.accountId);
    await expect(queue(other, visit)).rejects.toThrow();
  });

  it('is not due while another visit of the project is confirmed for the same start', async () => {
    const project = await projectOf((await customer()).accountId);
    const visit = await visitOf(project, 3 * DAY_MS);
    await run(manager, cancelSlot, byHand(visit));
    // A visit only proposed for that time, or another project's, says nothing of this one.
    await visitOf(project, visit.startsAt, 'proposed');
    await visitOf(await projectOf((await customer()).accountId), visit.startsAt);
    const again = await visitOf(project, visit.startsAt);
    expect(await queue(project, visit)).toMatchObject({ outcome: 'not_due' });
    await run(manager, cancelSlot, byHand(again));
    expect(await queue(project, visit)).toMatchObject({ outcome: 'queued' });
  });

  it('names only visits of the act that are cancelled, each at the time that is so', async () => {
    const project = await projectOf((await customer()).accountId);
    const visit = await visitOf(project, 3 * DAY_MS);
    const other = await visitOf(project, 5 * DAY_MS);
    await run(manager, cancelSlot, byHand(visit));
    const both = {
      visitIds: [visit.id, other.id],
      visitTimes: [visit.startsAt.toISOString(), other.startsAt.toISOString()],
    };
    expect(await queue(project, visit, both)).toMatchObject({ outcome: 'not_due' });
    await run(manager, cancelSlot, byHand(other));
    expect(
      await queue(project, visit, { ...both, visitTimes: [visit.startsAt.toISOString()] }),
    ).toMatchObject({ outcome: 'not_due' });
    const elsewhere = await visitOf(await projectOf((await customer()).accountId), 6 * DAY_MS);
    await run(manager, cancelSlot, byHand(elsewhere));
    expect(await queue(project, visit, { visitIds: [visit.id, elsewhere.id] })).toMatchObject({
      outcome: 'not_due',
    });
    expect(await queue(project, visit, both)).toMatchObject({ outcome: 'queued' });
  });

  it('for one person alone, never goes to another in their place', async () => {
    const c = await customer();
    const stranger = await customer();
    const project = await projectOf(c.accountId);
    const visit = await visitOf(project, 3 * DAY_MS);
    await run(manager, cancelSlot, byHand(visit));
    const theirs = { threadId: stranger.threadId, thisPersonOnly: true };
    expect(await queue(project, visit, theirs)).toEqual({
      outcome: 'no_chat',
      messageId: null,
      threadId: null,
    });
    expect(await sendsOf(project)).toEqual([]);
    // Such an ask names the person, and only a cancellation takes one.
    await expect(queue(project, visit, { thisPersonOnly: true })).rejects.toMatchObject({
      code: 'validation_failed',
    });
  });

  it('held answers held each time, and stays held', async () => {
    await mapTo(await template('fvcd_waiting', false));
    const project = await projectOf((await customer()).accountId);
    const visit = await visitOf(project, 3 * DAY_MS);
    await run(manager, cancelSlot, byHand(visit));
    expect(await queue(project, visit)).toMatchObject({ outcome: 'held' });
    expect(await queue(project, visit)).toMatchObject({ outcome: 'held' });
    await mapTo(approved);
    expect(await queue(project, visit)).toMatchObject({ outcome: 'held', messageId: null });
    expect((await sendsOf(project)).map((s) => s.outcome)).toEqual(['held']);
  });
});

describe('the check before a visit is cancelled', () => {
  const CASES: readonly { answer: string; make: () => Promise<Customer> }[] = [
    { answer: 'queued', make: () => customer() },
    {
      answer: 'not_mapped',
      make: async () => {
        await mapTo(approved, false);
        return customer();
      },
    },
    {
      answer: 'held',
      make: async () => {
        await mapTo(await template('fvcd_check', false));
        return customer();
      },
    },
    { answer: 'no_chat', make: () => customer({ chat: false }) },
    { answer: 'no_consent', make: () => customer({ consent: false }) },
    {
      answer: 'opted_out',
      make: async () => {
        const c = await customer();
        await run(workers(), recordWhatsAppOptOut, {
          entityId: E,
          threadId: c.threadId,
          at: new Date().toISOString(),
        });
        return c;
      },
    },
  ];

  it.each(CASES)('answers what the queue then does: $answer', async ({ answer, make }) => {
    const project = await projectOf((await make()).accountId);
    const visit = await visitOf(project, 3 * DAY_MS);
    expect(await check(manager, project.projectId)).toBe(answer);
    await run(manager, cancelSlot, byHand(visit));
    expect(await queue(project, visit)).toMatchObject({ outcome: answer });
  });

  it('is for a person who runs the company’s projects or its schedule, never an agent', async () => {
    const project = await projectOf((await customer()).accountId);
    expect(await check(exec, project.projectId)).toBe('queued');
    const agent = principalFor('agent:orchestrator', [E], {
      id: AGENT_PRINCIPAL_IDS['agent:orchestrator'],
      kind: 'agent',
    });
    for (const refused of [engineer, caller, agent, workers()]) {
      await expect(check(refused, project.projectId)).rejects.toMatchObject({
        cause: { code: '42501' },
      });
    }
  });

  it('says so in the question, on both pools, to one who only books visits too', async () => {
    const said = (who: Principal, projectId: string, entityId = E) =>
      Promise.all(
        (['reader', 'app_user'] as const).map((pool) =>
          executeQuery(who, {}, (ctx) => visitCancelCheck(ctx, { entityId, projectId }), {
            name: 'visitCancelCheck',
            pool,
          }),
        ),
      );
    const told = await projectOf((await customer()).accountId);
    const noChat = await projectOf((await customer({ chat: false })).accountId);
    // Neither the project's own right nor the customer's: the answer names nobody.
    const booker: Principal = {
      ...manager,
      permissions: [{ key: 'projects.schedule.write', scope: 'entity' }],
    };
    for (const who of [manager, booker]) {
      expect(await said(who, told.projectId)).toEqual([{ answer: 'queued' }, { answer: 'queued' }]);
      expect(await said(who, noChat.projectId)).toEqual([
        { answer: 'no_chat' },
        { answer: 'no_chat' },
      ]);
    }
    for (const refused of [engineer, caller, workers()]) {
      await expect(said(refused, told.projectId)).rejects.toMatchObject({ code: 'forbidden' });
    }
    await expect(said(otherManager, told.projectId, OTHER)).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(said(manager, told.projectId, OTHER)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('answers nothing for another company’s project, or one there is not', async () => {
    const project = await projectOf((await customer()).accountId);
    expect(await check(otherManager, project.projectId)).toBeNull();
    expect(await check(otherManager, project.projectId, OTHER)).toBeNull();
    expect(await check(manager, project.projectId, OTHER)).toBeNull();
    expect(await check(manager, newId())).toBeNull();
  });
});

describe('the messages that wait on a number out of use', () => {
  it('are read by the platform alone, for a company of its request', async () => {
    const c = await customer();
    const project = await projectOf(c.accountId);
    const visit = await visitOf(project, 3 * DAY_MS);
    await run(manager, cancelSlot, byHand(visit));
    const { messageId } = await queue(project, visit);
    const read = (who: Principal, entityId = E) =>
      asPrincipal(who, (ctx) => waitingOutOfUse(ctx, { entityId, afterId: null, limit: 500 }));
    expect(await read(workers())).not.toContain(messageId);
    await onFormerNumber(c.threadId ?? '');
    expect(await read(workers())).toContain(messageId);
    expect(await read(workers([OTHER]), OTHER)).not.toContain(messageId);
    const agent = principalFor('agent:concierge', [E], {
      id: AGENT_PRINCIPAL_IDS['agent:concierge'],
      kind: 'agent',
    });
    for (const refused of [exec, manager, agent]) {
      await expect(read(refused)).rejects.toMatchObject({ cause: { code: '42501' } });
    }
    await expect(read(workers([OTHER]), E)).rejects.toMatchObject({ cause: { code: '42501' } });
  });
});

describe('what the visit worker and the sweep read', () => {
  it('is read by the platform alone, for a company of its request', async () => {
    const c = await customer();
    const project = await projectOf(c.accountId);
    const visit = await visitOf(project, 3 * DAY_MS);
    const at = { projectId: project.projectId, slotId: visit.id, since: new Date() };
    const agent = principalFor('agent:concierge', [E], {
      id: AGENT_PRINCIPAL_IDS['agent:concierge'],
      kind: 'agent',
    });
    const refused = { cause: { code: '42501' } };
    // Nobody waits for it, and nobody was told of it.
    const answers = [
      { read: readActsWaiting, answer: [] },
      { read: readVisitUntold, answer: { startsAt: visit.startsAt } },
    ];
    for (const { read, answer } of answers) {
      const ask = (who: Principal, entityId = E) =>
        asPrincipal(who, (ctx): Promise<unknown> => read(ctx, { entityId, ...at }));
      expect(await ask(workers())).toMatchObject(answer);
      for (const who of [exec, manager, agent])
        await expect(ask(who)).rejects.toMatchObject(refused);
      await expect(ask(workers([OTHER]))).rejects.toMatchObject(refused);
    }
    await run(manager, cancelSlot, byHand(visit));
    const { messageId } = await queue(project, visit);
    await asMigrator(
      (m) => m`update whatsapp_messages set send_attempted_at = now() - interval '61 minutes'
                where id = ${messageId}`,
    );
    const list = (who: Principal, entityId = E) =>
      asPrincipal(who, (ctx) => waitingUnanswered(ctx, { entityId, afterId: null, limit: 500 }));
    expect(await list(workers())).toContain(messageId);
    expect(await list(workers([OTHER]), OTHER)).not.toContain(messageId);
    const projects = (who: Principal, entityId = E) =>
      asPrincipal(who, (ctx) => visitProjectsWaiting(ctx, { entityId, afterId: null, limit: 500 }));
    // The visit's cancellation waits, so nobody is left without a word of it.
    expect(await projects(workers())).not.toContain(project.projectId);
    for (const read of [list, projects]) {
      for (const who of [exec, manager, agent])
        await expect(read(who)).rejects.toMatchObject(refused);
      await expect(read(workers([OTHER]))).rejects.toMatchObject(refused);
    }
  });
});

describe('the notice that a customer was not told', () => {
  const input = (project: Project, visit: Visit, cancelledBy: string | null) => ({
    event: 'projects.visit.cancel_not_told',
    entityId: E,
    eventId: newId(),
    projectId: project.projectId,
    visitIds: [visit.id],
    cancelledBy,
  });

  it('is written by the platform alone, once, for whoever cancelled or the project’s people', async () => {
    const project = await projectOf((await customer()).accountId);
    const [mine, platforms] = [await visitOf(project, DAY_MS), await visitOf(project, 2 * DAY_MS)];
    await expect(run(manager, notifyEvent, input(project, mine, manager.id))).rejects.toMatchObject(
      { code: 'forbidden' },
    );
    await expect(
      run(workers([OTHER]), notifyEvent, input(project, mine, manager.id)),
    ).rejects.toThrow();
    const user = await createTestUser([{ entityId: E, roleKey: 'general_manager' }]);
    // Of a visit that still stands there is nothing to call about.
    await run(workers(), notifyEvent, input(project, mine, user.id));
    for (const visit of [mine, platforms]) await run(manager, cancelSlot, byHand(visit));
    // Another person named the second time is asked for nothing: once for the visit, whoever.
    for (const [visit, by] of [
      [mine, user.id],
      [mine, manager.id],
      [platforms, null],
      [platforms, null],
    ] as const) {
      await run(workers(), notifyEvent, input(project, visit, by));
    }
    const rows = await asMigrator(
      (m) => m<{ user_id: string; dedupe_key: string }[]>`
        select user_id::text as user_id, dedupe_key from notifications
         where type = 'visit_cancel_not_told' and subject_id = ${project.projectId}`,
    );
    expect(
      rows.map((r) => ({ ...r })).sort((a, b) => a.dedupe_key.localeCompare(b.dedupe_key)),
    ).toEqual(
      [
        { user_id: user.id, dedupe_key: `visit_cancel_not_told:${mine.id}` },
        { user_id: manager.id, dedupe_key: `visit_cancel_not_told:${platforms.id}` },
      ].sort((a, b) => a.dedupe_key.localeCompare(b.dedupe_key)),
    );
  });
});

describe('two things at the same moment', () => {
  const claim = (messageId: string | null) => ({ entityId: E, messageId });
  const refusal = (messageId: string | null) => ({
    ...claim(messageId),
    status: 'refused',
    refusal: 'visit_changed',
  });

  /** A visit's booking message as the queue writes it: this suite has no template of one. */
  async function booking(
    project: Project,
    visit: Visit,
    c: Customer,
    status: 'queued' | 'sent',
  ): Promise<string> {
    const messageId = newId();
    const sent = status === 'sent';
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind,
                   template_name, template_params, status, provider_message_id, send_attempted_at,
                   sent_by, created_at)
          values (${messageId}, ${E}, ${c.threadId}, 'outbound', 'template', ${approved.name},
                  '["The day"]'::jsonb, ${status}, ${sent ? `wamid.${messageId}` : null},
                  ${sent ? new Date() : null}, ${manager.id}, now())`;
        await tx`insert into whatsapp_milestone_sends (id, entity_id, milestone, subject_kind,
                   subject_id, occasion, visit_times, thread_id, message_id, outcome, created_by)
          values (${newId()}, ${E}, 'visit_booked', 'project', ${project.projectId},
                  ${`${visit.id}@booked#1`}, array[${visit.startsAt}::timestamptz], ${c.threadId},
                  ${messageId}, 'queued', ${manager.id})`;
      }),
    );
    return messageId;
  }

  /** The acts whose visits somebody of the project's customer may still wait for. */
  const waiting = async (project: Project) =>
    (
      await asPrincipal(workers(), (ctx) =>
        readActsWaiting(ctx, { entityId: E, projectId: project.projectId, since: new Date() }),
      )
    ).map((act) => act.visits.map((v) => v.slotId));

  /** Told of one visit, whose cancellation waits as another is confirmed for its time. */
  async function silenced() {
    const c = await customer();
    const project = await projectOf(c.accountId);
    const first = await visitOf(project, 3 * DAY_MS);
    await booking(project, first, c, 'sent');
    await run(manager, cancelSlot, byHand(first));
    const { messageId } = await queue(project, first, { threadId: c.threadId });
    const other = await visitOf(project, first.startsAt);
    return { project, first, other, messageId };
  }

  it('a silence kept for a visit as that visit goes: the visit waits, and then finds who waits', async () => {
    const { project, first, other, messageId } = await silenced();
    const met = await meets(
      await heldCommand<{ changed: boolean }>(workers(), recordWhatsAppSend, refusal(messageId)),
      () => run(manager, cancelSlot, byHand(other)),
    );
    expect(met).toMatchObject({ waited: true, held: { changed: true, status: 'refused' } });
    // The visit's own event comes after both, so it sees the refusal and the time free.
    expect(await waiting(project)).toEqual([[first.id]]);
  });

  it('that visit going first: the silence waits, and is not kept', async () => {
    const { project, other, messageId } = await silenced();
    const met = await meets(await heldCommand(manager, cancelSlot, byHand(other)), () =>
      run<{ changed: boolean }>(workers(), recordWhatsAppSend, refusal(messageId)),
    );
    expect(met).toMatchObject({ waited: true, other: { changed: false, status: 'queued' } });
    expect(await run(workers(), claimWhatsAppMessage, claim(messageId))).toMatchObject({
      claimed: true,
    });
    expect(await waiting(project)).toEqual([]);
  });

  it('one message taken twice goes once', async () => {
    const project = await projectOf((await customer()).accountId);
    const visit = await visitOf(project, 3 * DAY_MS);
    await run(manager, cancelSlot, byHand(visit));
    const { messageId } = await queue(project, visit);
    const met = await meets(
      await heldCommand(workers(), claimWhatsAppMessage, claim(messageId)),
      () => run<{ claimed: boolean }>(workers(), claimWhatsAppMessage, claim(messageId)),
    );
    expect(met).toMatchObject({ waited: true, held: { claimed: true }, other: { claimed: false } });
  });

  it('a chat given to another customer as its message is taken: the message waits, and is not', async () => {
    const [c, stranger] = [await customer(), await customer({ chat: false })];
    const project = await projectOf(c.accountId);
    const visit = await visitOf(project, 3 * DAY_MS);
    await run(manager, cancelSlot, byHand(visit));
    const { messageId } = await queue(project, visit);
    let taken: Promise<{ claimed: boolean }> | undefined;
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update whatsapp_threads set account_id = ${stranger.accountId},
                        contact_phone_id = null, opportunity_id = null where id = ${c.threadId}`;
        const [me] = await tx<{ pid: number }[]>`select pg_backend_pid() as pid`;
        taken = run<{ claimed: boolean }>(workers(), claimWhatsAppMessage, claim(messageId));
        await waitUntilOneWaitsOn(me?.pid ?? 0);
      }),
    );
    expect(await taken).toMatchObject({ claimed: false });
  });

  it('a message about to be taken waits for the number being put out of use, and is not', async () => {
    const project = await projectOf((await customer()).accountId);
    const visit = await visitOf(project, 3 * DAY_MS);
    await run(manager, cancelSlot, byHand(visit));
    const { messageId } = await queue(project, visit);
    const number = { entityId: E, channelId: channel.channelId };
    const met = await meets(await heldCommand(exec, archiveEntityChannel, number), () =>
      run<{ claimed: boolean }>(workers(), claimWhatsAppMessage, claim(messageId)),
    );
    expect(met).toMatchObject({ waited: true, other: { claimed: false } });
    // The refusal meets the number coming back, and is not recorded.
    const back = await meets(await heldCommand(exec, restoreEntityChannel, number), () =>
      run<{ changed: boolean }>(workers(), recordWhatsAppSend, {
        ...claim(messageId),
        status: 'refused',
        refusal: 'number_out_of_use',
      }),
    );
    expect(back).toMatchObject({ waited: true, other: { changed: false, status: 'queued' } });
    expect(await run(workers(), claimWhatsAppMessage, claim(messageId))).toMatchObject({
      claimed: true,
    });
  });

  it('a booking’s message about to be taken waits for its visit being cancelled, and is not', async () => {
    const c = await customer();
    const project = await projectOf(c.accountId);
    const visit = await visitOf(project, 3 * DAY_MS);
    const messageId = await booking(project, visit, c, 'queued');
    const met = await meets(await heldCommand(manager, cancelSlot, byHand(visit)), () =>
      run<{ claimed: boolean }>(workers(), claimWhatsAppMessage, claim(messageId)),
    );
    expect(met).toMatchObject({ waited: true, other: { claimed: false } });
  });

  it('a waiting message is not refused once a second cancellation relies on it', async () => {
    const project = await projectOf((await customer()).accountId);
    const first = await visitOf(project, 3 * DAY_MS);
    await run(manager, cancelSlot, byHand(first));
    const { messageId } = await queue(project, first);
    const second = await visitOf(project, first.startsAt);
    const refuse = () =>
      run<{ changed: boolean }>(workers(), recordWhatsAppSend, {
        ...claim(messageId),
        status: 'refused',
        refusal: 'visit_changed',
      });
    expect(await run(workers(), claimWhatsAppMessage, claim(messageId))).toMatchObject({
      claimed: false,
    });
    await run(manager, cancelSlot, byHand(second));
    const met = await meets(
      await heldCommand<WhatsAppMilestoneSent>(
        workers(),
        sendWhatsAppMilestone,
        ask(project, second),
      ),
      refuse,
    );
    expect(met).toMatchObject({
      waited: true,
      held: { outcome: 'already' },
      other: { changed: false },
    });
    expect(await run(workers(), claimWhatsAppMessage, claim(messageId))).toMatchObject({
      claimed: true,
    });
  });

  it('a visit cancelled by hand as its project ends is in one act alone', async () => {
    // By hand first: the end waits, and names only the other visit.
    const one = await projectOf((await customer()).accountId);
    const [hand, rest] = [await visitOf(one, 3 * DAY_MS), await visitOf(one, 5 * DAY_MS)];
    const first = await meets(await heldCommand(manager, cancelSlot, byHand(hand)), () =>
      run(exec, cancelProject, theEnd(one)),
    );
    expect(first).toMatchObject({ waited: true, refused: undefined });
    expect(await payloadsOf([hand, rest])).toEqual([
      { visit: hand.id, cancelledBy: manager.id, visits: listed([hand]) },
      { visit: rest.id, cancelledBy: exec.id, visits: listed([rest]) },
    ]);
    // The end first: the person's cancel waits and is refused, and the end names both.
    const two = await projectOf((await customer()).accountId);
    const nearer = await visitOf(two, 3 * DAY_MS);
    const both = [nearer, await visitOf(two, 5 * DAY_MS)];
    const second = await meets(await heldCommand(exec, cancelProject, theEnd(two)), () =>
      run(manager, cancelSlot, byHand(nearer)),
    );
    expect(second.waited).toBe(true);
    expect(second.refused).toBeDefined();
    expect(await payloadsOf(both)).toEqual([
      { visit: both[0]?.id, cancelledBy: exec.id, visits: [] },
      { visit: both[1]?.id, cancelledBy: exec.id, visits: listed(both) },
    ]);
  });

  it('two workers with the event queue one message', async () => {
    const project = await projectOf((await customer()).accountId);
    const visit = await visitOf(project, 3 * DAY_MS);
    await run(manager, cancelSlot, byHand(visit));
    const met = await meets(
      await heldCommand<WhatsAppMilestoneSent>(
        workers(),
        sendWhatsAppMilestone,
        ask(project, visit),
      ),
      () => queue(project, visit),
    );
    expect(met).toMatchObject({
      waited: true,
      held: { outcome: 'queued' },
      other: { outcome: 'already', messageId: null },
    });
    expect(await sendsOf(project)).toHaveLength(1);
  });

  it('two workers with a template not approved both hear that it is held', async () => {
    await mapTo(await template('fvcd_race', false));
    const project = await projectOf((await customer()).accountId);
    const visit = await visitOf(project, 3 * DAY_MS);
    await run(manager, cancelSlot, byHand(visit));
    const met = await meets(
      await heldCommand<WhatsAppMilestoneSent>(
        workers(),
        sendWhatsAppMilestone,
        ask(project, visit),
      ),
      () => queue(project, visit),
    );
    expect(met).toMatchObject({
      waited: true,
      held: { outcome: 'held' },
      other: { outcome: 'held' },
    });
    expect(await sendsOf(project)).toHaveLength(1);
  });
});
