import {
  AGENT_PRINCIPAL_IDS,
  newId,
  ORCHESTRATOR_ACTION_TYPES,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type AgentRunDto,
  type DraftProjectDto,
  type InboundWhatsAppRecorded,
  type Principal,
  type ScheduleSlotDto,
  type VisitOffersDto,
  type VisitRemindersDto,
  type WhatsAppMilestoneSent,
  type WhatsAppTemplateDto,
} from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  PIPELINE_SEED,
  principalFor,
  stageId,
  testTag,
  tierId,
  whatsappChannel,
  whatsappCustomer,
  type WhatsAppChannelFixture,
  type WhatsAppCustomerFixture,
} from '@shakti/db/testing';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CONCIERGE_PURPOSE,
  conciergeCeilings,
  conciergeVisitKey,
  runConcierge,
} from '../../src/ai/concierge/run-concierge';
import { recordAgentRun } from '../../src/commands/agents/record-run';
import { approveInboxItem, editInboxItem, rejectInboxItem } from '../../src/commands/agents/inbox';
import { promotionDecisions } from '../../src/ai/promotion';
import { loadConciergeDraft } from '../../src/queries/agents/concierge';
import { listInbox } from '../../src/queries/agents/inbox';
import { createAiProvider } from '../../src/ai/provider';
import { agentPrincipal, runAgentStep } from '../../src/ai/runtime';
import { fakeModelTransport, fakeReply } from '../../src/ai/transport';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand } from '../../src/command/execute';
import { failureOf, runCommand } from '../../src/command/run-command';
import {
  sendWhatsAppMilestone,
  setWhatsAppMilestone,
} from '../../src/commands/messaging/milestones';
import {
  claimWhatsAppMessage,
  recordInboundWhatsApp,
  recordWhatsAppHandOff,
  recordWhatsAppSend,
  recordWhatsAppTemplateStatus,
} from '../../src/commands/messaging/platform';
import { registerWhatsAppTemplate } from '../../src/commands/messaging/templates';
import { draftProject } from '../../src/commands/projects/create-project';
import { cancelProject, holdProject } from '../../src/commands/projects/move-project';
import {
  cancelSlot,
  confirmSlot,
  moveSlot,
  proposeSlot,
} from '../../src/commands/projects/schedule-slots';
import { bindVisitOffer } from '../../src/commands/projects/visit-bind';
import { bookVisit } from '../../src/commands/projects/visit-book';
import { offerVisit } from '../../src/commands/projects/visit-offer';
import { proposeVisit } from '../../src/commands/projects/visit-propose';
import { remindVisits } from '../../src/commands/projects/visit-remind';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { memoryKeyValue, type KeyValue } from '../../src/ports/key-value';
import { memoryLogger, type Logger } from '../../src/ports/logger';
import { addDays, istDay } from '../../src/projects/schedule';
import { visitMilestoneValues, visitOfferLine } from '../../src/projects/visits';
import { readMilestoneSubject } from '../../src/queries/messaging/milestones';
import { listThreadVisitOffers } from '../../src/queries/projects/visit-offers';
import { heldCommand, meets, waitUntilOneWaitsOn } from '../held-command';
import { asShownNow } from '../schedule-shown';

// J9 visit booking and the customer's messages (docs/03-roadmap-appendix/phase4.md §8.2, §13, PRD
// PRJ-04 and WA-01) on real Postgres: a person books a visit through J5's propose and confirm; the
// Concierge's tool offers free times for its chat's own customer's project and records the pick as
// a proposed visit only (nothing is booked until a person confirms it); a confirmed visit tells the
// customer once per visit and time, is reminded once the day before, and a template not approved
// holds both. Company 2 is the suite's; company 1 is the wrong one. Every row is the run's own.
const E = 2;
const OTHER = 1;
const P = '01990000-0000-7000-8000-000000c9';
const fixed = (n: number) => `${P}${n.toString(16).padStart(4, '0')}`;
const PRICE_LIST = fixed(0x0001);
let serial = 0x0100;
const nextId = () => fixed((serial += 1));
const RUN = testTag(8);
const madeConfigs: string[] = [];

let manager: Principal;
let otherManager: Principal;
let exec: Principal;
let engineer: Principal;
let secondEngineer: Principal;
let channel: WhatsAppChannelFixture;

const workers = (entityIds: number[] = [E]): Principal => ({
  ...principalFor('system:workers', entityIds),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
  kind: 'system',
});
const concierge = (): Principal => agentPrincipal('agent:concierge', E);

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(
    principal,
    async (context) =>
      (await runCommand(
        command,
        { context, audit, outbox },
        await asShownNow(command, input),
      )) as T,
  );
}

/** A command as an agent whose run is bound to one chat, as the Concierge's runs are. */
function runBound<T>(
  principal: Principal,
  threadId: string | undefined,
  command: AnyCommand,
  input: unknown,
): Promise<T> {
  return withRequestContext(
    principal,
    threadId === undefined ? {} : { agentThreadId: threadId },
    (context) => runCommand(command, { context, audit, outbox }, input),
  ) as Promise<T>;
}

interface Failure {
  code: string | undefined;
  reason: unknown;
  stage: string | undefined;
}

async function failed(work: Promise<unknown>): Promise<Failure> {
  const error: unknown = await work.then(
    () => undefined,
    (e: unknown) => e,
  );
  const e = error as { code?: string; details?: { reason?: unknown } } | undefined;
  return { code: e?.code, reason: e?.details?.reason, stage: failureOf(error)?.stage };
}

async function eventsOf(aggregateId: string): Promise<{ type: string; payload: unknown }[]> {
  const rows = await asOutboxPublisher(
    (p) => p<{ type: string; payload_json: unknown }[]>`
      select type, payload_json from outbox_events where aggregate_id = ${aggregateId}
       order by created_at, type`,
  );
  return rows.map((r) => ({ type: r.type, payload: r.payload_json }));
}

/** The milestone records of a project, as the platform keeps them. */
async function sendsOf(projectId: string): Promise<{ milestone: string; outcome: string }[]> {
  return asMigrator(
    (m) => m<{ milestone: string; outcome: string }[]>`
      select milestone, outcome from whatsapp_milestone_sends
       where subject_kind = 'project' and subject_id = ${projectId} order by created_at`,
  );
}

/** A template of company 2 for a visit's milestone, approved by Meta's event unless held. */
async function visitTemplate(name: string, approved = true): Promise<WhatsAppTemplateDto> {
  const template = await run<WhatsAppTemplateDto>(exec, registerWhatsAppTemplate, {
    entityId: E,
    name,
    label: 'J9 test template',
    category: 'utility',
    params: ['Engineer', 'Date and time'],
  });
  if (!approved) return template;
  await run(workers([1, 2, 3, 4]), recordWhatsAppTemplateStatus, {
    name,
    language: 'en',
    status: 'approved',
  });
  return { ...template, status: 'approved' };
}

async function mapMilestone(
  milestone: 'visit_booked' | 'visit_reminder',
  template: WhatsAppTemplateDto,
): Promise<void> {
  await run(exec, setWhatsAppMilestone, { entityId: E, milestone, templateId: template.id });
}

interface Customer extends WhatsAppCustomerFixture {
  threadId: string;
  /** The customer's newest message, which a Concierge run answers. */
  messageId: string;
}

/**
 * A customer of company 2 with WhatsApp consent and a chat with its number, opened by them; their
 * relationship and lead owned by a caller with a role there, as the Concierge's drafts need.
 */
async function customerWithChat(): Promise<Customer> {
  const fixture = await whatsappCustomer(E);
  const user = await createTestUser([
    { entityId: E, roleKey: 'tele_caller_cc', teamId: fixture.teamId },
  ]);
  const owner = principalFor('tele_caller_cc', [E], { id: user.id, teamId: fixture.teamId });
  await asMigrator(async (m) => {
    await m`update account_entities set owner_id = ${owner.id}
             where account_id = ${fixture.accountId} and entity_id = ${E}`;
    await m`update opportunities set owner_id = ${owner.id} where id = ${fixture.opportunityId}`;
  });
  const customer = { ...fixture, owner };
  await asMigrator(
    (
      m,
    ) => m`insert into consents (id, contact_id, channel, purpose, source, text_version, given_at, created_by)
             values (${newId()}, ${customer.contactId}, 'whatsapp', 'service', 'whatsapp_opt_in',
                     'j9-test', now(), ${customer.owner.id})`,
  );
  const inbound = await run<InboundWhatsAppRecorded>(workers(), recordInboundWhatsApp, {
    phoneNumberId: channel.phoneNumberId,
    waId: customer.waId,
    providerMessageId: `wamid.${newId()}`,
    kind: 'text',
    body: 'When can someone come?',
    buttonPayload: null,
    sentAt: new Date().toISOString(),
    handledBy: 'assistant',
  });
  expect(inbound.accountId).toBe(customer.accountId);
  return { ...customer, threadId: inbound.threadId, messageId: inbound.messageId };
}

interface ProjectFacts {
  projectId: string;
  stepId: string;
}

/** A farmer-pumps project of the customer drafted by the platform from a confirmed order. */
async function projectOf(customer: WhatsAppCustomerFixture): Promise<ProjectFacts> {
  const site = nextId();
  const order = nextId();
  const lead = nextId();
  const quote = nextId();
  const owner = customer.owner.id;
  const index = PIPELINE_SEED.findIndex((p) => p.segment === 'farmer_pumps');
  const pipeline = PIPELINE_SEED[index];
  if (!pipeline) throw new Error('no farmer pumps pipeline');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into customer_sites (id, account_id, type, village, lat, lng, created_by)
        values (${site}, ${customer.accountId}, 'borewell', 'visit suite village', 26.9, 75.8, ${owner})`;
      await tx`insert into opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id, owner_id, team_id, created_by)
        values (${lead}, ${E}, ${customer.accountId}, ${site}, ${pipeline.id}, ${stageId(index + 1, 1)}, ${owner}, ${customer.teamId}, ${owner})`;
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, site_id, tier_id,
                 price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, subtotal, cgst,
                 sgst, igst, tax_total, round_off, grand_total, created_by)
        values (${quote}, ${E}, ${`SS/Q/2097-98/${quote.slice(-8)}`}, '2097-98', ${lead}, ${customer.accountId},
                ${site}, ${tierId('dealer')}, ${PRICE_LIST}, 'none', '08', 'intra',
                now() + interval '15 days', 0, 0, 0, 0, 0, 0, 0, ${owner})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, account_type,
                 site_id, tier_id, price_list_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst,
                 igst, tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${E}, ${`SS/SO/2097-98/${order.slice(-8)}`}, '2097-98', ${quote}, ${lead},
                ${customer.accountId}, 'farm', ${site}, ${tierId('dealer')}, ${PRICE_LIST}, '08', 'intra', 'confirmed',
                0, 0, 0, 0, 0, 0, 0, now(), ${owner}, ${owner})`;
    }),
  );
  const drafted = await run<DraftProjectDto>(workers(), draftProject, {
    entityId: E,
    orderId: order,
  });
  if (drafted.outcome !== 'drafted') throw new Error(`not drafted: ${drafted.because}`);
  const [step] = await asMigrator(
    (m) => m<{ id: string }[]>`select id::text as id from project_milestones
      where project_id = ${drafted.projectId} order by position limit 1`,
  );
  if (!step) throw new Error('no step');
  return { projectId: drafted.projectId, stepId: step.id };
}

// --- The Concierge's run, its reply's autonomy and a person's decision on its draft -----------

const REPLY = 'messaging.reply.send';

/** One setting of the Concierge in company 2 (the company's, or its reply's), replacing any. */
async function conciergeSetting(
  actionType: string | null,
  autonomy: 'shadow' | 'suggest' | 'needs_approval' | null,
): Promise<void> {
  const id = newId();
  madeConfigs.push(id);
  await asMigrator(async (m) => {
    await m`delete from agent_configs where agent = 'agent:concierge'
             and action_type is not distinct from ${actionType} and entity_id = ${E}`;
    await m`insert into agent_configs (id, agent, action_type, entity_id, autonomy, daily_spend_cap_paise, enabled, created_by)
             values (${id}, 'agent:concierge', ${actionType}, ${E}, ${autonomy},
                     ${actionType === null ? 10_000 : null}, true, ${exec.id})`;
  });
}

/** The customer's next message on the chat, as the webhook records it. */
async function say(customer: Customer, body: string): Promise<string> {
  const inbound = await run<InboundWhatsAppRecorded>(workers(), recordInboundWhatsApp, {
    phoneNumberId: channel.phoneNumberId,
    waId: customer.waId,
    providerMessageId: `wamid.${newId()}`,
    kind: 'text',
    body,
    buttonPayload: null,
    sentAt: new Date().toISOString(),
    handledBy: 'assistant',
  });
  return inbound.messageId;
}

/** The offer's reply as the worker words it: each time on its own line, numbered. */
const offerWords = (offers: readonly { position: number; startsAt: string }[]) =>
  [
    'Our engineer can visit at one of these times:',
    ...offers.map((o) => visitOfferLine(o.position, new Date(o.startsAt))),
    'Reply with the number of the time that suits you.',
  ].join('\n');

interface RunOptions {
  eventId?: string;
  keyValue?: KeyValue;
  logger?: Logger;
  /** What happens while the model answers: after the run read the chat, before it acts. */
  meanwhile?: () => Promise<unknown>;
  /** The delivery stops before the chat is handed to people. */
  stopsAtHandOff?: boolean;
  offerWords?: typeof offerWords;
}

/** One Concierge run on the customer's newest message, the model answering `answer`. */
function runWith(customer: Customer, messageId: string, answer: object, options: RunOptions = {}) {
  const keyValue = options.keyValue ?? memoryKeyValue();
  const model = fakeModelTransport([fakeReply(JSON.stringify(answer))]);
  return runConcierge(
    { eventId: options.eventId ?? newId(), entityId: E, threadId: customer.threadId, messageId },
    {
      keyValue,
      provider: createAiProvider({
        claude: {
          ...model,
          complete: async (request, signal) => {
            await options.meanwhile?.();
            return model.complete(request, signal);
          },
        },
        voyage: undefined,
        keyValue,
        logger: memoryLogger(),
      }),
      logger: options.logger ?? memoryLogger(),
      handOff: async (reason) => {
        if (options.stopsAtHandOff === true) throw new Error('the delivery stopped');
        await run(workers(), recordWhatsAppHandOff, {
          entityId: E,
          threadId: customer.threadId,
          reason,
        });
      },
      visitOfferWords: options.offerWords ?? offerWords,
    },
  );
}

const answerOf = (visit: object | null, form = 'greeting', text = 'Hello, thank you.') => ({
  reply: { text, form, directives: [] },
  qualification: null,
  callback: null,
  handoff: null,
  visit,
  confidence: 'high',
});
const THANKS = 'Thank you for choosing a time. Our team will get back to you shortly.';

interface OfferRow {
  id: string;
  position: number;
  startsAt: string;
  actionId: string | null;
}

/** The chat's newest offer, by place. */
async function offerOf(customer: Customer): Promise<OfferRow[]> {
  const rows = await asMigrator(
    (m) => m<{ id: string; position: number; starts_at: Date; action_id: string | null }[]>`
      select id::text as id, position, starts_at, action_id::text as action_id from visit_offers
       where batch_id = (select batch_id from visit_offers where thread_id = ${customer.threadId}
                          order by created_at desc, id desc limit 1)
       order by position`,
  );
  return rows.map((r) => ({
    id: r.id,
    position: r.position,
    startsAt: new Date(r.starts_at).toISOString(),
    actionId: r.action_id,
  }));
}

/**
 * The customer asks for a visit and the Concierge offers times in its reply, under the reply's
 * autonomy `autonomy`; under Needs approval the lead's owner then `decision`s the draft.
 */
async function offered(
  customer: Customer,
  autonomy: 'shadow' | 'needs_approval',
  decision: 'approve' | 'reject' | { edit: string } | 'none' = 'approve',
): Promise<OfferRow[]> {
  await conciergeSetting(REPLY, autonomy);
  const asked = await say(customer, 'Can your engineer come to see the field?');
  const result = await runWith(customer, asked, answerOf({ offer: 'P1' }));
  expect(result.outcome).toBe('ran');
  const offers = await offerOf(customer);
  // The finder offers one time a day first: at least two, so a second pick can be tried.
  expect(offers.length).toBeGreaterThanOrEqual(2);
  // The offer is bound to the reply that carries its times.
  expect(
    offers.every((o) => o.actionId !== null && o.actionId === result.runs.reply?.actionId),
  ).toBe(true);
  if (autonomy === 'shadow' || decision === 'none') return offers;
  const shown = await asPrincipal(customer.owner, (ctx) =>
    loadConciergeDraft(ctx, { entityId: E, threadId: customer.threadId }),
  );
  const itemId = shown.draft?.itemId ?? '';
  expect(shown.draft?.body).toBe(offerWords(offers));
  if (decision === 'approve') {
    await run(customer.owner, approveInboxItem, { entityId: E, itemId });
  } else if (decision === 'reject') {
    await run(customer.owner, rejectInboxItem, { entityId: E, itemId });
  } else {
    await run(customer.owner, editInboxItem, {
      entityId: E,
      itemId,
      changes: { body: decision.edit },
    });
  }
  return offers;
}

/** The Concierge's pick of an offered time, in a run bound to the chat. */
const pick = (customer: Customer, offerId: string) =>
  runBound<ScheduleSlotDto>(concierge(), customer.threadId, proposeVisit, {
    entityId: E,
    threadId: customer.threadId,
    offerId,
  });

/** The Concierge's pick with its work done and its transaction kept open, until committed. */
const heldPick = (customer: Customer, offerId: string) =>
  heldCommand<ScheduleSlotDto>(
    concierge(),
    proposeVisit,
    { entityId: E, threadId: customer.threadId, offerId },
    { agentThreadId: customer.threadId },
  );

/**
 * The Concierge's pick stepped by hand: it stops before the statement that reads the chat's waiting
 * projects (`app.visit_projects()`), whose snapshot is taken only once it runs, until `goOn`.
 */
function pickStoppedBeforeProjects(customer: Customer, offerId: string) {
  let stop!: () => void;
  let goOn!: () => void;
  const stopped = new Promise<void>((resolve) => (stop = resolve));
  const resumed = new Promise<void>((resolve) => (goOn = resolve));
  const done = withRequestContext(concierge(), { agentThreadId: customer.threadId }, (context) => {
    const tx = new Proxy(context.tx, {
      get(target, key) {
        const value: unknown = Reflect.get(target, key, target);
        if (typeof value !== 'function') return value;
        if (key !== 'execute') return value.bind(target) as unknown;
        return async (query: SQL) => {
          if (new PgDialect().sqlToQuery(query).sql.includes('app.visit_projects()')) {
            stop();
            await resumed;
          }
          return target.execute(query);
        };
      },
    });
    return runCommand(
      proposeVisit,
      { context: { ...context, tx }, audit, outbox },
      { entityId: E, threadId: customer.threadId, offerId },
    );
  });
  return { stopped, goOn, done };
}

/** A person's message on the chat that is not the assistant's draft. */
async function unrelatedMessage(customer: Customer): Promise<void> {
  await asMigrator(
    (
      m,
    ) => m`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, body_masked, status, sent_by, created_at)
             values (${newId()}, ${E}, ${customer.threadId}, 'outbound', 'text', 'We will call you about the visit.',
                     'queued', ${customer.owner.id}, now())`,
  );
}

async function slotsOf(projectId: string) {
  return asMigrator(
    (m) => m<{ id: string; state: string; proposed_by: string; starts_at: Date }[]>`
      select id::text as id, state, proposed_by::text as proposed_by, starts_at from schedule_slots
       where project_id = ${projectId}`,
  );
}

/** `time` in India on the day `days` days from today there. */
const inIndia = (time: string, days: number) =>
  new Date(`${addDays(istDay(new Date()), days)}T${time}:00+05:30`).toISOString();

async function removeRows(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const orders = tx`select id from sales_orders where price_list_id = ${PRICE_LIST}`;
      const projects = tx`select id from projects where sales_order_id in (${orders})`;
      // The Concierge's runs on this suite's chats (those its offers name), so A3's own report
      // of the day's drafts in company 2 counts only its own suite's.
      const chats = await tx<{ thread: string }[]>`
        select distinct thread_id::text as thread from visit_offers where project_id in (${projects})`;
      const threads = chats.map((c) => c.thread);
      if (threads.length > 0) {
        const actions = await tx<{ id: string; run: string }[]>`
          select id::text as id, run_id::text as run from agent_actions
           where agent = 'agent:concierge' and input_json ->> 'threadId' = any(${threads})`;
        const ids = actions.map((a) => a.id);
        await tx`delete from inbox_items where agent_action_id = any(${ids}::uuid[])`;
        await tx`delete from visit_offers where action_id = any(${ids}::uuid[])`;
        await tx`delete from agent_actions where id = any(${ids}::uuid[])`;
        await tx`delete from agent_runs where id = any(${actions.map((a) => a.run)}::uuid[])`;
      }
      await tx`delete from whatsapp_milestone_sends where subject_id in (${projects})`;
      await tx`delete from visit_offers where project_id in (${projects})`;
      await tx`delete from schedule_slots where project_id in (${projects})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from projects where sales_order_id in (${orders})`;
      await tx`delete from sales_orders where price_list_id = ${PRICE_LIST}`;
      await tx`delete from quotes where price_list_id = ${PRICE_LIST}`;
      await tx`delete from opportunities where id::text like ${`${P}%`}`;
      await tx`delete from customer_sites where id::text like ${`${P}%`}`;
      await tx`delete from price_lists where id = ${PRICE_LIST}`;
    }),
  );
}

beforeAll(async () => {
  await removeRows();
  channel = await whatsappChannel(E);
  exec = await createTestPrincipal('executive');
  const pm = await createTestUser([{ entityId: E, roleKey: 'project_manager' }], {
    name: 'visit suite manager',
  });
  manager = principalFor('project_manager', [E], { id: pm.id });
  const otherPm = await createTestUser([{ entityId: OTHER, roleKey: 'project_manager' }], {
    name: 'visit suite other manager',
  });
  otherManager = principalFor('project_manager', [OTHER], { id: otherPm.id });
  const fe = await createTestUser([{ entityId: E, roleKey: 'field_engineer' }], {
    name: 'Visit Suite Engineer',
  });
  engineer = principalFor('field_engineer', [E], { id: fe.id });
  const fe2 = await createTestUser([{ entityId: E, roleKey: 'field_engineer' }], {
    name: 'Visit Suite Second Engineer',
  });
  secondEngineer = principalFor('field_engineer', [E], { id: fe2.id });
  // The Concierge on for the company, with a spending limit; each test sets its reply's autonomy.
  await conciergeSetting(null, null);
  await asMigrator(
    (m) => m`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
      values (${PRICE_LIST}, ${tierId('dealer')}, ${E}, 9310, '2090-01-01', now())`,
  );
});

afterAll(async () => {
  await asMigrator((m) => m`delete from agent_configs where id = any(${madeConfigs})`);
  await removeRows();
  await closeDb();
});

describe('projects.visit.book', () => {
  it('a Project Manager books a visit in one save: proposed, then confirmed, the customer told once', async () => {
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const slot = await run<ScheduleSlotDto>(manager, bookVisit, {
      entityId: E,
      projectId: project.projectId,
      milestoneId: project.stepId,
      engineerId: engineer.id,
      startsAt: inIndia('10:00', 3),
      endsAt: inIndia('12:00', 3),
    });
    expect(slot).toMatchObject({
      state: 'confirmed',
      proposedBy: manager.id,
      confirmedBy: manager.id,
      conflicts: [],
    });
    const audits = await asMigrator(
      (m) => m<{ command: string }[]>`select command from audit_logs
        where aggregate_id = ${slot.id} order by created_at, command`,
    );
    expect(audits.map((a) => a.command).sort()).toEqual([
      'projects.slot.confirm',
      'projects.slot.propose',
    ]);
    expect(await eventsOf(slot.id)).toEqual([
      {
        type: 'projects.visit.booked',
        payload: { projectId: project.projectId, startsAt: slot.startsAt, v: 1 },
      },
    ]);
  });

  it('is refused to an engineer, to the Concierge and in another company', async () => {
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const input = {
      entityId: E,
      projectId: project.projectId,
      milestoneId: project.stepId,
      engineerId: engineer.id,
      startsAt: inIndia('13:00', 3),
      endsAt: inIndia('14:00', 3),
    };
    expect(await failed(run(engineer, bookVisit, input))).toMatchObject({ code: 'forbidden' });
    expect(await failed(run(concierge(), bookVisit, input))).toMatchObject({
      code: 'forbidden',
      stage: 'guard',
    });
    expect(await failed(run(otherManager, bookVisit, input))).toMatchObject({
      code: 'forbidden',
    });
    expect(await failed(run(otherManager, bookVisit, { ...input, entityId: OTHER }))).toMatchObject(
      { code: 'not_found', reason: 'milestone_missing' },
    );
  });
});

describe("the Concierge's visit tool", () => {
  it('offers up to three free times for its chat’s own customer’s project, and nothing is booked', async () => {
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const made = await runBound<VisitOffersDto>(concierge(), customer.threadId, offerVisit, {
      entityId: E,
      threadId: customer.threadId,
      projectId: project.projectId,
    });
    expect(made.offers.length).toBeGreaterThan(0);
    expect(made.offers.length).toBeLessThanOrEqual(3);
    expect(made.offers.map((o) => o.position)).toEqual(made.offers.map((_, i) => i + 1));
    const tomorrow = new Date(`${addDays(istDay(new Date()), 1)}T00:00:00+05:30`).getTime();
    for (const offer of made.offers) {
      expect(offer).toMatchObject({
        threadId: customer.threadId,
        projectId: project.projectId,
        milestoneId: project.stepId,
        batchId: made.batchId,
        chosenAt: null,
        slotId: null,
      });
      expect(Date.parse(offer.startsAt)).toBeGreaterThanOrEqual(tomorrow);
    }
    const slots = await asMigrator(
      (m) => m`select id from schedule_slots where project_id = ${project.projectId}`,
    );
    expect(slots).toHaveLength(0);
  });

  it('refuses a run bound to no chat or another chat, and another customer’s project', async () => {
    const customer = await customerWithChat();
    const stranger = await customerWithChat();
    const project = await projectOf(customer);
    const theirs = await projectOf(stranger);
    const input = { entityId: E, threadId: customer.threadId, projectId: project.projectId };
    expect(await failed(runBound(concierge(), undefined, offerVisit, input))).toMatchObject({
      code: 'forbidden',
      reason: 'visit_thread_unbound',
    });
    expect(await failed(runBound(concierge(), stranger.threadId, offerVisit, input))).toMatchObject(
      { code: 'forbidden', reason: 'visit_thread_unbound' },
    );
    // The chat's own run, naming the other customer's project: not one the chat may be offered.
    expect(
      await failed(
        runBound(concierge(), customer.threadId, offerVisit, {
          ...input,
          projectId: theirs.projectId,
        }),
      ),
    ).toMatchObject({ code: 'not_found', reason: 'visit_project_missing' });
  });

  it('is refused at the guard to people and to every other agent', async () => {
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const offer = { entityId: E, threadId: customer.threadId, projectId: project.projectId };
    const pick = { entityId: E, threadId: customer.threadId, offerId: newId() };
    const bind = {
      entityId: E,
      threadId: customer.threadId,
      batchId: newId(),
      actionId: newId(),
    };
    for (const who of [
      manager,
      exec,
      engineer,
      agentPrincipal('agent:orchestrator', E),
      agentPrincipal('agent:triage', E),
      workers(),
    ]) {
      expect(await failed(run(who, offerVisit, offer))).toMatchObject({
        code: 'forbidden',
        stage: 'guard',
      });
      expect(await failed(run(who, proposeVisit, pick))).toMatchObject({
        code: 'forbidden',
        stage: 'guard',
      });
      expect(await failed(run(who, bindVisitOffer, bind))).toMatchObject({
        code: 'forbidden',
        stage: 'guard',
      });
    }
    // The Concierge binds only its own reply on its own chat, to an offer or to a visit picked.
    const { batchId, ...rest } = bind;
    for (const input of [bind, { ...rest, slotId: batchId }]) {
      expect(
        await failed(runBound(concierge(), customer.threadId, bindVisitOffer, input)),
      ).toMatchObject({ code: 'validation_failed', reason: 'visit_offer_missing' });
    }
  });
});

describe('the visit messages', () => {
  /** A visit of the customer's project confirmed by the manager at `startsAt` for two hours. */
  async function confirmedVisit(
    project: ProjectFacts,
    startsAt: string,
    who: Principal = engineer,
  ): Promise<ScheduleSlotDto> {
    return run<ScheduleSlotDto>(manager, bookVisit, {
      entityId: E,
      projectId: project.projectId,
      milestoneId: project.stepId,
      engineerId: who.id,
      startsAt,
      endsAt: new Date(Date.parse(startsAt) + 2 * 3_600_000).toISOString(),
    });
  }

  /** What the visit worker sends for a slot: the values made from the visit as it stands. */
  async function sendBooked(projectId: string, slotId: string): Promise<WhatsAppMilestoneSent> {
    const subject = await asPrincipal(workers(), (ctx) =>
      readMilestoneSubject(ctx, {
        entityId: E,
        milestone: 'visit_booked',
        subjectKind: 'project',
        subjectId: projectId,
        threadId: null,
        slotId,
      }),
    );
    if (subject?.visit == null) throw new Error('no visit subject');
    return run<WhatsAppMilestoneSent>(workers(), sendWhatsAppMilestone, {
      entityId: E,
      milestone: 'visit_booked',
      subjectKind: 'project',
      subjectId: projectId,
      values: visitMilestoneValues(subject.visit),
      slotId,
      visitAt: subject.visit.startsAt.toISOString(),
      visitWho: subject.visit.who,
    });
  }

  it('tells the customer of a confirmed visit once, with who comes and when, and again after a move', async () => {
    await mapMilestone('visit_booked', await visitTemplate(`j9_booked_${RUN}`));
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const slot = await confirmedVisit(project, inIndia('10:30', 4));

    const subject = await asPrincipal(workers(), (ctx) =>
      readMilestoneSubject(ctx, {
        entityId: E,
        milestone: 'visit_booked',
        subjectKind: 'project',
        subjectId: project.projectId,
        threadId: null,
        slotId: slot.id,
      }),
    );
    expect(subject?.visit).toEqual({
      startsAt: new Date(slot.startsAt),
      with: 'Visit Suite Engineer',
      who: `e:${engineer.id}`,
    });
    const first = await sendBooked(project.projectId, slot.id);
    expect(first).toMatchObject({ outcome: 'queued', threadId: customer.threadId });
    const [message] = await asMigrator(
      (m) => m<{ template_params: unknown }[]>`select template_params from whatsapp_messages
        where id = ${first.messageId ?? ''}`,
    );
    expect(message?.template_params).toEqual(
      visitMilestoneValues({ with: 'Visit Suite Engineer', startsAt: new Date(slot.startsAt) }),
    );
    // Delivered again: nothing more.
    expect(await sendBooked(project.projectId, slot.id)).toMatchObject({ outcome: 'already' });

    // Moved to another time once confirmed: told again, for the new time.
    const moved = await run<ScheduleSlotDto>(manager, moveSlot, {
      entityId: E,
      slotId: slot.id,
      engineerId: engineer.id,
      startsAt: inIndia('14:00', 4),
      endsAt: inIndia('16:00', 4),
    });
    expect((await eventsOf(slot.id)).map((e) => e.type)).toEqual([
      'projects.visit.booked',
      'projects.visit.booked',
    ]);
    expect(await sendBooked(project.projectId, moved.id)).toMatchObject({ outcome: 'queued' });
    expect(await sendsOf(project.projectId)).toEqual([
      { milestone: 'visit_booked', outcome: 'queued' },
      { milestone: 'visit_booked', outcome: 'queued' },
    ]);
  });

  it('tells the customer again when a visit moves back to a time told before, or to another engineer (the review’s finding 2)', async () => {
    await mapMilestone('visit_booked', await visitTemplate(`j9_booked_told_${RUN}`));
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const slot = await confirmedVisit(project, inIndia('10:30', 7));
    const moveTo = (start: string, end: string, who: Principal = engineer) =>
      run<ScheduleSlotDto>(manager, moveSlot, {
        entityId: E,
        slotId: slot.id,
        engineerId: who.id,
        startsAt: inIndia(start, 7),
        endsAt: inIndia(end, 7),
      });
    /** The message queued for the visit as it stands, taken by WhatsApp. */
    const tell = async () => {
      const { outcome, messageId } = await sendBooked(project.projectId, slot.id);
      expect(outcome).toBe('queued');
      await run(workers(), claimWhatsAppMessage, { entityId: E, messageId: messageId ?? '' });
      await run(workers(), recordWhatsAppSend, {
        entityId: E,
        messageId: messageId ?? '',
        status: 'sent',
        providerMessageId: `wamid.${newId()}`,
      });
    };
    await tell();
    await moveTo('14:00', '16:00');
    await tell();
    // Back to the first time: the customer was last told 14:00, so they are told 10:30 again.
    await moveTo('10:30', '12:30');
    expect(await sendBooked(project.projectId, slot.id)).toMatchObject({ outcome: 'queued' });
    expect(await sendBooked(project.projectId, slot.id)).toMatchObject({ outcome: 'already' });
    // Another engineer at the same time: told who comes now, once; the move says so.
    await moveTo('10:30', '12:30', secondEngineer);
    expect((await eventsOf(slot.id)).map((e) => e.type)).toEqual([
      'projects.visit.booked',
      'projects.visit.booked',
      'projects.visit.booked',
      'projects.visit.booked',
      // And the engineer it was taken from (docs/runs/phase7/vs-visits.md, M5).
      'projects.visit.people_changed',
    ]);
    const told = await sendBooked(project.projectId, slot.id);
    expect(told).toMatchObject({ outcome: 'queued' });
    const [message] = await asMigrator(
      (m) => m<{ template_params: string[] }[]>`select template_params from whatsapp_messages
        where id = ${told.messageId ?? ''}`,
    );
    expect(message?.template_params[0]).toBe('Visit Suite Second Engineer');
    expect(await sendBooked(project.projectId, slot.id)).toMatchObject({ outcome: 'already' });
    expect(await sendsOf(project.projectId)).toHaveLength(4);
  });

  it('sends nothing for a visit only proposed, or one moved since the values were made', async () => {
    await mapMilestone('visit_booked', await visitTemplate(`j9_booked_due_${RUN}`));
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const proposed = await run<ScheduleSlotDto>(manager, proposeSlot, {
      entityId: E,
      projectId: project.projectId,
      milestoneId: project.stepId,
      engineerId: engineer.id,
      startsAt: inIndia('09:30', 5),
      endsAt: inIndia('10:30', 5),
    });
    expect(await sendBooked(project.projectId, proposed.id)).toMatchObject({ outcome: 'not_due' });
    const confirmed = await run<ScheduleSlotDto>(manager, confirmSlot, {
      entityId: E,
      slotId: proposed.id,
    });
    // Values made for another start than the visit's now: not due here.
    const stale = await run<WhatsAppMilestoneSent>(workers(), sendWhatsAppMilestone, {
      entityId: E,
      milestone: 'visit_booked',
      subjectKind: 'project',
      subjectId: project.projectId,
      values: ['Visit Suite Engineer', 'an earlier time'],
      slotId: confirmed.id,
      visitAt: inIndia('08:00', 5),
      visitWho: `e:${engineer.id}`,
    });
    expect(stale).toMatchObject({ outcome: 'not_due' });
    expect(await sendsOf(project.projectId)).toEqual([]);
  });

  it('sends nothing for a name read before the visit went to another engineer; the change’s own send names the new one (the re-check’s N1)', async () => {
    await mapMilestone('visit_booked', await visitTemplate(`j9_booked_who_${RUN}`));
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const slot = await confirmedVisit(project, inIndia('11:30', 8));
    // The worker reads the subject, then a person gives the visit to another engineer.
    const before = await asPrincipal(workers(), (ctx) =>
      readMilestoneSubject(ctx, {
        entityId: E,
        milestone: 'visit_booked',
        subjectKind: 'project',
        subjectId: project.projectId,
        threadId: null,
        slotId: slot.id,
      }),
    );
    if (before?.visit == null) throw new Error('no visit subject');
    await run<ScheduleSlotDto>(manager, moveSlot, {
      entityId: E,
      slotId: slot.id,
      engineerId: secondEngineer.id,
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
    });
    const stale = await run<WhatsAppMilestoneSent>(workers(), sendWhatsAppMilestone, {
      entityId: E,
      milestone: 'visit_booked',
      subjectKind: 'project',
      subjectId: project.projectId,
      values: visitMilestoneValues(before.visit),
      slotId: slot.id,
      visitAt: before.visit.startsAt.toISOString(),
      visitWho: before.visit.who,
    });
    expect(stale).toMatchObject({ outcome: 'not_due', messageId: null });
    expect(await sendsOf(project.projectId)).toEqual([]);
    const told = await sendBooked(project.projectId, slot.id);
    expect(told).toMatchObject({ outcome: 'queued' });
    const [message] = await asMigrator(
      (m) => m<{ template_params: string[] }[]>`select template_params from whatsapp_messages
        where id = ${told.messageId ?? ''}`,
    );
    expect(message?.template_params[0]).toBe('Visit Suite Second Engineer');
  });

  it('holds the message, sending nothing, while the template is not approved (WA-01)', async () => {
    await mapMilestone('visit_booked', await visitTemplate(`j9_booked_held_${RUN}`, false));
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const slot = await confirmedVisit(project, inIndia('11:00', 6));
    expect(await sendBooked(project.projectId, slot.id)).toMatchObject({
      outcome: 'held',
      messageId: null,
    });
    expect(await sendBooked(project.projectId, slot.id)).toMatchObject({ outcome: 'already' });
    const messages = await asMigrator(
      (m) => m`select id from whatsapp_messages where thread_id = ${customer.threadId}
                 and direction = 'outbound'`,
    );
    expect(messages).toHaveLength(0);
  });

  it('refuses a visit milestone without its visit, and a visit on a quote', async () => {
    expect(
      await failed(
        run(workers(), sendWhatsAppMilestone, {
          entityId: E,
          milestone: 'visit_booked',
          subjectKind: 'project',
          subjectId: newId(),
          values: ['x', 'y'],
        }),
      ),
    ).toMatchObject({ code: 'validation_failed' });
    expect(
      await failed(
        run(workers(), sendWhatsAppMilestone, {
          entityId: E,
          milestone: 'quote_sent',
          subjectKind: 'quote',
          subjectId: newId(),
          values: ['x'],
          slotId: newId(),
          visitAt: inIndia('10:00', 2),
          visitWho: `e:${newId()}`,
        }),
      ),
    ).toMatchObject({ code: 'validation_failed' });
  });

  it('reminds a confirmed visit the day before once, through projects.reminders.process alone', async () => {
    await mapMilestone('visit_reminder', await visitTemplate(`j9_reminder_${RUN}`));
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const tomorrow = await confirmedVisit(project, inIndia('15:00', 1));
    const later = await customerWithChat();
    const laterProject = await projectOf(later);
    await confirmedVisit(laterProject, inIndia('15:00', 2));

    const remindAll = async (): Promise<VisitRemindersDto> => {
      let after: VisitRemindersDto['next'] = null;
      const total: VisitRemindersDto = { queued: 0, held: 0, notSent: 0, next: null };
      for (;;) {
        const batch: VisitRemindersDto = await run(workers(), remindVisits, { entityId: E, after });
        total.queued += batch.queued;
        total.held += batch.held;
        total.notSent += batch.notSent;
        if (batch.next === null) return total;
        after = batch.next;
      }
    };
    const firstRun = await remindAll();
    expect(firstRun.queued).toBeGreaterThanOrEqual(1);
    expect(await sendsOf(project.projectId)).toEqual([
      { milestone: 'visit_reminder', outcome: 'queued' },
    ]);
    // The visit two days ahead is not due yet.
    expect(await sendsOf(laterProject.projectId)).toEqual([]);
    // Run again the same day: nothing more for this visit.
    await remindAll();
    expect(await sendsOf(project.projectId)).toEqual([
      { milestone: 'visit_reminder', outcome: 'queued' },
    ]);
    const [message] = await asMigrator(
      (m) => m<{ template_params: unknown }[]>`select m.template_params from whatsapp_messages m
        join whatsapp_milestone_sends s on s.message_id = m.id
       where s.subject_id = ${project.projectId} and s.milestone = 'visit_reminder'`,
    );
    expect(message?.template_params).toEqual(
      visitMilestoneValues({ with: 'Visit Suite Engineer', startsAt: new Date(tomorrow.startsAt) }),
    );

    expect(await failed(run(manager, remindVisits, { entityId: E }))).toMatchObject({
      code: 'forbidden',
      stage: 'guard',
    });
    expect(await failed(run(concierge(), remindVisits, { entityId: E }))).toMatchObject({
      code: 'forbidden',
      stage: 'guard',
    });
    expect(await failed(run(workers([OTHER]), remindVisits, { entityId: E }))).toMatchObject({
      code: 'forbidden',
    });
  });
});

describe('the visit tool and the reminders in another company', () => {
  it('refuses the Concierge acting for another company, and the workers acting for another company', async () => {
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const elsewhere = agentPrincipal('agent:concierge', OTHER);
    expect(
      await failed(
        runBound(elsewhere, undefined, offerVisit, {
          entityId: E,
          threadId: customer.threadId,
          projectId: project.projectId,
        }),
      ),
    ).toMatchObject({ code: 'forbidden' });
    expect(
      await failed(
        runBound(elsewhere, undefined, proposeVisit, {
          entityId: E,
          threadId: customer.threadId,
          offerId: newId(),
        }),
      ),
    ).toMatchObject({ code: 'forbidden' });
    expect(
      await failed(
        runBound(elsewhere, undefined, bindVisitOffer, {
          entityId: E,
          threadId: customer.threadId,
          batchId: newId(),
          actionId: newId(),
        }),
      ),
    ).toMatchObject({ code: 'forbidden' });
    expect(await failed(run(workers([OTHER]), remindVisits, { entityId: E }))).toMatchObject({
      code: 'forbidden',
    });
  });
});

describe('a pick stands only on the offer’s own reply, sent to the customer (the review’s finding 1)', () => {
  it('records a pick of an approved and sent offer as a proposed visit, which only a person confirms', async () => {
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const offers = await offered(customer, 'needs_approval', 'approve');
    const [first, second] = offers;
    if (first === undefined || second === undefined) throw new Error('fewer than two times');
    const slot = await pick(customer, first.id);
    expect(slot).toMatchObject({
      state: 'proposed',
      proposedBy: AGENT_PRINCIPAL_IDS['agent:concierge'],
      startsAt: first.startsAt,
      projectId: project.projectId,
      confirmedAt: null,
    });
    // Nothing is booked, and the customer is told nothing, until a person confirms it.
    expect(await eventsOf(slot.id)).toEqual([]);
    expect(await failed(pick(customer, second.id))).toMatchObject({
      code: 'validation_failed',
      reason: 'visit_offer_taken',
    });
    expect(
      await failed(
        runBound(concierge(), customer.threadId, confirmSlot, { entityId: E, slotId: slot.id }),
      ),
    ).toMatchObject({ code: 'forbidden' });
    const confirmed = await run<ScheduleSlotDto>(manager, confirmSlot, {
      entityId: E,
      slotId: slot.id,
    });
    expect(confirmed).toMatchObject({ state: 'confirmed', confirmedBy: manager.id });
    expect((await eventsOf(slot.id)).map((e) => e.type)).toEqual(['projects.visit.booked']);
  });

  it('in Shadow records the offer and never lets it be picked: no proposed visit', async () => {
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const offers = await offered(customer, 'shadow');
    const [first] = offers;
    if (first === undefined) throw new Error('no time offered');
    // The run's facts hold no open offer, so a customer's "1" asks the tool nothing: no thanks are
    // drafted for a time nobody keeps, and people answer the chat (fu-visits-end).
    const picked = await say(customer, '1 wala theek hai');
    const result = await runWith(customer, picked, answerOf({ pick: 1 }, 'visit_pick', THANKS));
    expect(result).toMatchObject({
      handoff: 'other',
      runs: { reply: { outcome: 'nothing_to_do', actionId: null } },
    });
    // Nor does the tool itself accept it: the draft was never sent.
    expect(await failed(pick(customer, first.id))).toMatchObject({
      code: 'validation_failed',
      reason: 'visit_offer_unsent',
    });
    expect(await slotsOf(project.projectId)).toEqual([]);
  });

  it('refuses a pick when the draft was discarded, edited without the times, failed, or only another message was sent', async () => {
    const cases: [string, (c: Customer) => Promise<OfferRow[]>][] = [
      ['discarded', (c) => offered(c, 'needs_approval', 'reject')],
      [
        'edited without the times',
        (c) => offered(c, 'needs_approval', { edit: 'Our team will call you to fix a time.' }),
      ],
      [
        'failed',
        async (c) => {
          const offers = await offered(c, 'needs_approval', 'approve');
          await asMigrator(
            (m) => m`update whatsapp_messages set status = 'failed'
                      where thread_id = ${c.threadId} and drafted_by_agent_action_id is not null`,
          );
          return offers;
        },
      ],
      [
        'an unrelated message',
        async (c) => {
          const offers = await offered(c, 'needs_approval', 'none');
          await unrelatedMessage(c);
          return offers;
        },
      ],
    ];
    for (const [label, make] of cases) {
      const customer = await customerWithChat();
      const project = await projectOf(customer);
      const [first] = await make(customer);
      if (first === undefined) throw new Error('no time offered');
      expect({ label, refused: await failed(pick(customer, first.id)) }).toMatchObject({
        label,
        refused: { code: 'validation_failed', reason: 'visit_offer_unsent' },
      });
      expect({ label, slots: await slotsOf(project.projectId) }).toEqual({ label, slots: [] });
    }
  });

  it('lets a pick stand when a person edited the draft but kept the times', async () => {
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    await conciergeSetting(REPLY, 'needs_approval');
    const preview = await offered(customer, 'needs_approval', 'none');
    const shown = await asPrincipal(customer.owner, (ctx) =>
      loadConciergeDraft(ctx, { entityId: E, threadId: customer.threadId }),
    );
    await run(customer.owner, editInboxItem, {
      entityId: E,
      itemId: shown.draft?.itemId ?? '',
      changes: { body: `Namaste. ${offerWords(preview)}` },
    });
    const [first] = preview;
    if (first === undefined) throw new Error('no time offered');
    expect(await pick(customer, first.id)).toMatchObject({ state: 'proposed' });
    expect(await slotsOf(project.projectId)).toHaveLength(1);
  });

  it('takes one of two picks of different places made at once (the review’s finding 3)', async () => {
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const [first, second] = await offered(customer, 'needs_approval', 'approve');
    if (first === undefined || second === undefined) throw new Error('fewer than two times');
    const outcomes = await Promise.allSettled([
      pick(customer, first.id),
      pick(customer, second.id),
    ]);
    expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    const refused = outcomes.find((o) => o.status === 'rejected');
    expect(refused?.reason).toMatchObject({
      code: 'validation_failed',
      details: { reason: 'visit_offer_taken' },
    });
    expect(await slotsOf(project.projectId)).toHaveLength(1);
  });

  it('tells the second of two picks the time is taken when the first commits between its reads (fu-visits-race)', async () => {
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const [first, second] = await offered(customer, 'needs_approval', 'approve');
    if (first === undefined || second === undefined) throw new Error('fewer than two times');
    // READ COMMITTED: each statement sees what was committed when it began. If the second pick
    // looks for a picked time before the first commits, and for the projects waiting after it, it
    // finds no pick and then no project. So it must wait for the first before it looks at either.
    const winner = await heldPick(customer, first.id);
    const loser = pickStoppedBeforeProjects(customer, second.id);
    const refused = failed(loser.done);
    try {
      await Promise.race([loser.stopped, waitUntilOneWaitsOn(winner.pid)]);
    } finally {
      await winner.commit();
      loser.goOn();
    }
    expect(await refused).toMatchObject({ code: 'validation_failed', reason: 'visit_offer_taken' });
    expect(await slotsOf(project.projectId)).toEqual([
      expect.objectContaining({ state: 'proposed', starts_at: new Date(first.startsAt) }),
    ]);
  });

  it('tells the second of two picks of the same time that it is taken, not that it clashes (fu-visits-race)', async () => {
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const [first] = await offered(customer, 'needs_approval', 'approve');
    if (first === undefined) throw new Error('no time offered');
    const winner = await heldPick(customer, first.id);
    let refused: Promise<Failure>;
    try {
      refused = failed(pick(customer, first.id));
      await waitUntilOneWaitsOn(winner.pid);
    } finally {
      await winner.commit();
    }
    expect(await refused).toMatchObject({ code: 'validation_failed', reason: 'visit_offer_taken' });
    expect(await slotsOf(project.projectId)).toHaveLength(1);
  });

  it('keeps one visit when two offers for one project are picked at once (fu-visits-race)', async () => {
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const [earlier] = await offered(customer, 'needs_approval', 'approve');
    const [later] = await offered(customer, 'needs_approval', 'approve');
    if (earlier === undefined || later === undefined) throw new Error('no time offered');
    // The second offer is another engineer's, one with an empty diary, so neither engineer's
    // schedule makes one pick wait for the other.
    const free = await createTestUser([{ entityId: E, roleKey: 'field_engineer' }], {
      name: 'Visit Suite Free Engineer',
    });
    await asMigrator(
      (m) => m`update visit_offers set engineer_id = ${free.id} where id = ${later.id}`,
    );
    const winner = await heldPick(customer, earlier.id);
    let refused: Promise<Failure>;
    try {
      refused = failed(pick(customer, later.id));
      // Without the wait the second pick is over at once, and the project has two visits.
      await Promise.race([waitUntilOneWaitsOn(winner.pid), refused]);
    } finally {
      await winner.commit();
    }
    expect(await refused).toMatchObject({ code: 'not_found', reason: 'visit_project_missing' });
    expect(await slotsOf(project.projectId)).toHaveLength(1);
  });

  it('refuses a pick named by an offer of another chat', async () => {
    const customer = await customerWithChat();
    const stranger = await customerWithChat();
    await projectOf(customer);
    const [first] = await offered(customer, 'needs_approval', 'approve');
    if (first === undefined) throw new Error('no time offered');
    expect(
      await failed(
        runBound(concierge(), stranger.threadId, proposeVisit, {
          entityId: E,
          threadId: stranger.threadId,
          offerId: first.id,
        }),
      ),
    ).toMatchObject({ code: 'not_found', reason: 'visit_offer_missing' });
  });
});

describe('a pick and the end of its project at the same moment (fu-visits-end)', () => {
  const end = (project: ProjectFacts) =>
    [
      manager,
      cancelProject,
      { entityId: E, projectId: project.projectId, reason: 'The customer left' },
    ] as const;

  it('the pick first: the end waits for it, and cancels its proposed visit, telling nobody', async () => {
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const [first] = await offered(customer, 'needs_approval', 'approve');
    if (first === undefined) throw new Error('no time offered');
    const met = await meets(await heldPick(customer, first.id), () => run(...end(project)));
    expect(met).toMatchObject({ waited: true, refused: undefined });
    expect(await slotsOf(project.projectId)).toEqual([
      expect.objectContaining({ state: 'cancelled' }),
    ]);
    expect(await eventsOf(met.held.id)).toEqual([]);
  });

  it('the end first: the pick waits for it, and is refused', async () => {
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const [first] = await offered(customer, 'needs_approval', 'approve');
    if (first === undefined) throw new Error('no time offered');
    const met = await meets(await heldCommand(...end(project)), () => pick(customer, first.id));
    expect(met).toMatchObject({ waited: true, refused: 'visit_project_missing' });
    expect(await slotsOf(project.projectId)).toEqual([]);
  });
});

describe('an agent proposes no visit for a step that has one (fu-visits-end)', () => {
  const VISIT = ORCHESTRATOR_ACTION_TYPES.visit;
  // One engineer for every visit made here, each on a day of its own past the days the finder
  // offers: the finder answers at most 50 times, so many idle engineers would leave it one start.
  let free: string;
  let day = 20;
  beforeAll(async () => {
    free = (
      await createTestUser([{ entityId: E, roleKey: 'field_engineer' }], {
        name: 'Visit Suite Suggested Engineer',
      })
    ).id;
  });

  async function orchestratorSetting(autonomy: 'needs_approval' | 'automatic'): Promise<void> {
    const id = newId();
    madeConfigs.push(id);
    await asMigrator(async (m) => {
      await m`delete from agent_configs where agent = 'agent:orchestrator' and entity_id = ${E}
               and action_type = ${VISIT}`;
      await m`insert into agent_configs (id, agent, action_type, entity_id, autonomy, created_by)
              values (${id}, 'agent:orchestrator', ${VISIT}, ${E}, ${autonomy}, ${exec.id})`;
    });
  }

  /** The Orchestrator's visit for the project's step, at a time its engineer is free. */
  async function suggested(
    project: ProjectFacts,
    autonomy: 'needs_approval' | 'automatic' = 'needs_approval',
  ): Promise<AgentRunDto> {
    await orchestratorSetting(autonomy);
    day += 1;
    return run<AgentRunDto>(agentPrincipal('agent:orchestrator', E), recordAgentRun, {
      entityId: E,
      agent: 'agent:orchestrator',
      purpose: 'project_orchestration',
      actionType: VISIT,
      model: null,
      tokensIn: 0,
      tokensOut: 0,
      costPaise: 0,
      durationMs: 10,
      ended: 'completed',
      proposal: {
        input: {
          entityId: E,
          projectId: project.projectId,
          milestoneId: project.stepId,
          engineerId: free,
          startsAt: inIndia('10:00', day),
          endsAt: inIndia('11:00', day),
        },
        subjectType: 'project',
        subjectId: project.projectId,
        assigneeId: manager.id,
      },
    });
  }

  /** A customer who was sent times for their project, and the Orchestrator's suggestion for it. */
  async function both() {
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const [offer] = await offered(customer, 'needs_approval', 'approve');
    if (offer === undefined) throw new Error('no time offered');
    const itemId = (await suggested(project)).inboxItemId;
    if (itemId === null) throw new Error('nothing was filed');
    return { customer, project, offer, itemId };
  }
  const approval = (itemId: string) =>
    [manager, approveInboxItem, { entityId: E, itemId }] as const;

  async function itemState(itemId: string): Promise<string | undefined> {
    const [row] = await asMigrator(
      (m) => m<{ state: string }[]>`select state from inbox_items where id = ${itemId}`,
    );
    return row?.state;
  }

  it('refuses the approval of a suggestion once the customer picked a time, as it is or edited', async () => {
    const { customer, project, offer, itemId } = await both();
    const picked = await pick(customer, offer.id);
    const taken = { code: 'conflict', reason: 'slot_step_has_visit' };
    expect(await failed(run(...approval(itemId)))).toMatchObject(taken);
    expect(
      await failed(
        run(manager, editInboxItem, {
          entityId: E,
          itemId,
          changes: { startsAt: inIndia('12:00', day), endsAt: inIndia('13:00', day) },
        }),
      ),
    ).toMatchObject(taken);
    expect(await slotsOf(project.projectId)).toHaveLength(1);
    // The suggestion still waits for the person, who turns it down.
    expect(await itemState(itemId)).toBe('open');
    await run(manager, rejectInboxItem, { entityId: E, itemId });
    // Once the customer's visit is called off, a new suggestion is approved.
    await run(manager, cancelSlot, { entityId: E, slotId: picked.id, reason: 'Customer away' });
    const again = (await suggested(project)).inboxItemId;
    await run(...approval(again ?? ''));
    expect(await slotsOf(project.projectId)).toHaveLength(2);
  });

  /** The Orchestrator's record on visits in the company since `since`, as the promotion rule counts it. */
  const recordSince = async (since: Date) => {
    const [row] = await asPrincipal(exec, (ctx) =>
      promotionDecisions(ctx.tx, {
        entityIds: [E],
        since,
        until: new Date(Date.now() + 60_000),
        agent: 'agent:orchestrator',
        actionType: VISIT,
      }),
    );
    return { decided: row?.decided ?? 0, rejected: row?.rejected ?? 0 };
  };
  const overtakenOf = async (itemId: string) => {
    const [row] = await asMigrator(
      (m) => m<{ overtaken_by: string | null }[]>`
        select a.overtaken_by from agent_actions a
          join inbox_items i on i.agent_action_id = a.id where i.id = ${itemId}`,
    );
    return row?.overtaken_by;
  };

  it('leaves a suggestion out of the agent’s record when the step had a visit before its rejection', async () => {
    const { customer, offer, itemId } = await both();
    await pick(customer, offer.id);
    const since = new Date();
    await run(manager, rejectInboxItem, { entityId: E, itemId });
    expect(await overtakenOf(itemId)).toBe('step_visit');
    expect(await recordSince(since)).toEqual({ decided: 0, rejected: 0 });
  });

  it('leaves it out when the project ended before its rejection', async () => {
    const project = await projectOf(await customerWithChat());
    const itemId = (await suggested(project)).inboxItemId ?? '';
    await run(manager, cancelProject, {
      entityId: E,
      projectId: project.projectId,
      reason: 'The customer left',
    });
    expect(await failed(run(...approval(itemId)))).toMatchObject({
      reason: 'slot_project_not_active',
    });
    const since = new Date();
    await run(manager, rejectInboxItem, { entityId: E, itemId });
    expect(await overtakenOf(itemId)).toBe('project_end');
    expect(await recordSince(since)).toEqual({ decided: 0, rejected: 0 });
  });

  it('counts an ordinary rejection, and one on a project only on hold', async () => {
    const since = new Date();
    const project = await projectOf(await customerWithChat());
    const first = (await suggested(project)).inboxItemId ?? '';
    await run(manager, rejectInboxItem, { entityId: E, itemId: first });
    expect(await overtakenOf(first)).toBeNull();
    const second = (await suggested(project)).inboxItemId ?? '';
    await run(manager, holdProject, {
      entityId: E,
      projectId: project.projectId,
      reason: 'The customer is away',
    });
    expect(await failed(run(...approval(second)))).toMatchObject({
      reason: 'slot_project_on_hold',
    });
    await run(manager, rejectInboxItem, { entityId: E, itemId: second });
    expect(await overtakenOf(second)).toBeNull();
    expect(await recordSince(since)).toEqual({ decided: 2, rejected: 2 });
  });

  it('refuses the customer’s pick once the suggestion was approved', async () => {
    const { customer, project, offer, itemId } = await both();
    await run(...approval(itemId));
    expect(await failed(pick(customer, offer.id))).toMatchObject({
      code: 'not_found',
      reason: 'visit_project_missing',
    });
    expect(await slotsOf(project.projectId)).toHaveLength(1);
  });

  it('keeps one visit when the pick and the approval meet, the pick first', async () => {
    const { customer, project, offer, itemId } = await both();
    const met = await meets(await heldPick(customer, offer.id), () => run(...approval(itemId)));
    expect(met).toMatchObject({ waited: true, refused: 'slot_step_has_visit' });
    expect(await slotsOf(project.projectId)).toHaveLength(1);
  });

  it('keeps one visit when the pick and the approval meet, the approval first', async () => {
    const { customer, project, offer, itemId } = await both();
    const met = await meets(await heldCommand(...approval(itemId)), () => pick(customer, offer.id));
    expect(met).toMatchObject({ waited: true, refused: 'visit_project_missing' });
    expect(await slotsOf(project.projectId)).toHaveLength(1);
  });

  it('refuses the agent’s own proposal under Automatic, and files it with the reason', async () => {
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    expect((await suggested(project, 'automatic')).outcome).toBe('acted');
    const second = await suggested(project, 'automatic');
    expect(second.outcome).toBe('proposed');
    const [action] = await asMigrator(
      (m) => m<{ refusal_reason: string | null }[]>`
        select refusal_reason from agent_actions where id = ${second.actionId}`,
    );
    expect(action?.refusal_reason).toBe('slot_step_has_visit');
    expect(await slotsOf(project.projectId)).toHaveLength(1);
  });

  it('lets a person book a second visit for a step, proposed or in one save', async () => {
    const { customer, project, offer } = await both();
    await pick(customer, offer.id);
    const visit = (onDay: number) => ({
      entityId: E,
      projectId: project.projectId,
      milestoneId: project.stepId,
      engineerId: free,
      startsAt: inIndia('10:00', onDay),
      endsAt: inIndia('11:00', onDay),
    });
    expect(await run<ScheduleSlotDto>(manager, proposeSlot, visit(15))).toMatchObject({
      state: 'proposed',
    });
    expect(await run<ScheduleSlotDto>(manager, bookVisit, visit(16))).toMatchObject({
      state: 'confirmed',
    });
    expect(await slotsOf(project.projectId)).toHaveLength(3);
  });
});

describe('a Concierge run with the visit tool, on the agent’s own path', () => {
  it('offers times in its reply, and records the customer’s pick of the sent offer as a proposed visit', async () => {
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const offers = await offered(customer, 'needs_approval', 'approve');
    const picked = await say(customer, '2 wala time theek hai');
    const result = await runWith(customer, picked, answerOf({ pick: 2 }, 'visit_pick', THANKS));
    expect(result.handoff).toBeUndefined();
    const slots = await asMigrator(
      (m) => m<{ state: string; proposed_by: string; starts_at: Date }[]>`
        select state, proposed_by::text as proposed_by, starts_at from schedule_slots
         where project_id = ${project.projectId}`,
    );
    expect(slots).toEqual([
      {
        state: 'proposed',
        proposed_by: AGENT_PRINCIPAL_IDS['agent:concierge'],
        starts_at: new Date(offers[1]?.startsAt ?? ''),
      },
    ]);
  });

  /** The chat as it stands: who answers it, and the draft reply waiting for a person, if any. */
  async function chatNow(customer: Customer) {
    const [thread] = await asMigrator(
      (m) => m<{ handled_by: string }[]>`
        select handled_by from whatsapp_threads where id = ${customer.threadId}`,
    );
    const { draft } = await asPrincipal(customer.owner, (ctx) =>
      loadConciergeDraft(ctx, { entityId: E, threadId: customer.threadId }),
    );
    return { handledBy: thread?.handled_by, draft: draft?.body ?? null };
  }
  const WITH_PEOPLE = { handledBy: 'people', draft: null };

  /** The replies recorded for the customer, by the state of the agent's action. */
  async function repliesAbout(customer: Customer): Promise<number> {
    const [row] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from agent_actions
         where agent = 'agent:concierge' and action_type = ${REPLY}
           and input_json->>'accountId' = ${customer.accountId}`,
    );
    return row?.n ?? 0;
  }

  const REFUSED_PICKS: readonly {
    name: string;
    reason: string;
    /** What happened between the run's look at the chat and the pick. */
    meanwhile: (customer: Customer, project: ProjectFacts, offer: OfferRow) => Promise<unknown>;
    visits?: number;
  }[] = [
    {
      name: 'another time of the offer was picked',
      reason: 'visit_offer_taken',
      meanwhile: async (customer) => {
        const [, second] = await offerOf(customer);
        return pick(customer, second?.id ?? '');
      },
      visits: 1,
    },
    {
      name: 'a person proposed a visit for the step',
      reason: 'visit_project_missing',
      meanwhile: (_customer, project) =>
        run(manager, proposeSlot, {
          entityId: E,
          projectId: project.projectId,
          milestoneId: project.stepId,
          engineerId: engineer.id,
          startsAt: inIndia('09:30', 9),
          endsAt: inIndia('10:30', 9),
        }),
      visits: 1,
    },
    {
      name: 'the project was cancelled',
      reason: 'visit_project_missing',
      meanwhile: (_customer, project) =>
        run(manager, cancelProject, {
          entityId: E,
          projectId: project.projectId,
          reason: 'The customer left',
        }),
    },
    {
      name: 'the engineer was booked elsewhere at that time',
      reason: 'schedule_conflict',
      meanwhile: async (_customer, _project, offer) => {
        const elsewhere = await projectOf(await customerWithChat());
        const [row] = await asMigrator(
          (m) => m<{ engineer_id: string }[]>`
            select engineer_id::text as engineer_id from visit_offers where id = ${offer.id}`,
        );
        return run(manager, bookVisit, {
          entityId: E,
          projectId: elsewhere.projectId,
          milestoneId: elsewhere.stepId,
          engineerId: row?.engineer_id,
          startsAt: offer.startsAt,
          endsAt: new Date(Date.parse(offer.startsAt) + 3_600_000).toISOString(),
        });
      },
    },
    {
      name: 'the message with the times failed to reach the customer',
      reason: 'visit_offer_unsent',
      meanwhile: (customer) =>
        asMigrator(
          (m) => m`update whatsapp_messages set status = 'failed'
                    where thread_id = ${customer.threadId} and drafted_by_agent_action_id is not null`,
        ),
    },
    {
      name: 'the offer lapsed',
      reason: 'visit_offer_lapsed',
      meanwhile: (_customer, _project, offer) =>
        asMigrator((m) =>
          m.begin(async (tx) => {
            await tx`set local session_replication_role = replica`;
            await tx`update visit_offers set created_at = now() - interval '9 days',
                            expires_at = now() - interval '1 hour' where id = ${offer.id}`;
          }),
        ),
    },
  ];

  it.each(REFUSED_PICKS)(
    'records no reply and hands the chat to people when $name',
    async ({ reason, meanwhile, visits }) => {
      const customer = await customerWithChat();
      const project = await projectOf(customer);
      const [first] = await offered(customer, 'needs_approval', 'approve');
      if (first === undefined) throw new Error('no time offered');
      const before = await repliesAbout(customer);
      const picked = await say(customer, '1');
      const logger = memoryLogger();
      const refused = await runWith(customer, picked, answerOf({ pick: 1 }, 'visit_pick', THANKS), {
        logger,
        meanwhile: () => meanwhile(customer, project, first),
      });
      expect(logger.entries).toContainEqual(
        expect.objectContaining({
          event: 'agent.concierge_visit_refused',
          fields: expect.objectContaining({ ask: 'pick', reason }) as unknown,
        }),
      );
      expect(refused).toMatchObject({
        outcome: 'ran',
        handoff: 'other',
        runs: { reply: { outcome: 'nothing_to_do', actionId: null, inboxItemId: null } },
      });
      expect(await chatNow(customer)).toEqual(WITH_PEOPLE);
      expect(await repliesAbout(customer)).toBe(before);
      expect(await slotsOf(project.projectId)).toHaveLength(visits ?? 0);
    },
  );

  /** The offer's time passed for good, as when the customer answers days later. */
  const lapse = (offer: OfferRow | undefined) =>
    asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update visit_offers set created_at = now() - interval '9 days',
                        expires_at = now() - interval '1 hour'
                  where batch_id = (select batch_id from visit_offers where id = ${offer?.id ?? null})`;
      }),
    );

  const CLOSED = [
    { name: 'the offer lapsed', close: (_c: Customer, [first]: OfferRow[]) => lapse(first) },
    {
      name: 'a time of it was picked',
      close: (customer: Customer, [, second]: OfferRow[]) => pick(customer, second?.id ?? ''),
      visits: 1,
    },
  ];
  const THANKS_WORDS = [
    { form: 'visit_pick', text: THANKS },
    { form: 'greeting', text: 'Thank you for choosing a time. Our team will see you then.' },
    { form: 'greeting', text: 'Thank you, we have noted the time you picked.' },
  ];

  it.each(CLOSED.flatMap((c) => THANKS_WORDS.map((w) => ({ ...c, ...w }))))(
    'records no reply and hands the chat to people when $name before the message, "$text" as $form',
    async ({ close, visits, form, text }) => {
      const customer = await customerWithChat();
      const project = await projectOf(customer);
      const offers = await offered(customer, 'needs_approval', 'approve');
      await close(customer, offers);
      const before = await repliesAbout(customer);
      const picked = await say(customer, '1');
      const refused = await runWith(customer, picked, answerOf({ pick: 1 }, form, text));
      expect(refused).toMatchObject({
        outcome: 'ran',
        handoff: 'other',
        runs: { reply: { outcome: 'nothing_to_do', actionId: null } },
      });
      expect(await chatNow(customer)).toEqual(WITH_PEOPLE);
      expect(await repliesAbout(customer)).toBe(before);
      expect(await slotsOf(project.projectId)).toHaveLength(visits ?? 0);
    },
  );

  /** The visit tool's pick as the run makes it, with its own key, and nothing after it. */
  const toolPick = (customer: Customer, eventId: string, offerId: string) =>
    executeCommand(
      concierge(),
      { entityIds: [E], agentThreadId: customer.threadId },
      proposeVisit,
      { entityId: E, threadId: customer.threadId, offerId },
      { idempotencyKey: conciergeVisitKey(eventId) },
    );

  it.each([
    { name: 'refused', kept: false },
    { name: 'kept', kept: true },
  ])(
    'hands the chat over on the second delivery when the first stopped after the tool, the pick $name',
    async ({ kept }) => {
      const customer = await customerWithChat();
      const project = await projectOf(customer);
      const [first] = await offered(customer, 'needs_approval', 'approve');
      if (first === undefined) throw new Error('no time offered');
      const picked = await say(customer, '1');
      const eventId = newId();
      if (!kept) await lapse(first);
      const tool = failed(toolPick(customer, eventId, first.id));
      expect((await tool).reason).toBe(kept ? undefined : 'visit_offer_lapsed');
      const before = await repliesAbout(customer);
      const again = await runWith(customer, picked, answerOf({ pick: 1 }, 'visit_pick', THANKS), {
        eventId,
      });
      expect(again).toMatchObject({
        handoff: 'other',
        runs: { reply: { outcome: 'nothing_to_do', actionId: null } },
      });
      expect(await chatNow(customer)).toEqual(WITH_PEOPLE);
      expect(await repliesAbout(customer)).toBe(before);
      // A pick that stood still waits on the board for a person, once.
      expect((await slotsOf(project.projectId)).map((s) => s.state)).toEqual(
        kept ? ['proposed'] : [],
      );
    },
  );

  it('leaves the chat with the assistant when the first delivery kept the pick and recorded its thanks', async () => {
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const [first] = await offered(customer, 'needs_approval', 'approve');
    const picked = await say(customer, '1');
    const eventId = newId();
    await toolPick(customer, eventId, first?.id ?? '');
    const recorded = await runAgentStep(
      {
        agent: 'agent:concierge',
        entityId: E,
        eventId,
        purpose: CONCIERGE_PURPOSE,
        actionType: REPLY,
        threadId: customer.threadId,
        decide: () =>
          Promise.resolve({
            input: {
              entityId: E,
              threadId: customer.threadId,
              accountId: customer.accountId,
              body: THANKS,
            },
            subjectType: 'account' as const,
            subjectId: customer.accountId,
            assigneeId: customer.owner.id,
          }),
        ceilings: conciergeCeilings(E),
      },
      {
        provider: createAiProvider({
          claude: fakeModelTransport([]),
          voyage: undefined,
          keyValue: memoryKeyValue(),
          logger: memoryLogger(),
        }),
      },
    );
    const again = await runWith(customer, picked, answerOf({ pick: 1 }, 'visit_pick', THANKS), {
      eventId,
    });
    expect(again.handoff).toBeUndefined();
    expect(again.runs.reply).toEqual(recorded);
    expect(await chatNow(customer)).toEqual({ handledBy: 'assistant', draft: THANKS });
    expect(await slotsOf(project.projectId)).toHaveLength(1);
  });

  it('records no reply and hands the chat to people when there is no free time to offer', async () => {
    const customer = await customerWithChat();
    await projectOf(customer);
    await conciergeSetting(REPLY, 'needs_approval');
    const away = newId();
    // Every engineer of the company is away for as long as the finder looks.
    await asMigrator(
      (
        m,
      ) => m`insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind, note, created_by)
        select app.uuid_v7(), ${E}, r.user_id, now() - interval '1 day', now() + interval '80 days',
               'other', ${away}, ${manager.id}
          from (select distinct uer.user_id from user_entity_roles uer
                  join roles on roles.id = uer.role_id
                 where uer.entity_id = ${E} and roles.key = 'field_engineer') r`,
    );
    try {
      const asked = await say(customer, 'Can your engineer come to see the field?');
      const result = await runWith(customer, asked, answerOf({ offer: 'P1' }));
      expect(await offerOf(customer)).toEqual([]);
      expect(result).toMatchObject({
        handoff: 'other',
        runs: { reply: { outcome: 'nothing_to_do', actionId: null } },
      });
      expect(await chatNow(customer)).toEqual(WITH_PEOPLE);
      expect(await repliesAbout(customer)).toBe(0);
    } finally {
      await asMigrator((m) => m`delete from unavailability where note = ${away}`);
    }
  });

  it('records no reply for a refused pick whose words the filter refused as well', async () => {
    const customer = await customerWithChat();
    await projectOf(customer);
    const [first] = await offered(customer, 'needs_approval', 'approve');
    const picked = await say(customer, '1');
    const refused = await runWith(
      customer,
      picked,
      answerOf({ pick: 1 }, 'visit_pick', 'Thank you. Your pump is free.'),
      { meanwhile: () => pick(customer, first?.id ?? '') },
    );
    expect(refused).toMatchObject({
      handoff: 'other',
      runs: { reply: { outcome: 'nothing_to_do', actionId: null } },
    });
    expect(await chatNow(customer)).toEqual(WITH_PEOPLE);
  });

  it('records no reply and hands the chat to people when the words of the offer fail the check', async () => {
    const customer = await customerWithChat();
    await projectOf(customer);
    await conciergeSetting(REPLY, 'needs_approval');
    const asked = await say(customer, 'Can your engineer come to see the field?');
    const result = await runWith(customer, asked, answerOf({ offer: 'P1' }), {
      offerWords: () => 'Our engineer can visit. '.repeat(400),
    });
    expect(result).toMatchObject({
      handoff: 'other',
      runs: { reply: { outcome: 'nothing_to_do', actionId: null } },
    });
    expect(await chatNow(customer)).toEqual(WITH_PEOPLE);
    expect(await repliesAbout(customer)).toBe(0);
  });

  it('hands the chat to people when the visit tool itself fails', async () => {
    const customer = await customerWithChat();
    await projectOf(customer);
    await conciergeSetting(REPLY, 'needs_approval');
    const asked = await say(customer, 'Can your engineer come to see the field?');
    const result = await runWith(customer, asked, answerOf({ offer: 'P1' }), {
      offerWords: () => {
        throw new Error('the words could not be made');
      },
    });
    expect(result).toMatchObject({
      handoff: 'other',
      runs: { reply: { outcome: 'failed', actionId: null } },
    });
    expect(await chatNow(customer)).toEqual(WITH_PEOPLE);
  });

  it.each([
    ['with the answer the first one kept', true],
    ['with a new answer', false],
  ])(
    'hands the chat over on the second delivery when the first stopped before it did, %s',
    async (_name, sameStore) => {
      const customer = await customerWithChat();
      const project = await projectOf(customer);
      const [first] = await offered(customer, 'needs_approval', 'approve');
      if (first === undefined) throw new Error('no time offered');
      const before = await repliesAbout(customer);
      const picked = await say(customer, '1');
      const eventId = newId();
      const keyValue = memoryKeyValue();
      const thanks = answerOf({ pick: 1 }, 'visit_pick', THANKS);
      let blocking = '';
      await expect(
        runWith(customer, picked, thanks, {
          eventId,
          keyValue,
          stopsAtHandOff: true,
          meanwhile: async () => {
            const slot = await run<ScheduleSlotDto>(manager, proposeSlot, {
              entityId: E,
              projectId: project.projectId,
              milestoneId: project.stepId,
              engineerId: engineer.id,
              startsAt: inIndia('09:30', 11),
              endsAt: inIndia('10:30', 11),
            });
            blocking = slot.id;
          },
        }),
      ).rejects.toThrow('the delivery stopped');
      expect((await chatNow(customer)).handledBy).toBe('assistant');
      // Meanwhile the visit in the way is called off: the pick would go through now, but the
      // customer has no reply about it, so nothing is picked and people answer.
      await run(manager, cancelSlot, {
        entityId: E,
        slotId: blocking,
        reason: 'Booked by mistake',
      });
      const again = await runWith(customer, picked, thanks, {
        eventId,
        ...(sameStore ? { keyValue } : {}),
      });
      expect(again).toMatchObject({
        outcome: 'ran',
        handoff: 'other',
        runs: { reply: { outcome: 'nothing_to_do', actionId: null } },
      });
      expect(await chatNow(customer)).toEqual(WITH_PEOPLE);
      expect(await repliesAbout(customer)).toBe(before);
      expect((await slotsOf(project.projectId)).map((r) => r.state)).toEqual(['cancelled']);
      // A third finds the chat with people and does nothing.
      expect(await runWith(customer, picked, thanks, { eventId })).toMatchObject({
        outcome: 'skipped',
      });
    },
  );

  it('hands the chat over when only the reply was recorded before the first delivery stopped', async () => {
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const [first] = await offered(customer, 'needs_approval', 'approve');
    if (first === undefined) throw new Error('no time offered');
    const picked = await say(customer, '1');
    const eventId = newId();
    // The first delivery's pick was refused: no reply, and it stopped before its next step.
    await runAgentStep(
      {
        agent: 'agent:concierge',
        entityId: E,
        eventId,
        purpose: CONCIERGE_PURPOSE,
        actionType: REPLY,
        threadId: customer.threadId,
        decide: () => Promise.resolve(null),
        ceilings: conciergeCeilings(E),
      },
      {
        provider: createAiProvider({
          claude: fakeModelTransport([]),
          voyage: undefined,
          keyValue: memoryKeyValue(),
          logger: memoryLogger(),
        }),
      },
    );
    const again = await runWith(customer, picked, answerOf({ pick: 1 }, 'visit_pick', THANKS), {
      eventId,
    });
    expect(again.handoff).toBe('other');
    expect(await chatNow(customer)).toEqual(WITH_PEOPLE);
    // The pick is not tried anew: nobody told the customer it was refused.
    expect(await slotsOf(project.projectId)).toEqual([]);
  });

  it('keeps one visit and its reply when a delivered pick is delivered again', async () => {
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    await offered(customer, 'needs_approval', 'approve');
    const picked = await say(customer, '1');
    const eventId = newId();
    const thanks = answerOf({ pick: 1 }, 'visit_pick', THANKS);
    const once = await runWith(customer, picked, thanks, { eventId });
    const twice = await runWith(customer, picked, thanks, { eventId });
    expect(once.handoff).toBeUndefined();
    expect(twice.handoff).toBeUndefined();
    expect(twice.runs.reply).toEqual(once.runs.reply);
    expect(await chatNow(customer)).toEqual({ handledBy: 'assistant', draft: THANKS });
    expect(await slotsOf(project.projectId)).toHaveLength(1);
  });
});

describe('a reply about a visit of a project that has ended (fu-visits-end)', () => {
  const end = (project: ProjectFacts) =>
    [
      manager,
      cancelProject,
      { entityId: E, projectId: project.projectId, reason: 'The customer left' },
    ] as const;
  const ENDED = { code: 'conflict', reason: 'visit_reply_project_ended' };

  /** The draft waiting for the lead's owner, as the chat and the Agent Inbox show it. */
  async function waiting(customer: Customer) {
    const { draft } = await asPrincipal(customer.owner, (ctx) =>
      loadConciergeDraft(ctx, { entityId: E, threadId: customer.threadId }),
    );
    if (draft === null) throw new Error('no draft waits');
    const { items } = await asPrincipal(customer.owner, (ctx) => listInbox(ctx, { limit: 50 }));
    const card = items.find((i) => i.id === draft.itemId);
    return { ...draft, inChat: draft.visitEnded, onCard: card?.visitEnded };
  }
  /** The messages of the assistant's drafts on the chat that were given to the sender. */
  async function sentDrafts(customer: Customer): Promise<number> {
    const [row] = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from whatsapp_messages
        where thread_id = ${customer.threadId} and drafted_by_agent_action_id is not null`,
    );
    return row?.n ?? 0;
  }

  /** The offer's times, or the thanks for a pick of them, waiting for the lead's owner. */
  async function drafted(kind: 'offer' | 'thanks') {
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    await offered(customer, 'needs_approval', kind === 'offer' ? 'none' : 'approve');
    if (kind === 'thanks') {
      const picked = await say(customer, '1');
      await runWith(customer, picked, answerOf({ pick: 1 }, 'visit_pick', THANKS));
    }
    const draft = await waiting(customer);
    expect(draft).toMatchObject({ inChat: false, onCard: false });
    return { customer, project, draft, sent: await sentDrafts(customer) };
  }

  it.each(['offer', 'thanks'] as const)(
    'refuses the %s as drafted and edited, says so on the card, and lets it be set aside',
    async (kind) => {
      const { customer, project, draft, sent } = await drafted(kind);
      await run(...end(project));
      expect(await waiting(customer)).toMatchObject({ inChat: true, onCard: true });
      const item = { entityId: E, itemId: draft.itemId };
      expect(await failed(run(customer.owner, approveInboxItem, item))).toMatchObject(ENDED);
      expect(
        await failed(
          run(customer.owner, editInboxItem, { ...item, changes: { body: 'See you soon.' } }),
        ),
      ).toMatchObject(ENDED);
      expect(await sentDrafts(customer)).toBe(sent);
      await run(customer.owner, rejectInboxItem, item);
    },
  );

  it.each(['offer', 'thanks'] as const)(
    'the end first: the approval of the %s waits for it, and nothing is sent',
    async (kind) => {
      const { customer, project, draft, sent } = await drafted(kind);
      const met = await meets(await heldCommand(...end(project)), () =>
        run(customer.owner, approveInboxItem, { entityId: E, itemId: draft.itemId }),
      );
      expect(met).toMatchObject({ waited: true, refused: ENDED.reason });
      expect(await sentDrafts(customer)).toBe(sent);
    },
  );

  it('the approval first: the end waits for it, and the times are sent', async () => {
    const { customer, project, draft, sent } = await drafted('offer');
    const held = await heldCommand(customer.owner, approveInboxItem, {
      entityId: E,
      itemId: draft.itemId,
    });
    expect(await meets(held, () => run(...end(project)))).toMatchObject({
      waited: true,
      refused: undefined,
    });
    expect(await sentDrafts(customer)).toBe(sent + 1);
  });

  it('sends a reply about anything else to that customer, and one about a project on hold', async () => {
    const { customer, project, draft, sent } = await drafted('offer');
    await run(manager, holdProject, {
      entityId: E,
      projectId: project.projectId,
      reason: 'The customer is away',
    });
    await run(customer.owner, approveInboxItem, { entityId: E, itemId: draft.itemId });
    expect(await sentDrafts(customer)).toBe(sent + 1);
    await run(...end(project));
    const asked = await say(customer, 'Hello');
    await runWith(customer, asked, answerOf(null));
    const greeting = await waiting(customer);
    expect(greeting).toMatchObject({ inChat: false, onCard: false });
    await run(customer.owner, approveInboxItem, { entityId: E, itemId: greeting.itemId });
    expect(await sentDrafts(customer)).toBe(sent + 2);
  });
});

describe('the visit offers in the conversation', () => {
  it('shows the chat’s offers and the pick to whoever reads the chat, and nothing in another company', async () => {
    const customer = await customerWithChat();
    await projectOf(customer);
    const offers = await offered(customer, 'needs_approval', 'approve');
    const [first] = offers;
    if (first === undefined) throw new Error('no time offered');
    const slot = await pick(customer, first.id);
    const read = (who: Principal, entityId = E) =>
      asPrincipal(who, (ctx) =>
        listThreadVisitOffers(ctx, { entityId, threadId: customer.threadId }),
      );
    const seen = await read(exec);
    expect(seen.offers).toHaveLength(offers.length);
    expect(seen.offers.find((o) => o.id === first.id)).toMatchObject({
      position: 1,
      slotId: slot.id,
      slotState: 'proposed',
    });
    expect((await read(customer.owner)).offers).toHaveLength(offers.length);
    expect((await read(otherManager, OTHER)).offers).toEqual([]);
    expect(await failed(read(otherManager))).toMatchObject({ code: 'forbidden' });
  });
});

describe('the conversation says whether the offer reached the customer (the re-check’s N2)', () => {
  it('marks the reply sent once a person sent it, and not sent in Shadow or when discarded', async () => {
    const read = (customer: Customer) =>
      asPrincipal(exec, (ctx) =>
        listThreadVisitOffers(ctx, { entityId: E, threadId: customer.threadId }),
      );
    const cases = [
      ['sent', 'needs_approval', 'approve', true],
      ['shadow', 'shadow', 'approve', false],
      ['discarded', 'needs_approval', 'reject', false],
    ] as const;
    for (const [label, autonomy, decision, sent] of cases) {
      const customer = await customerWithChat();
      await projectOf(customer);
      await offered(customer, autonomy, decision);
      const seen = await read(customer);
      expect({ label, sent: seen.offers.map((o) => o.replySent) }).toEqual({
        label,
        sent: seen.offers.map(() => sent),
      });
    }
  });
});
