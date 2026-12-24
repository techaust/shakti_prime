import {
  newId,
  type DeliveredEvent,
  type Principal,
  type WhatsAppTemplateDto,
} from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  closeDb,
  createTestPrincipal,
  createTestUser,
  principalFor,
  testTag,
  tierId,
  whatsappChannel,
  whatsappCustomer,
  type WhatsAppChannelFixture,
  type WhatsAppCustomerFixture,
} from '@shakti/db/testing';
import {
  cancelForOrder,
  cancelProject,
  cancelSlot,
  confirmSlot,
  executeCommand,
  executeQuery,
  holdProject,
  memoryFileStore,
  memoryKeyValue,
  moveSlot,
  readMilestoneSubject,
  recordInboundWhatsApp,
  recordQuality,
  recordWhatsAppOptOut,
  registerWhatsAppTemplate,
  sendWhatsAppMilestone,
  setWhatsAppMilestone,
  visitTimeWords,
  type KeyValue,
} from '@shakti/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { TemplateMessage, WhatsAppClient } from '../src/integrations/whatsapp/client';
import { EVENT_WORKERS, type EventHandlerContext } from '../src/workers/events/registry';
import { systemWorkersPrincipal } from '../src/workers/events/system-principal';
import { sendQueuedMessage } from '../src/workers/messaging/send';

// A customer hears that their visit is cancelled (docs/runs/phase7/fu-visit-cancelled.md), on real
// Postgres: each event of a cancelled visit as the outbox wrote it, through the worker the registry
// names for it, then the messaging worker with a fake client; nothing reaches WhatsApp. Company 4
// is the suite's. Every name and number here is made up.
const E = 4;
const DAY_MS = 86_400_000;
const RUN = testTag(8);

let exec: Principal;
let manager: Principal;
let owner: Principal;
let channel: WhatsAppChannelFixture;
let approved: { cancelled: WhatsAppTemplateDto; booked: WhatsAppTemplateDto };

const workers = (): Principal => systemWorkersPrincipal(E);
const run = <T>(
  principal: Principal,
  command: Parameters<typeof executeCommand>[2],
  input: unknown,
) =>
  executeCommand(principal, { entityIds: [E], requestId: newId() }, command, input) as Promise<T>;

async function template(name: string, params: string[], ok = true, category = 'utility') {
  const made = await run<WhatsAppTemplateDto>(exec, registerWhatsAppTemplate, {
    entityId: E,
    name: `${name}_${RUN}`,
    label: 'Cancelled visit test template',
    category,
    params,
  });
  // Approved as Meta's template event would, written directly: the event is W1's to test.
  if (ok) {
    await asMigrator(
      (m) => m`update whatsapp_templates set status = 'approved' where id = ${made.id}`,
    );
  }
  return made;
}

type Milestone = 'visit_cancelled' | 'visit_booked';

async function mapTo(milestone: Milestone, made: WhatsAppTemplateDto, isActive = true) {
  await run(exec, setWhatsAppMilestone, { entityId: E, milestone, templateId: made.id, isActive });
}

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  const pm = await createTestUser([{ entityId: E, roleKey: 'project_manager' }]);
  manager = principalFor('project_manager', [E], { id: pm.id });
  const other = await createTestUser([{ entityId: E, roleKey: 'project_manager' }]);
  owner = principalFor('project_manager', [E], { id: other.id });
  channel = await whatsappChannel(E);
  approved = {
    cancelled: await template('fvc_cancelled', ['Days']),
    booked: await template('fvc_booked', ['Engineer', 'Date and time']),
  };
});

beforeEach(async () => {
  await mapTo('visit_booked', approved.booked);
  await mapTo('visit_cancelled', approved.cancelled);
});

afterAll(async () => {
  await asMigrator(
    (m) => m`delete from whatsapp_milestones where template_id in
      (select id from whatsapp_templates where name like ${`fvc\\_%\\_${RUN}`})`,
  );
  await closeDb();
});

interface Customer extends WhatsAppCustomerFixture {
  /** The chat with their number; null for a customer who never wrote. */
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
  const inbound = await run<{ threadId: string }>(workers(), recordInboundWhatsApp, {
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

/** A project in progress of the customer, no step done, looked after by `owner`. */
async function projectOf(c: Customer): Promise<Project> {
  const p = { projectId: newId(), orderId: newId(), stepId: newId() };
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                 round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${p.orderId}, ${E}, ${`VC/SO/2098-99/${p.orderId.slice(-8)}`}, '2098-99', ${c.accountId},
                'farm', ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(),
                ${owner.id}, ${owner.id})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                 scheme, flow, state, owner_id, created_at, state_changed_at, created_by)
        values (${p.projectId}, ${E}, ${`VC/PRJ/2098-99/${p.projectId.slice(-8)}`}, '2098-99', ${p.orderId},
                ${c.accountId}, 'farmer_pumps', 'none', 'standard', 'active', ${owner.id},
                now() - interval '20 days', now() - interval '20 days', ${owner.id})`;
      await tx`insert into project_milestones (id, entity_id, project_id, position, key, state)
        values (${p.stepId}, ${E}, ${p.projectId}, 1, 'survey', 'open')`;
    }),
  );
  return p;
}

interface Visit {
  id: string;
  startsAt: Date;
  engineerId: string;
}

/** A visit of the project with an engineer of its own, starting `inMs` from now, an hour long. */
async function visitOf(
  project: Project,
  inMs: number | Date,
  state: 'confirmed' | 'proposed' = 'confirmed',
): Promise<Visit> {
  const engineer = await createTestUser([{ entityId: E, roleKey: 'field_engineer' }], {
    name: 'Cancelled Visit Engineer',
  });
  const id = newId();
  const startsAt = inMs instanceof Date ? inMs : new Date(Date.now() + inMs);
  startsAt.setUTCSeconds(0, 0);
  const at = state === 'confirmed' ? new Date() : null;
  await asMigrator(
    (
      m,
    ) => m`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at,
             ends_at, state, proposed_by, confirmed_at, confirmed_by, created_by)
      values (${id}, ${E}, ${project.projectId}, ${project.stepId}, ${engineer.id}, ${startsAt},
              ${new Date(startsAt.getTime() + 3_600_000)}, ${state}, ${owner.id}, ${at},
              ${at === null ? null : owner.id}, ${owner.id})`,
  );
  return { id, startsAt, engineerId: engineer.id };
}

const cancelByHand = (visit: Visit) =>
  run(manager, cancelSlot, { entityId: E, slotId: visit.id, reason: 'The engineer is unwell' });

const confirmVisit = (visit: Visit) =>
  run(manager, confirmSlot, {
    entityId: E,
    slotId: visit.id,
    overrideReason: 'The customer asked for it',
  });

const endProject = (project: Project) =>
  run(manager, cancelProject, {
    entityId: E,
    projectId: project.projectId,
    reason: 'The customer left',
  });

/** The order cancelled, and the platform's answer to it. */
async function cancelOrder(project: Project): Promise<void> {
  await asMigrator(
    (m) => m`update sales_orders set state = 'cancelled', cancel_reason = 'cancelled visit suite'
              where id = ${project.orderId}`,
  );
  await run(workers(), cancelForOrder, { entityId: E, orderId: project.orderId });
}

const eventContext = (): EventHandlerContext => ({
  principal: workers(),
  keyValue: memoryKeyValue(),
  requestId: newId(),
  now: new Date(),
  startedAt: 0,
});

/** The outbox's events of these visits, as they are delivered. */
async function eventsOf(
  visits: readonly Visit[],
  type: 'projects.visit.cancelled' | 'projects.visit.booked' = 'projects.visit.cancelled',
): Promise<DeliveredEvent[]> {
  const rows = await asOutboxPublisher(
    (p) => p<{ id: string; aggregate_id: string; payload: Record<string, unknown> }[]>`
      select id::text as id, aggregate_id::text as aggregate_id, payload_json as payload
        from outbox_events
       where type = ${type} and aggregate_id = any(${visits.map((v) => v.id)}::text[])
       order by sequence`,
  );
  return rows.map((r) => ({
    id: r.id,
    sequence: '1',
    type,
    entityId: E,
    aggregateType: 'schedule_slot',
    aggregateId: r.aggregate_id,
    payload: r.payload as DeliveredEvent['payload'],
  }));
}

async function deliver(events: readonly DeliveredEvent[], times = 1): Promise<void> {
  for (let i = 0; i < times; i += 1) {
    for (const event of events) {
      const worker = EVENT_WORKERS[event.type];
      if (worker === undefined) throw new Error(`nothing handles ${event.type}`);
      await worker.handle(event, eventContext());
    }
  }
}

interface Message {
  id: string;
  thread_id: string;
  milestone: string;
  template_params: string[];
  status: string;
  refusal: string | null;
}

async function messagesOf(project: Project): Promise<Message[]> {
  const rows = await asMigrator(
    (m) => m<Message[]>`
      select m.id::text as id, m.thread_id::text as thread_id, s.milestone, m.template_params,
             m.status, m.refusal
        from whatsapp_milestone_sends s
        join whatsapp_messages m on m.id = s.message_id
       where s.subject_kind = 'project' and s.subject_id = ${project.projectId}
       order by s.created_at, s.id`,
  );
  return rows.map((r) => ({ ...r }));
}

const cancellations = async (project: Project) =>
  (await messagesOf(project)).filter((m) => m.milestone === 'visit_cancelled');

/** Who was told what of the project, sorted: the crews, and whoever is to call the customer. */
async function noticesOf(project: Project, type: string): Promise<string[]> {
  const rows = await asMigrator(
    (m) => m<{ user_id: string }[]>`select user_id::text as user_id from notifications
      where type = ${type} and subject_type = 'project' and subject_id = ${project.projectId}`,
  );
  return rows.map((r) => r.user_id).sort();
}
const notTold = (project: Project) => noticesOf(project, 'visit_cancel_not_told');
const crewsTold = (project: Project) => noticesOf(project, 'visit_cancelled');

/** The messaging worker with a fake client that keeps what it was asked to send. */
function sender(keyValue: KeyValue = memoryKeyValue()) {
  const sent: TemplateMessage[] = [];
  const client: WhatsAppClient = {
    sendTemplate: (message) => {
      sent.push(message);
      return Promise.resolve({ messageId: `wamid.${newId()}`, waId: undefined });
    },
    sendText: () => Promise.reject(new Error('no text is sent here')),
  };
  const send = (messageId: string | undefined) =>
    sendQueuedMessage(
      { eventId: newId(), entityId: E, messageId: messageId ?? '' },
      {
        principal: workers(),
        keyValue,
        requestId: newId(),
        now: () => new Date(),
        client: () => client,
        hosted: false,
        buttonSecret: 'cancelled-visit-web-test-phrase',
        store: memoryFileStore('memory'),
        siteUrl: undefined,
      },
    );
  return { sent, send };
}

describe('the customer hears of a cancelled visit once', () => {
  it('of one cancelled by hand, with its day, however often the event comes', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await visitOf(project, 3 * DAY_MS);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]), 3);

    const [message, ...more] = await cancellations(project);
    expect(more).toEqual([]);
    expect(message).toMatchObject({
      thread_id: c.threadId,
      template_params: [visitTimeWords(visit.startsAt)],
      status: 'queued',
    });
    expect(await crewsTold(project)).toEqual([visit.engineerId]);
    expect(await notTold(project)).toEqual([]);

    const worker = sender();
    expect(await worker.send(message?.id)).toMatchObject({ status: 'sent' });
    expect(worker.sent).toHaveLength(1);
    expect(worker.sent[0]).toMatchObject({
      to: c.waId,
      bodyParameters: [visitTimeWords(visit.startsAt)],
    });
  });

  it('of every confirmed visit still to come of a project that ended, in one message', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const second = await visitOf(project, 5 * DAY_MS);
    const first = await visitOf(project, 2 * DAY_MS);
    const third = await visitOf(project, 9 * DAY_MS);
    const visits = [second, first, third];
    const proposed = await visitOf(project, 12 * DAY_MS, 'proposed');
    const past = await visitOf(project, -DAY_MS);
    await endProject(project);
    await deliver(await eventsOf([...visits, proposed, past]), 2);

    const days = [first, second, third].map((v) => visitTimeWords(v.startsAt));
    const told = await cancellations(project);
    expect(told.map((m) => m.template_params)).toEqual([
      [`${days[0] ?? ''}, ${days[1] ?? ''} and ${days[2] ?? ''}`],
    ]);
    expect(await crewsTold(project)).toEqual(visits.map((v) => v.engineerId).sort());
    expect(await notTold(project)).toEqual([]);
  });

  it('of a visit that went with its order, which the platform cancelled', async () => {
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 4 * DAY_MS);
    await cancelOrder(project);
    await deliver(await eventsOf([visit]), 2);
    expect((await cancellations(project)).map((m) => m.template_params)).toEqual([
      [visitTimeWords(visit.startsAt)],
    ]);
  });

  it('also when the project was on hold as the visit was cancelled', async () => {
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 4 * DAY_MS);
    await run(manager, holdProject, {
      entityId: E,
      projectId: project.projectId,
      reason: 'Waiting for the roof',
    });
    // The hold itself cancels nothing and tells nobody.
    expect(await eventsOf([visit])).toEqual([]);
    expect(await messagesOf(project)).toEqual([]);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    expect(await cancellations(project)).toHaveLength(1);
  });

  it('also when it was confirmed and cancelled before the booking message was made', async () => {
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 4 * DAY_MS, 'proposed');
    await confirmVisit(visit);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit], 'projects.visit.booked'));
    await deliver(await eventsOf([visit]));
    expect((await messagesOf(project)).map((m) => m.milestone)).toEqual(['visit_cancelled']);
  });

  it('but not of a visit whose time had come: its crew alone is told', async () => {
    const project = await projectOf(await customer());
    const visit = await visitOf(project, -2 * 3_600_000);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    expect(await crewsTold(project)).toEqual([visit.engineerId]);
    expect(await messagesOf(project)).toEqual([]);
    expect(await notTold(project)).toEqual([]);
  });

  it('nor of one whose time came before the event was delivered', async () => {
    const project = await projectOf(await customer());
    const [soon, later] = [await visitOf(project, 2 * DAY_MS), await visitOf(project, 6 * DAY_MS)];
    await endProject(project);
    const events = await eventsOf([soon, later]);
    const late = { ...eventContext(), now: new Date(Date.now() + 3 * DAY_MS) };
    for (const event of events) await EVENT_WORKERS[event.type]?.handle(event, late);
    expect((await cancellations(project)).map((m) => m.template_params)).toEqual([
      [visitTimeWords(later.startsAt)],
    ]);
  });
});

describe('when the customer cannot be told, a person is', () => {
  /** Each reason, and what makes it so for the customer and their visit. */
  const REASONS: readonly { name: string; make: () => Promise<Customer> }[] = [
    {
      name: 'the company chose no template',
      make: async () => {
        await mapTo('visit_cancelled', approved.cancelled, false);
        return customer();
      },
    },
    {
      name: 'its template is not approved',
      make: async () => {
        await mapTo('visit_cancelled', await template('fvc_waiting', ['Days'], false));
        return customer();
      },
    },
    { name: 'the customer has no chat', make: () => customer({ chat: false }) },
    { name: 'the customer never agreed', make: () => customer({ consent: false }) },
    {
      name: 'the customer sent STOP',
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

  it.each(REASONS)(
    'once, whoever cancelled: $name',
    async ({ make }) => {
      const byHand = await projectOf(await make());
      const visit = await visitOf(byHand, 3 * DAY_MS);
      await cancelByHand(visit);
      await deliver(await eventsOf([visit]), 3);
      expect(await notTold(byHand)).toEqual([manager.id]);
      expect(await crewsTold(byHand)).toEqual([visit.engineerId]);
      expect(await messagesOf(byHand)).toEqual([]);

      // Two visits of one act are one notice; the platform's act goes to the project's people.
      const withOrder = await projectOf(await make());
      const visits = [await visitOf(withOrder, 3 * DAY_MS), await visitOf(withOrder, 5 * DAY_MS)];
      await cancelOrder(withOrder);
      await deliver(await eventsOf(visits), 2);
      expect(await notTold(withOrder)).toEqual([owner.id]);
      expect(await messagesOf(withOrder)).toEqual([]);
    },
    60_000,
  );

  it('and the notice holds nothing of the customer', async () => {
    const project = await projectOf(await customer({ chat: false }));
    const visit = await visitOf(project, 3 * DAY_MS);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    const rows = await asMigrator(
      (m) => m<{ payload: unknown }[]>`select payload_json as payload from notifications
        where type = 'visit_cancel_not_told' and subject_id = ${project.projectId}`,
    );
    expect(rows.map((r) => r.payload)).toEqual([{}]);
  });

  it('when a STOP comes between the queuing and the sending', async () => {
    const c = await customer();
    const project = await projectOf(c);
    const visit = await visitOf(project, 3 * DAY_MS);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    await run(workers(), recordWhatsAppOptOut, {
      entityId: E,
      threadId: c.threadId,
      at: new Date().toISOString(),
    });
    const [message] = await cancellations(project);
    const worker = sender();
    expect(await worker.send(message?.id)).toMatchObject({
      status: 'refused',
      refusal: 'opted_out',
    });
    expect(await worker.send(message?.id)).toMatchObject({ status: 'skipped' });
    expect(worker.sent).toEqual([]);
    expect(await notTold(project)).toEqual([manager.id]);
  });

  it('when the message is held by the number’s rating, as only an offer is', async () => {
    await mapTo('visit_cancelled', await template('fvc_offer', ['Days'], true, 'marketing'));
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 3 * DAY_MS);
    await cancelOrder(project);
    await deliver(await eventsOf([visit]));
    const keyValue = memoryKeyValue();
    const [row] = await asMigrator(
      (m) =>
        m<
          { value: string }[]
        >`select number_e164 as value from entity_channels where id = ${channel.channelId}`,
    );
    await recordQuality(keyValue, row?.value ?? '', 'FLAGGED', undefined, new Date());
    const [message] = await cancellations(project);
    expect(await sender(keyValue).send(message?.id)).toMatchObject({ status: 'held' });
    expect(await notTold(project)).toEqual([owner.id]);
  });

  it('also after a stop between the held record and the notice, but not after a queued one', async () => {
    /** The first half of a delivery that stopped: the milestone alone. */
    const firstHalf = async (project: Project, visit: Visit) => {
      const subject = await executeQuery(workers(), { entityIds: [E], requestId: newId() }, (ctx) =>
        readMilestoneSubject(ctx, {
          entityId: E,
          milestone: 'visit_cancelled',
          subjectKind: 'project',
          subjectId: project.projectId,
          threadId: null,
          slotId: visit.id,
        }),
      );
      return run<{ outcome: string }>(workers(), sendWhatsAppMilestone, {
        entityId: E,
        milestone: 'visit_cancelled',
        subjectKind: 'project',
        subjectId: project.projectId,
        values: [visitTimeWords(visit.startsAt)],
        requestedBy: manager.id,
        slotId: visit.id,
        visitAt: visit.startsAt.toISOString(),
        visitWho: subject?.visit?.who ?? null,
      });
    };
    const queued = await projectOf(await customer());
    const queuedVisit = await visitOf(queued, 3 * DAY_MS);
    await cancelByHand(queuedVisit);
    expect(await firstHalf(queued, queuedVisit)).toMatchObject({ outcome: 'queued' });
    await deliver(await eventsOf([queuedVisit]));
    expect(await cancellations(queued)).toHaveLength(1);
    expect(await notTold(queued)).toEqual([]);

    await mapTo('visit_cancelled', await template('fvc_waiting_again', ['Days'], false));
    const held = await projectOf(await customer());
    const heldVisit = await visitOf(held, 3 * DAY_MS);
    await cancelByHand(heldVisit);
    expect(await firstHalf(held, heldVisit)).toMatchObject({ outcome: 'held' });
    await deliver(await eventsOf([heldVisit]), 2);
    expect(await notTold(held)).toEqual([manager.id]);
  });

  it('and the crew is told whatever became of the customer’s message', async () => {
    const broken = await template('fvc_broken', ['Days']);
    await mapTo('visit_cancelled', broken);
    // A template that takes other values than the milestone gives, which Settings refuses to map.
    await asMigrator(
      (m) =>
        m`update whatsapp_templates set params = '["One", "Two"]'::jsonb where id = ${broken.id}`,
    );
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 3 * DAY_MS);
    await cancelByHand(visit);
    await expect(deliver(await eventsOf([visit]))).rejects.toThrow();
    expect(await crewsTold(project)).toEqual([visit.engineerId]);
  });
});

describe('a message that is no longer true is not sent', () => {
  it('a booking message still waiting when its visit is cancelled', async () => {
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 4 * DAY_MS, 'proposed');
    await confirmVisit(visit);
    await deliver(await eventsOf([visit], 'projects.visit.booked'));
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    const [booked, cancelled] = await messagesOf(project);
    const worker = sender();
    expect(await worker.send(booked?.id)).toMatchObject({
      status: 'refused',
      refusal: 'visit_changed',
    });
    expect(await worker.send(cancelled?.id)).toMatchObject({ status: 'sent' });
    expect(worker.sent.map((m) => m.bodyParameters)).toEqual([[visitTimeWords(visit.startsAt)]]);
    expect(await notTold(project)).toEqual([]);
  });

  it('a booking message for a time the visit has left: the new time alone goes', async () => {
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 4 * DAY_MS, 'proposed');
    await confirmVisit(visit);
    await deliver(await eventsOf([visit], 'projects.visit.booked'));
    const startsAt = new Date(visit.startsAt.getTime() + DAY_MS);
    await run(manager, moveSlot, {
      entityId: E,
      slotId: visit.id,
      engineerId: visit.engineerId,
      startsAt: startsAt.toISOString(),
      endsAt: new Date(startsAt.getTime() + 3_600_000).toISOString(),
      overrideReason: 'The customer asked for it',
    });
    await deliver(await eventsOf([visit], 'projects.visit.booked'));
    const [first, second, ...more] = await messagesOf(project);
    expect(more).toEqual([]);
    const worker = sender();
    expect(await worker.send(first?.id)).toMatchObject({ refusal: 'visit_changed' });
    expect(await worker.send(second?.id)).toMatchObject({ status: 'sent' });
    // A move is no cancellation.
    expect(await eventsOf([visit])).toEqual([]);
  });

  it('a cancellation still waiting when somebody comes at that time after all', async () => {
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 4 * DAY_MS);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    await visitOf(project, visit.startsAt);
    const [cancelled] = await cancellations(project);
    const worker = sender();
    expect(await worker.send(cancelled?.id)).toMatchObject({ refusal: 'visit_changed' });
    expect(worker.sent).toEqual([]);
    expect(await notTold(project)).toEqual([]);
  });

  it('but one booked again for another time leaves both messages true', async () => {
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 4 * DAY_MS);
    await cancelByHand(visit);
    await deliver(await eventsOf([visit]));
    await visitOf(project, 5 * DAY_MS);
    const [cancelled] = await cancellations(project);
    expect(await sender().send(cancelled?.id)).toMatchObject({ status: 'sent' });
  });

  it('and none is made when the visit was booked again for the same time first', async () => {
    const project = await projectOf(await customer());
    const visit = await visitOf(project, 4 * DAY_MS);
    await cancelByHand(visit);
    await visitOf(project, visit.startsAt);
    await deliver(await eventsOf([visit]));
    expect(await messagesOf(project)).toEqual([]);
    expect(await notTold(project)).toEqual([]);
  });
});
