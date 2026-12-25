import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type DeliveredEvent,
  type Principal,
  type WhatsAppTemplateDto,
} from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  inLetters,
  onFormerNumber,
  principalFor,
  testPhone,
  testTag,
  tierId,
  whatsappChannel,
  type WhatsAppChannelFixture,
} from '@shakti/db/testing';
import {
  attachHandoverKit,
  completeProject,
  createLead,
  executeCommand,
  listProjectMilestoneSends,
  memoryFileStore,
  memoryKeyValue,
  recordInboundWhatsApp,
  registerWhatsAppTemplate,
  setWhatsAppMilestone,
} from '@shakti/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TemplateMessage, WhatsAppClient } from '../src/integrations/whatsapp/client';
import { formatDate } from '../src/print/format';
import type { EventHandlerContext } from '../src/workers/events/registry';
import { systemWorkersPrincipal } from '../src/workers/events/system-principal';
import {
  handleHandoverKitReady,
  handleProjectInstalled,
} from '../src/workers/messaging/milestones';
import { sendQueuedMessage } from '../src/workers/messaging/send';
import { handleNoticeEvent } from '../src/workers/notify/notify-event';
import { runProjectReminders } from '../src/workers/project-reminders';

// J11 on real Postgres (docs/03-roadmap-appendix/phase4.md §9.1, PRD WA-01): a project's
// installation and its handover kit go to the customer on WhatsApp as the `installed` and
// `handover_kit` milestones, once per project, held while the template is not approved; the kit's
// PDF goes as the header document. The messaging worker sends through a fake client and nothing
// reaches WhatsApp. Projects are made in company 2 for a new customer on each run, with synthetic
// values; company 1 is the other company.

const SECRET = 'handover-milestones-web-test-phrase';
const E = 2;
const OTHER = 1;
const P = '01990000-0000-7000-8000-000000e4';
const fixed = (n: number) => `${P}${n.toString(16).padStart(4, '0')}`;
let serial = 0x0100;
const nextId = () => fixed((serial += 1));
const like = `${P}%`;
const RUN = testTag(8);

let lc: Principal;
let exec: Principal;
let manager: Principal;
let otherManager: Principal;
let gm: Principal;
let teamId: string;
let channel: WhatsAppChannelFixture;

const workers = (): Principal => systemWorkersPrincipal(E);
const run = <T>(
  principal: Principal,
  command: Parameters<typeof executeCommand>[2],
  input: unknown,
) =>
  executeCommand(principal, { entityIds: [E], requestId: newId() }, command, input) as Promise<T>;

async function template(name: string, params: string[], approved: boolean, header = 'none') {
  const made = await run<WhatsAppTemplateDto>(exec, registerWhatsAppTemplate, {
    entityId: E,
    name,
    label: 'J11 web test template',
    category: 'utility',
    params,
    header,
  });
  // Approved as Meta's template event would, written directly: the event is W1's to test.
  if (approved) {
    await asMigrator(
      (m) => m`update whatsapp_templates set status = 'approved' where id = ${made.id}`,
    );
  }
  return made;
}

async function mapTo(milestone: 'installed' | 'handover_kit', made: WhatsAppTemplateDto) {
  await run(exec, setWhatsAppMilestone, { entityId: E, milestone, templateId: made.id });
}

let installedTemplate: WhatsAppTemplateDto;

async function removeRows(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const projects = tx`select id from projects where id::text like ${like}`;
      await tx`delete from whatsapp_milestone_sends where subject_id in (${projects})`;
      await tx`delete from notifications where subject_id in (${projects})`;
      await tx`delete from cmc_register where project_id in (${projects})`;
      await tx`delete from project_handovers where project_id in (${projects})`;
      await tx`delete from subsidy_applications where project_id in (${projects})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from projects where id::text like ${like}`;
      await tx`delete from sales_orders where id::text like ${like}`;
      await tx`delete from files where id::text like ${like}`;
      // The milestones this suite mapped, so the entity matrix's own `handover_kit` row (DB suite)
      // finds the company's slot free on the next run.
      await tx`delete from whatsapp_milestones
                where template_id in (select id from whatsapp_templates where name like ${'j11w\\_%'})`;
    }),
  );
}

beforeAll(async () => {
  await removeRows();
  teamId = await createTestTeam(E, 'j11 web team');
  const user = await createTestUser([{ entityId: E, roleKey: 'tele_caller_lc', teamId }]);
  lc = principalFor('tele_caller_lc', [E], { id: user.id, teamId });
  exec = await createTestPrincipal('executive');
  const pm = await createTestUser([{ entityId: E, roleKey: 'project_manager' }]);
  manager = principalFor('project_manager', [E], { id: pm.id });
  const other = await createTestUser([{ entityId: OTHER, roleKey: 'project_manager' }]);
  otherManager = principalFor('project_manager', [OTHER], { id: other.id });
  const general = await createTestUser([{ entityId: E, roleKey: 'general_manager' }]);
  gm = principalFor('general_manager', [E], { id: general.id });
  channel = await whatsappChannel(E);
  installedTemplate = await template(`j11w_installed_${RUN}`, ['Order', 'Date'], true);
  await mapTo('installed', installedTemplate);
  await mapTo('handover_kit', await template(`j11w_kit_${RUN}`, ['Order'], true, 'document'));
});

afterAll(async () => {
  await removeRows();
  await closeDb();
});

interface Customer {
  accountId: string;
  threadId: string;
}

/** A new customer of company 2 with a WhatsApp chat opened by them and WhatsApp consent. */
async function customerOnWhatsApp(): Promise<Customer> {
  const phone = testPhone();
  const lead = await run<{ account: { id: string }; contact: { id: string } | null }>(
    lc,
    createLead,
    {
      entityId: E,
      pipelineKey: 'residential_rooftop',
      contact: { name: 'J11 web test customer', phone },
      account: { type: 'household' },
      site: { type: 'rooftop', village: 'J11 web test village' },
    },
  );
  const recorded = await run<{ threadId: string }>(workers(), recordInboundWhatsApp, {
    phoneNumberId: channel.phoneNumberId,
    waId: `91${phone.replace(/\D/g, '').slice(-10)}`,
    providerMessageId: `wamid.${newId()}`,
    kind: 'text',
    body: 'When is the installation?',
    buttonPayload: null,
    sentAt: new Date().toISOString(),
    handledBy: 'people',
  });
  await asMigrator(
    (
      m,
    ) => m`insert into consents (id, contact_id, channel, purpose, source, text_version, given_at, created_by)
             values (${newId()}, ${lead.contact?.id ?? ''}, 'whatsapp', 'service', 'whatsapp_opt_in',
                     'j11-web-test', now(), ${lc.id})`,
  );
  return { accountId: lead.account.id, threadId: recorded.threadId };
}

interface ProjectFacts {
  projectId: string;
  orderNo: string;
  /** The standard project's `install` step, done; null for PM Surya Ghar. */
  installStep: string | null;
  otherStep: string | null;
}

/**
 * A confirmed order of the customer and its project in progress, written as the migrator: a
 * standard one with its `install` step done and a later step open, or a PM Surya Ghar one whose
 * subsidy flow is at `stage`.
 */
async function projectOf(
  customer: Customer,
  flow: 'standard' | 'surya_ghar',
  stage = 'qc',
): Promise<ProjectFacts> {
  const order = nextId();
  const project = nextId();
  const orderNo = `HW/SO/2098-99/${inLetters(order.slice(-4))}`;
  const installStep = flow === 'standard' ? nextId() : null;
  const otherStep = flow === 'standard' ? nextId() : null;
  const owner = manager.id;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total, round_off,
                 grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${E}, ${orderNo}, '2098-99', ${customer.accountId}, 'household',
                ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(), ${owner}, ${owner})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id,
                 segment, scheme, flow, owner_id, created_by)
        values (${project}, ${E}, ${`HW/PRJ/2098-99/${inLetters(project.slice(-4))}`}, '2098-99', ${order},
                ${customer.accountId}, 'residential_rooftop',
                ${flow === 'surya_ghar' ? 'pm_surya_ghar' : 'none'}, ${flow}, ${owner}, ${owner})`;
      if (installStep !== null && otherStep !== null) {
        await tx`insert into project_milestones (id, entity_id, project_id, position, key, state, done_at, done_by)
          values (${installStep}, ${E}, ${project}, 1, 'install', 'done', now(), ${owner}),
                 (${otherStep}, ${E}, ${project}, 2, 'commissioning', 'open', null, null)`;
      } else {
        await tx`set local session_replication_role = replica`;
        await tx`insert into subsidy_applications (id, entity_id, project_id, state, created_by)
          values (${nextId()}, ${E}, ${project}, ${stage}, ${owner})`;
      }
    }),
  );
  return { projectId: project, orderNo, installStep, otherStep };
}

/** An event as the outbox delivers it, made now. */
function eventOf(
  type: DeliveredEvent['type'],
  aggregateType: string,
  aggregateId: string,
  payload: Record<string, unknown>,
): DeliveredEvent {
  return {
    id: newId(),
    sequence: '1',
    type,
    entityId: E,
    aggregateType,
    aggregateId,
    payload: { v: 1, ...payload },
  };
}

const eventContext = (): EventHandlerContext => ({
  principal: workers(),
  keyValue: memoryKeyValue(),
  requestId: newId(),
  now: new Date(),
  startedAt: 0,
});

async function sendsOf(projectId: string) {
  return asMigrator(
    (m) => m<{ milestone: string; outcome: string; message_id: string | null }[]>`
      select milestone, outcome, message_id from whatsapp_milestone_sends
       where subject_kind = 'project' and subject_id = ${projectId} order by created_at, milestone`,
  );
}

/** The messaging worker with a fake client that keeps what it was asked to send. */
function fakeSender() {
  const sent: TemplateMessage[] = [];
  const client: WhatsAppClient = {
    sendTemplate: (message) => {
      sent.push(message);
      return Promise.resolve({ messageId: `wamid.${newId()}`, waId: undefined });
    },
    sendText: () => Promise.reject(new Error('no text is sent here')),
  };
  const send = (messageId: string) =>
    sendQueuedMessage(
      { eventId: newId(), entityId: E, messageId },
      {
        principal: workers(),
        keyValue: memoryKeyValue(),
        requestId: newId(),
        now: () => new Date(),
        client: () => client,
        hosted: false,
        buttonSecret: SECRET,
        store: memoryFileStore('memory'),
        siteUrl: undefined,
      },
    );
  return { sent, send };
}

describe('the installation on WhatsApp (installed)', () => {
  it('goes once when a standard project’s install step is done, with the order and the day', async () => {
    const customer = await customerOnWhatsApp();
    const project = await projectOf(customer, 'standard');
    const completed = (stepId: string | null) =>
      eventOf('projects.project.milestone_completed', 'project', project.projectId, {
        accountId: customer.accountId,
        milestoneId: stepId,
      });
    // Another step's completion is not the installation.
    expect(await handleProjectInstalled(completed(project.otherStep), eventContext())).toBe(
      'not_install',
    );
    const event = completed(project.installStep);
    expect(await handleProjectInstalled(event, eventContext())).toBe('queued');
    expect(await handleProjectInstalled(event, eventContext())).toBe('already');
    const [send, ...more] = await sendsOf(project.projectId);
    expect(more).toEqual([]);
    expect(send).toMatchObject({ milestone: 'installed', outcome: 'queued' });
    const sender = fakeSender();
    expect(await sender.send(send?.message_id ?? '')).toMatchObject({ status: 'sent' });
    const [message] = sender.sent;
    expect(message?.bodyParameters).toEqual([project.orderNo, formatDate(new Date())]);
    expect(message?.headerDocument).toBeUndefined();
  });

  it('goes once when a PM Surya Ghar project moves from installation to QC, and at no other move', async () => {
    const customer = await customerOnWhatsApp();
    const project = await projectOf(customer, 'surya_ghar');
    const moved = (fromStage: string, stage: string) =>
      eventOf('projects.subsidy.stage_moved', 'project', project.projectId, {
        accountId: customer.accountId,
        fromStage,
        stage,
      });
    expect(await handleProjectInstalled(moved('qc', 'net_metering'), eventContext())).toBe(
      'not_install',
    );
    expect(await handleProjectInstalled(moved('installation', 'qc'), eventContext())).toBe(
      'queued',
    );
    expect(await handleProjectInstalled(moved('installation', 'qc'), eventContext())).toBe(
      'already',
    );
    expect((await sendsOf(project.projectId)).map((s) => s.milestone)).toEqual(['installed']);
  });

  it('goes to no chat on a number the company no longer uses', async () => {
    const customer = await customerOnWhatsApp();
    const project = await projectOf(customer, 'standard');
    await onFormerNumber(customer.threadId);
    const event = eventOf('projects.project.milestone_completed', 'project', project.projectId, {
      accountId: customer.accountId,
      milestoneId: project.installStep,
    });
    expect(await handleProjectInstalled(event, eventContext())).toBe('no_chat');
    expect(await sendsOf(project.projectId)).toEqual([]);
  });

  it('is not due for a PM Surya Ghar project still at its installation, or a cancelled project', async () => {
    const customer = await customerOnWhatsApp();
    const early = await projectOf(customer, 'surya_ghar', 'installation');
    expect(
      await handleProjectInstalled(
        eventOf('projects.subsidy.stage_moved', 'project', early.projectId, {
          accountId: customer.accountId,
          fromStage: 'installation',
          stage: 'qc',
        }),
        eventContext(),
      ),
    ).toBe('not_due');
    const cancelled = await projectOf(customer, 'standard');
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update projects set state = 'cancelled', cancel_reason = 'j11 web test'
                  where id = ${cancelled.projectId}`;
      }),
    );
    expect(
      await handleProjectInstalled(
        eventOf('projects.project.milestone_completed', 'project', cancelled.projectId, {
          accountId: customer.accountId,
          milestoneId: cancelled.installStep,
        }),
        eventContext(),
      ),
    ).toBe('not_due');
    expect(await sendsOf(early.projectId)).toEqual([]);
    expect(await sendsOf(cancelled.projectId)).toEqual([]);
  });
});

describe('the handover kit on WhatsApp (handover_kit)', () => {
  /** A ready kit PDF of company 2, as the render worker stores it. */
  async function kitFile(): Promise<string> {
    const fileId = nextId();
    await asMigrator(
      (m) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                  sha256, status, created_by)
        values (${fileId}, ${E}, 'handover_kit_pdf', 'memory', ${`${String(E)}/handover_kit_pdf/${fileId}`},
                'handover-kit.pdf', 'application/pdf', 10, ${'e'.repeat(64)}, 'ready',
                ${SYSTEM_WORKERS_PRINCIPAL_ID})`,
    );
    return fileId;
  }

  async function handoverOf(projectId: string): Promise<string> {
    const [row] = await asMigrator(
      (m) =>
        m<
          { id: string }[]
        >`select id::text as id from project_handovers where project_id = ${projectId}`,
    );
    if (row === undefined) throw new Error('no handover');
    return row.id;
  }

  async function kitReady(handoverId: string): Promise<DeliveredEvent> {
    const [row] = await asOutboxPublisher(
      (p) => p<{ id: string; payload_json: Record<string, unknown> }[]>`
        select id, payload_json from outbox_events
         where type = 'projects.handover.kit_ready' and aggregate_id = ${handoverId}
         order by sequence desc limit 1`,
    );
    if (row === undefined) throw new Error('no kit_ready event');
    return {
      ...eventOf('projects.handover.kit_ready', 'project_handover', handoverId, {}),
      id: row.id,
      payload: row.payload_json as DeliveredEvent['payload'],
    };
  }

  it('goes once with the kit as its document, never before the kit is ready, and not again for a later kit', async () => {
    const customer = await customerOnWhatsApp();
    const project = await projectOf(customer, 'standard');
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update project_milestones set state = 'done', done_at = now(), done_by = ${manager.id}
                  where project_id = ${project.projectId}`;
      }),
    );
    await run(manager, completeProject, { entityId: E, projectId: project.projectId });
    const handoverId = await handoverOf(project.projectId);
    // No kit yet: an early event finds nothing to send.
    expect(
      await handleHandoverKitReady(
        eventOf('projects.handover.kit_ready', 'project_handover', handoverId, {
          projectId: project.projectId,
          fileId: newId(),
        }),
        eventContext(),
      ),
    ).toBe('not_due');

    const first = await kitFile();
    await run(workers(), attachHandoverKit, { entityId: E, handoverId, fileId: first });
    expect(await handleHandoverKitReady(await kitReady(handoverId), eventContext())).toBe('queued');
    const send = (await sendsOf(project.projectId)).find((s) => s.milestone === 'handover_kit');
    expect(send).toMatchObject({ outcome: 'queued' });
    const [message] = await asMigrator(
      (m) =>
        m<
          { file_id: string | null }[]
        >`select file_id from whatsapp_messages where id = ${send?.message_id ?? ''}`,
    );
    expect(message?.file_id).toBe(first);
    const sender = fakeSender();
    expect(await sender.send(send?.message_id ?? '')).toMatchObject({ status: 'sent' });
    expect(sender.sent[0]?.bodyParameters).toEqual([project.orderNo]);
    expect(sender.sent[0]?.headerDocument?.filename).toBe('handover-kit.pdf');
    expect(sender.sent[0]?.buttons ?? []).toEqual([]);

    // A kit prepared again sends nothing more.
    await run(workers(), attachHandoverKit, { entityId: E, handoverId, fileId: await kitFile() });
    expect(await handleHandoverKitReady(await kitReady(handoverId), eventContext())).toBe(
      'already',
    );

    // What the Handover tab shows: to the project's readers, nothing to another company.
    expect(
      await asPrincipal(manager, (ctx) => listProjectMilestoneSends(ctx, project.projectId)),
    ).toEqual([
      {
        milestone: 'handover_kit',
        outcome: 'queued',
        messageStatus: 'sent',
        recordedAt: expect.any(String) as unknown,
      },
    ]);
    expect(
      await asPrincipal(otherManager, (ctx) => listProjectMilestoneSends(ctx, project.projectId)),
    ).toEqual([]);
  });

  it('goes to no chat on a number the company no longer uses', async () => {
    const customer = await customerOnWhatsApp();
    const project = await projectOf(customer, 'standard');
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update project_milestones set state = 'done', done_at = now(), done_by = ${manager.id}
                  where project_id = ${project.projectId}`;
      }),
    );
    await run(manager, completeProject, { entityId: E, projectId: project.projectId });
    const handoverId = await handoverOf(project.projectId);
    await run(workers(), attachHandoverKit, { entityId: E, handoverId, fileId: await kitFile() });
    await onFormerNumber(customer.threadId);
    expect(await handleHandoverKitReady(await kitReady(handoverId), eventContext())).toBe(
      'no_chat',
    );
    expect(await sendsOf(project.projectId)).toEqual([]);
  });

  it('is held, never sent, while its template is not approved, and recorded once', async () => {
    await mapTo(
      'installed',
      await template(`j11w_installed_held_${RUN}`, ['Order', 'Date'], false),
    );
    try {
      const customer = await customerOnWhatsApp();
      const project = await projectOf(customer, 'standard');
      const event = eventOf('projects.project.milestone_completed', 'project', project.projectId, {
        accountId: customer.accountId,
        milestoneId: project.installStep,
      });
      expect(await handleProjectInstalled(event, eventContext())).toBe('held');
      expect(await handleProjectInstalled(event, eventContext())).toBe('already');
      expect(await sendsOf(project.projectId)).toEqual([
        { milestone: 'installed', outcome: 'held', message_id: null },
      ]);
      const messages = await asMigrator(
        (m) => m`select id from whatsapp_messages where thread_id = ${customer.threadId}
                   and direction = 'outbound'`,
      );
      expect(messages).toHaveLength(0);
    } finally {
      await mapTo('installed', installedTemplate);
    }
  });
});

describe('the CMC’s yearly reminder (point 6)', () => {
  it('runs in the daily reminders, once a year, and tells the company’s General Managers', async () => {
    const customer = await customerOnWhatsApp();
    const project = await projectOf(customer, 'surya_ghar', 'dbt_tracking');
    const cmc = nextId();
    // A term whose first anniversary is ten days away, in India.
    const [start] = await asMigrator(
      (m) => m<{ day: string }[]>`
        select ((now() at time zone 'Asia/Kolkata')::date - interval '1 year' + interval '10 days')::date::text as day`,
    );
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`insert into cmc_register (id, entity_id, project_id, starts_on, ends_on, term_years,
                   state, reminded_year, created_by)
          values (${cmc}, ${E}, ${project.projectId}, ${start?.day ?? ''}::date,
                  (${start?.day ?? ''}::date + interval '5 years' - interval '1 day')::date, 5,
                  'active', 0, ${SYSTEM_WORKERS_PRINCIPAL_ID})`;
      }),
    );
    // The suite's ids are the same each run, so only this run's events are read.
    const [since] = await asMigrator((m) => m<{ at: string }[]>`select now()::text as at`);
    expect(await runProjectReminders()).toMatchObject({ done: true });
    expect(await runProjectReminders()).toMatchObject({ done: true });
    const events = await asOutboxPublisher(
      (p) => p<{ id: string; payload_json: Record<string, unknown> }[]>`
        select id, payload_json from outbox_events
         where type = 'projects.cmc.reminder_due' and payload_json->>'cmcId' = ${cmc}
           and created_at >= ${since?.at ?? ''}::timestamptz`,
    );
    expect(events.map((e) => e.payload_json)).toEqual([
      expect.objectContaining({ cmcId: cmc, year: 1, last: false }),
    ]);
    const [row] = events;
    if (row === undefined) throw new Error('no reminder');
    const event = {
      ...eventOf('projects.cmc.reminder_due', 'project', project.projectId, {}),
      id: row.id,
      payload: row.payload_json as DeliveredEvent['payload'],
    };
    await handleNoticeEvent(event, eventContext());
    await handleNoticeEvent(event, eventContext());
    const notices = await asMigrator(
      (m) => m<{ type: string; subject_type: string }[]>`
        select type, subject_type from notifications
         where user_id = ${gm.id} and subject_id = ${project.projectId}`,
    );
    expect(notices).toEqual([{ type: 'cmc_year_due', subject_type: 'project' }]);
    // Nobody but a General Manager is told while the company has one.
    const others = await asMigrator(
      (m) => m<{ user_id: string }[]>`
        select n.user_id from notifications n
         where n.subject_id = ${project.projectId}
           and not exists (select 1 from user_entity_roles uer join roles r on r.id = uer.role_id
                            where uer.user_id = n.user_id and uer.entity_id = ${E}
                              and r.key = 'general_manager')`,
    );
    expect(others).toEqual([]);
  });
});
