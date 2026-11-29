import {
  AGENT_PRINCIPAL_IDS,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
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
  tierId,
  whatsappChannel,
  whatsappCustomer,
  type WhatsAppChannelFixture,
  type WhatsAppCustomerFixture,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runConcierge } from '../../src/ai/concierge/run-concierge';
import { createAiProvider } from '../../src/ai/provider';
import { agentPrincipal } from '../../src/ai/runtime';
import { fakeModelTransport, fakeReply } from '../../src/ai/transport';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { failureOf, runCommand } from '../../src/command/run-command';
import {
  sendWhatsAppMilestone,
  setWhatsAppMilestone,
} from '../../src/commands/messaging/milestones';
import {
  recordInboundWhatsApp,
  recordWhatsAppHandOff,
  recordWhatsAppTemplateStatus,
} from '../../src/commands/messaging/platform';
import { registerWhatsAppTemplate } from '../../src/commands/messaging/templates';
import { draftProject } from '../../src/commands/projects/create-project';
import { confirmSlot, moveSlot, proposeSlot } from '../../src/commands/projects/schedule-slots';
import { bookVisit } from '../../src/commands/projects/visit-book';
import { offerVisit } from '../../src/commands/projects/visit-offer';
import { proposeVisit } from '../../src/commands/projects/visit-propose';
import { remindVisits } from '../../src/commands/projects/visit-remind';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { memoryKeyValue } from '../../src/ports/key-value';
import { memoryLogger } from '../../src/ports/logger';
import { addDays, istDay } from '../../src/projects/schedule';
import { visitMilestoneValues } from '../../src/projects/visits';
import { readMilestoneSubject } from '../../src/queries/messaging/milestones';
import { listThreadVisitOffers } from '../../src/queries/projects/visit-offers';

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
const RUN = newId().slice(-8);
const madeConfigs: string[] = [];

let manager: Principal;
let otherManager: Principal;
let exec: Principal;
let engineer: Principal;
let channel: WhatsAppChannelFixture;

const workers = (entityIds: number[] = [E]): Principal => ({
  ...principalFor('system:workers', entityIds),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
  kind: 'system',
});
const concierge = (): Principal => agentPrincipal('agent:concierge', E);

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ) as Promise<T>;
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
        values (${quote}, ${E}, ${`SS/Q/2097-98/${quote.slice(-4)}`}, '2097-98', ${lead}, ${customer.accountId},
                ${site}, ${tierId('dealer')}, ${PRICE_LIST}, 'none', '08', 'intra',
                now() + interval '15 days', 0, 0, 0, 0, 0, 0, 0, ${owner})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, account_type,
                 site_id, tier_id, price_list_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst,
                 igst, tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${E}, ${`SS/SO/2097-98/${order.slice(-4)}`}, '2097-98', ${quote}, ${lead},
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

/** A person's message on the chat, as the reply carrying the offer is once a person sends it. */
async function personSends(customer: Customer): Promise<void> {
  await asMigrator(
    (
      m,
    ) => m`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, body_masked, status, sent_by, created_at)
             values (${newId()}, ${E}, ${customer.threadId}, 'outbound', 'text', 'the times offered',
                     'queued', ${customer.owner.id}, now())`,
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
    }
  });

  it('records a pick of an offer a person sent as a proposed visit by the Concierge, which only a person confirms', async () => {
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const made = await runBound<VisitOffersDto>(concierge(), customer.threadId, offerVisit, {
      entityId: E,
      threadId: customer.threadId,
      projectId: project.projectId,
    });
    const chosen = made.offers[0];
    if (chosen === undefined) throw new Error('no time offered');
    const pick = { entityId: E, threadId: customer.threadId, offerId: chosen.id };

    // The customer never saw the offer: no person sent it.
    expect(
      await failed(runBound(concierge(), customer.threadId, proposeVisit, pick)),
    ).toMatchObject({ code: 'validation_failed', reason: 'visit_offer_unsent' });

    await personSends(customer);
    const slot = await runBound<ScheduleSlotDto>(
      concierge(),
      customer.threadId,
      proposeVisit,
      pick,
    );
    expect(slot).toMatchObject({
      state: 'proposed',
      proposedBy: AGENT_PRINCIPAL_IDS['agent:concierge'],
      engineerId: chosen.engineerId,
      startsAt: chosen.startsAt,
      endsAt: chosen.endsAt,
      projectId: project.projectId,
      milestoneId: project.stepId,
      confirmedAt: null,
    });
    // Nothing is booked, and the customer is told nothing, until a person confirms it.
    expect(await eventsOf(slot.id)).toEqual([]);
    const [stored] = await asMigrator(
      (m) => m<{ state: string; proposed_by: string; confirmed_at: Date | null }[]>`
        select state, proposed_by::text as proposed_by, confirmed_at from schedule_slots
         where id = ${slot.id}`,
    );
    expect(stored).toMatchObject({
      state: 'proposed',
      proposed_by: AGENT_PRINCIPAL_IDS['agent:concierge'],
      confirmed_at: null,
    });

    // A second pick of the same offer is refused; the offer records the visit it made.
    const second = made.offers[1];
    if (second !== undefined) {
      expect(
        await failed(
          runBound(concierge(), customer.threadId, proposeVisit, { ...pick, offerId: second.id }),
        ),
      ).toMatchObject({ code: 'validation_failed', reason: 'visit_offer_taken' });
    }
    const [offerRow] = await asMigrator(
      (m) => m<{ slot_id: string | null }[]>`select slot_id::text as slot_id from visit_offers
        where id = ${chosen.id}`,
    );
    expect(offerRow?.slot_id).toBe(slot.id);

    // The Concierge cannot confirm it, nor move it; a Project Manager confirms it.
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

  it('refuses a pick named by an offer of another chat', async () => {
    const customer = await customerWithChat();
    const stranger = await customerWithChat();
    const project = await projectOf(customer);
    const made = await runBound<VisitOffersDto>(concierge(), customer.threadId, offerVisit, {
      entityId: E,
      threadId: customer.threadId,
      projectId: project.projectId,
    });
    const offer = made.offers[0];
    if (offer === undefined) throw new Error('no time offered');
    await personSends(customer);
    expect(
      await failed(
        runBound(concierge(), stranger.threadId, proposeVisit, {
          entityId: E,
          threadId: stranger.threadId,
          offerId: offer.id,
        }),
      ),
    ).toMatchObject({ code: 'not_found', reason: 'visit_offer_missing' });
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
    });
    expect(stale).toMatchObject({ outcome: 'not_due' });
    expect(await sendsOf(project.projectId)).toEqual([]);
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
    expect(await failed(run(workers([OTHER]), remindVisits, { entityId: E }))).toMatchObject({
      code: 'forbidden',
    });
  });
});

describe('a Concierge run with the visit tool, on the agent’s own path', () => {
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

  function runWith(customer: Customer, messageId: string, answer: object, eventId = newId()) {
    const keyValue = memoryKeyValue();
    return runConcierge(
      { eventId, entityId: E, threadId: customer.threadId, messageId },
      {
        keyValue,
        provider: createAiProvider({
          claude: fakeModelTransport([fakeReply(JSON.stringify(answer))]),
          voyage: undefined,
          keyValue,
          logger: memoryLogger(),
        }),
        logger: memoryLogger(),
        handOff: async (reason) => {
          await run(workers(), recordWhatsAppHandOff, {
            entityId: E,
            threadId: customer.threadId,
            reason,
          });
        },
        visitOfferWords: (offers) =>
          `Times offered: ${offers.map((o) => String(o.position)).join(', ')}.`,
      },
    );
  }

  const answer = (visit: object | null, form = 'greeting', text = 'Hello, thank you.') => ({
    reply: { text, form, directives: [] },
    qualification: null,
    callback: null,
    handoff: null,
    visit,
    confidence: 'high',
  });

  it('offers times from the run, sends them as its reply in the catalogue’s words, and records a pick as a proposed visit only', async () => {
    const id = newId();
    madeConfigs.push(id);
    await asMigrator(async (m) => {
      await m`delete from agent_configs where agent = 'agent:concierge' and action_type is null
               and entity_id = ${E}`;
      await m`insert into agent_configs (id, agent, action_type, entity_id, daily_spend_cap_paise, enabled, created_by)
               values (${id}, 'agent:concierge', null, ${E}, 10000, true, ${exec.id})`;
    });
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const asked = await say(customer, 'Can your engineer come to see the field?');
    const offered = await runWith(customer, asked, answer({ offer: 'P1' }));
    expect(offered.outcome).toBe('ran');
    const offers = await asMigrator(
      (m) => m<{ id: string; position: number }[]>`select id::text as id, position from visit_offers
        where thread_id = ${customer.threadId} order by position`,
    );
    expect(offers.length).toBeGreaterThan(0);
    const [draft] = await asMigrator(
      (m) => m<{ body: string }[]>`select input_json ->> 'body' as body from agent_actions
        where agent = 'agent:concierge' and input_json ->> 'threadId' = ${customer.threadId}
          and action_type = 'messaging.reply.send'`,
    );
    expect(draft?.body).toBe(`Times offered: ${offers.map((o) => String(o.position)).join(', ')}.`);

    // The customer's reply picks a number; the run passes only that place to the tool.
    await personSends(customer);
    const picked = await say(customer, '1 wala theek hai, 3 tareekh ko 4 baje bhi chalega');
    const result = await runWith(
      customer,
      picked,
      answer(
        { pick: 1 },
        'visit_pick',
        'Thank you for choosing a time. Our team will get back to you shortly.',
      ),
    );
    expect(result.handoff).toBeUndefined();
    const slots = await asMigrator(
      (m) => m<{ state: string; proposed_by: string; starts_at: Date }[]>`
        select s.state, s.proposed_by::text as proposed_by, s.starts_at from schedule_slots s
         where s.project_id = ${project.projectId}`,
    );
    const [first] = await asMigrator(
      (m) =>
        m<
          { starts_at: Date }[]
        >`select starts_at from visit_offers where id = ${offers[0]?.id ?? ''}`,
    );
    expect(slots).toEqual([
      {
        state: 'proposed',
        proposed_by: AGENT_PRINCIPAL_IDS['agent:concierge'],
        starts_at: first?.starts_at,
      },
    ]);
  });

  it('hands the chat to people when the pick is refused, and passes a place no offer has to nothing', async () => {
    const customer = await customerWithChat();
    await projectOf(customer);
    const asked = await say(customer, 'Please visit');
    await runWith(customer, asked, answer({ offer: 'P1' }));
    // No person sent the times: the pick is refused and people take the chat.
    const picked = await say(customer, '2');
    const refused = await runWith(
      customer,
      picked,
      answer(
        { pick: 1 },
        'visit_pick',
        'Thank you for choosing a time. Our team will get back to you shortly.',
      ),
    );
    expect(refused.handoff).toBe('other');
    const slots = await asMigrator(
      (m) => m`select s.id from schedule_slots s join visit_offers o on o.project_id = s.project_id
                where o.thread_id = ${customer.threadId}`,
    );
    expect(slots).toHaveLength(0);
  });
});

describe('the visit offers in the conversation', () => {
  it('shows the chat’s offers and the pick to whoever reads the chat, and nothing in another company', async () => {
    const customer = await customerWithChat();
    const project = await projectOf(customer);
    const made = await runBound<VisitOffersDto>(concierge(), customer.threadId, offerVisit, {
      entityId: E,
      threadId: customer.threadId,
      projectId: project.projectId,
    });
    const chosen = made.offers[0];
    if (chosen === undefined) throw new Error('no time offered');
    await personSends(customer);
    const slot = await runBound<ScheduleSlotDto>(concierge(), customer.threadId, proposeVisit, {
      entityId: E,
      threadId: customer.threadId,
      offerId: chosen.id,
    });
    const read = (who: Principal, entityId = E) =>
      asPrincipal(who, (ctx) =>
        listThreadVisitOffers(ctx, { entityId, threadId: customer.threadId }),
      );
    const seen = await read(exec);
    expect(seen.offers).toHaveLength(made.offers.length);
    expect(seen.offers.find((o) => o.id === chosen.id)).toMatchObject({
      position: 1,
      slotId: slot.id,
      slotState: 'proposed',
    });
    // The customer's owner reads the chat, not the project: the times, without its number.
    const byOwner = await read(customer.owner);
    expect(byOwner.offers).toHaveLength(made.offers.length);
    // Another company's manager reads none of it.
    expect((await read(otherManager, OTHER)).offers).toEqual([]);
    expect(await failed(read(otherManager))).toMatchObject({ code: 'forbidden' });
  });
});
