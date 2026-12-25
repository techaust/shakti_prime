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
  testPhone,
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
  memoryFileStore,
  memoryKeyValue,
  moveSlot,
  recordInboundWhatsApp,
  recordWhatsAppOptOut,
  registerWhatsAppTemplate,
  setWhatsAppMilestone,
  visitCancelCheck,
  type KeyValue,
} from '@shakti/domain';
import { afterAll, beforeAll, beforeEach, expect } from 'vitest';
import { ProviderError } from '../../src/integrations/http';
import type { TemplateMessage, WhatsAppClient } from '../../src/integrations/whatsapp/client';
import { EVENT_WORKERS, type EventHandlerContext } from '../../src/workers/events/registry';
import { systemWorkersPrincipal } from '../../src/workers/events/system-principal';
import { sendQueuedMessage } from '../../src/workers/messaging/send';
import { whatsappHandler } from '../../src/workers/webhooks/whatsapp';
import { visitShown } from './visit-shown';

// What the suites of a visit's messages share (visit-cancelled.test.ts, visit-told-again.test.ts), on
// real Postgres: customers with a chat, their projects and visits, the events as the outbox wrote
// them through the worker the registry names, and the messaging worker with a fake client. Nothing
// reaches WhatsApp. Company 4 is the suites'. Every name and number here is made up.
export const E = 4;
export const DAY_MS = 86_400_000;
export const RUN = testTag(8);

export let exec: Principal;
export let manager: Principal;
export let owner: Principal;
export let channel: WhatsAppChannelFixture;
export let approved: { cancelled: WhatsAppTemplateDto; booked: WhatsAppTemplateDto };

export const workers = (): Principal => systemWorkersPrincipal(E);
export const run = <T>(
  principal: Principal,
  command: Parameters<typeof executeCommand>[2],
  input: unknown,
) =>
  executeCommand(principal, { entityIds: [E], requestId: newId() }, command, input) as Promise<T>;

export async function template(name: string, params: string[], ok = true, category = 'utility') {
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

export type Milestone = 'visit_cancelled' | 'visit_booked' | 'visit_reminder';

export async function mapTo(milestone: Milestone, made: WhatsAppTemplateDto, isActive = true) {
  await run(exec, setWhatsAppMilestone, { entityId: E, milestone, templateId: made.id, isActive });
}

/** The suite's people, number and templates, made before its tests and its map taken away after. */
export function prepareVisitMessages(): void {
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
    await mapTo('visit_reminder', approved.booked);
    await mapTo('visit_cancelled', approved.cancelled);
  });

  afterAll(async () => {
    await asMigrator(
      (m) => m`delete from whatsapp_milestones where template_id in
      (select id from whatsapp_templates where name like ${`fvc\\_%\\_${RUN}`})`,
    );
    await closeDb();
  });
}

export interface Customer extends WhatsAppCustomerFixture {
  /** The chat with their number; null for a customer who never wrote. */
  threadId: string | null;
}

export async function customer(
  options: { chat?: boolean; consent?: boolean } = {},
): Promise<Customer> {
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
  const threadId = await writes(fixture.waId, 'When can someone come?');
  return { ...fixture, threadId };
}

export interface Project {
  projectId: string;
  orderId: string;
  stepId: string;
}

/** A project in progress of the customer, no step done, looked after by `owner`. */
export async function projectOf(c: Customer): Promise<Project> {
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

export interface Visit {
  id: string;
  startsAt: Date;
  engineerId: string;
}

/** A visit of the project with an engineer of its own, starting `inMs` from now, an hour long. */
export async function visitOf(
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

export const cancelByHand = async (visit: Visit) =>
  run(manager, cancelSlot, {
    entityId: E,
    slotId: visit.id,
    reason: 'The engineer is unwell',
    seen: await visitShown(visit.id),
  });

export const confirmVisit = (visit: Visit) =>
  run(manager, confirmSlot, {
    entityId: E,
    slotId: visit.id,
    overrideReason: 'The customer asked for it',
  });

/** The visit moved by the office, with its engineer. */
export const moveVisit = async (visit: Visit, startsAt: Date) =>
  run(manager, moveSlot, {
    entityId: E,
    slotId: visit.id,
    engineerId: visit.engineerId,
    startsAt: startsAt.toISOString(),
    endsAt: new Date(startsAt.getTime() + 3_600_000).toISOString(),
    overrideReason: 'The customer asked for it',
    seen: await visitShown(visit.id),
  });

export const endProject = (project: Project) =>
  run(manager, cancelProject, {
    entityId: E,
    projectId: project.projectId,
    reason: 'The customer left',
  });

/** The order cancelled, and the platform's answer to it. */
export async function cancelOrder(project: Project): Promise<void> {
  await asMigrator(
    (m) => m`update sales_orders set state = 'cancelled', cancel_reason = 'cancelled visit suite'
              where id = ${project.orderId}`,
  );
  await run(workers(), cancelForOrder, { entityId: E, orderId: project.orderId });
}

export const eventContext = (now = new Date()): EventHandlerContext => ({
  principal: workers(),
  keyValue: memoryKeyValue(),
  requestId: newId(),
  now,
  startedAt: 0,
});

/** The outbox's events of these visits, as they are delivered. */
export async function eventsOf(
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

export async function deliver(
  events: readonly DeliveredEvent[],
  times = 1,
  now?: Date,
): Promise<void> {
  for (let i = 0; i < times; i += 1) {
    for (const event of events) {
      const worker = EVENT_WORKERS[event.type];
      if (worker === undefined) throw new Error(`nothing handles ${event.type}`);
      await worker.handle(event, eventContext(now));
    }
  }
}

export interface Message {
  id: string;
  thread_id: string;
  milestone: string;
  template_params: string[];
  status: string;
  refusal: string | null;
}

export async function messagesOf(project: Project): Promise<Message[]> {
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

export const cancellations = async (project: Project) =>
  (await messagesOf(project)).filter((m) => m.milestone === 'visit_cancelled');

/** Who was told what of the project, sorted: the crews, and whoever is to call the customer. */
export async function noticesOf(project: Project, type: string): Promise<string[]> {
  const rows = await asMigrator(
    (m) => m<{ user_id: string }[]>`select user_id::text as user_id from notifications
      where type = ${type} and subject_type = 'project' and subject_id = ${project.projectId}`,
  );
  return rows.map((r) => r.user_id).sort();
}
export const notTold = (project: Project) => noticesOf(project, 'visit_cancel_not_told');
/** Who was asked to call about a booking or a move the customer was not told of. */
export const timeNotTold = (project: Project) => noticesOf(project, 'visit_time_not_told');
export const crewsTold = (project: Project) => noticesOf(project, 'visit_cancelled');

/**
 * The messaging worker with a fake client that keeps what it was asked to send, at the time it is
 * given; `refuses` answers each message as WhatsApp does one it does not take, `checked` runs once
 * the message and its visit were read and before it is taken, and `meanwhile` runs while WhatsApp
 * has a message and has not answered.
 */
export function sender(
  keyValue: KeyValue = memoryKeyValue(),
  options: {
    now?: Date;
    refuses?: boolean;
    /** WhatsApp does not answer in time, whether the message `reached` the person or was `lost`. */
    silent?: 'reached' | 'lost' | undefined;
    checked?: () => Promise<void>;
    meanwhile?: () => Promise<void>;
  } = {},
) {
  // The worker asks the store of the limit after it read the message, and before it takes it.
  let checked = options.checked;
  const store: KeyValue = {
    ...keyValue,
    get: async (key) => {
      const once = checked;
      checked = undefined;
      await once?.();
      return keyValue.get(key);
    },
  };
  const sent: TemplateMessage[] = [];
  const client: WhatsAppClient = {
    sendTemplate: async (message) => {
      if (options.refuses === true) {
        throw new ProviderError('whatsapp', 'http', { status: 400, vendorCode: '131026' });
      }
      await options.meanwhile?.();
      if (options.silent !== 'lost') sent.push(message);
      if (options.silent !== undefined) throw new ProviderError('whatsapp', 'timeout', {});
      return { messageId: `wamid.${newId()}`, waId: undefined };
    },
    sendText: () => Promise.reject(new Error('no text is sent here')),
  };
  const send = (messageId: string | undefined) =>
    sendQueuedMessage(
      { eventId: newId(), entityId: E, messageId: messageId ?? '' },
      {
        principal: workers(),
        keyValue: store,
        requestId: newId(),
        now: () => options.now ?? new Date(),
        client: () => client,
        hosted: false,
        buttonSecret: 'cancelled-visit-web-test-phrase',
        store: memoryFileStore('memory'),
        siteUrl: undefined,
      },
    );
  return { sent, send };
}

/** Another person of the customer, who agreed to WhatsApp, writes from a number of their own. */
export async function relativeOf(c: Customer): Promise<{ threadId: string; waId: string }> {
  const son = { contactId: newId(), e164: `+91${testPhone()}` };
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into contacts (id, name, created_by)
        values (${son.contactId}, 'whatsapp contact', ${owner.id})`;
      await tx`insert into contact_phones (id, contact_id, e164, is_whatsapp, created_by)
        values (${newId()}, ${son.contactId}, ${son.e164}, true, ${owner.id})`;
      await tx`insert into account_contacts (account_id, contact_id, role, created_by)
        values (${c.accountId}, ${son.contactId}, 'family', ${owner.id})`;
      await tx`insert into consents (id, contact_id, channel, purpose, source, text_version,
                                     given_at, created_by)
        values (${newId()}, ${son.contactId}, 'whatsapp', 'service', 'whatsapp_opt_in',
                'cancelled-visit-test', now(), ${owner.id})`;
    }),
  );
  const waId = son.e164.slice(1);
  return { threadId: await writes(waId, 'My father asked me to write'), waId };
}

/** A message of the customer on the number the company uses now; answers its chat. */
export async function writes(waId: string, body: string, sentAt = new Date()): Promise<string> {
  const { threadId } = await run<{ threadId: string }>(workers(), recordInboundWhatsApp, {
    phoneNumberId: channel.phoneNumberId,
    waId,
    providerMessageId: `wamid.${newId()}`,
    kind: 'text',
    body,
    buttonPayload: null,
    sentAt: sentAt.toISOString(),
    handledBy: 'people',
  });
  return threadId;
}

/** The person of the chat asks for no more messages. */
export const stops = (threadId: string | null) =>
  run(workers(), recordWhatsAppOptOut, { entityId: E, threadId, at: new Date().toISOString() });

/** What the question says before a visit is cancelled, or the project with its visits. */
export const question = async (project: Project, visit?: Visit) =>
  (
    await executeQuery(manager, { entityIds: [E], requestId: newId() }, (ctx) =>
      visitCancelCheck(ctx, {
        entityId: E,
        projectId: project.projectId,
        slotId: visit?.id ?? null,
      }),
    )
  ).answer;

export const daysLater = (at: Date, days: number) => new Date(at.getTime() + days * DAY_MS);
export const bookings = (visit: Visit) => eventsOf([visit], 'projects.visit.booked');

/** A visit of the project confirmed by the office, whose booking message reached the customer. */
export async function toldVisit(project: Project, inMs: number | Date): Promise<Visit> {
  const visit = await visitOf(project, inMs, 'proposed');
  await confirmVisit(visit);
  await deliver(await bookings(visit));
  const booked = (await messagesOf(project)).filter((m) => m.milestone === 'visit_booked');
  expect(await sender().send(booked.at(-1)?.id)).toMatchObject({ status: 'sent' });
  return visit;
}

/** The visit's newest booking event delivered, and its message's id. */
export async function tellAgain(project: Project, visit: Visit): Promise<string | undefined> {
  await deliver((await bookings(visit)).slice(-1));
  return (await messagesOf(project)).filter((m) => m.milestone === 'visit_booked').at(-1)?.id;
}

/**
 * The visit's newest booking or move told, and its message then `to` the person of another chat, as
 * one was before each person heard of a move in their own chat.
 */
export async function toldTo(project: Project, visit: Visit, to: string): Promise<void> {
  const id = await tellAgain(project, visit);
  expect(await sender().send(id)).toMatchObject({ status: 'sent' });
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update whatsapp_messages set thread_id = ${to} where id = ${id ?? ''}`;
      await tx`update whatsapp_milestone_sends set thread_id = ${to} where message_id = ${id ?? ''}`;
    }),
  );
}

/** WhatsApp reports, twice, that a message it took was not delivered. */
export async function notDelivered(
  c: Customer,
  sent: Awaited<ReturnType<typeof sendQueuedMessage>>,
): Promise<void> {
  const failed = {
    id: 'providerMessageId' in sent ? sent.providerMessageId : '',
    status: 'failed',
    timestamp: String(Math.floor(Date.now() / 1000)),
    recipient_id: c.waId,
    errors: [{ code: 131_026 }],
  };
  const handle = whatsappHandler({
    keyValue: memoryKeyValue(),
    now: () => new Date(),
    ingestLead: () => Promise.resolve(null),
    downloadMedia: undefined,
    store: undefined,
  });
  const value = {
    messaging_product: 'whatsapp',
    metadata: { display_phone_number: '919000000004', phone_number_id: channel.phoneNumberId },
    statuses: [failed],
  };
  for (let i = 0; i < 2; i += 1) {
    await handle(
      {
        object: 'whatsapp_business_account',
        entry: [{ id: 'waba-test', changes: [{ field: 'messages', value }] }],
      },
      { inboxId: newId(), requestId: newId(), attempts: 1 },
    );
  }
}

/** The words of the project's cancellations, each message's one blank. */
export const cancelledWords = async (project: Project) =>
  (await cancellations(project)).map((m) => m.template_params);
