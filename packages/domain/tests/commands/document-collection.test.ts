// J7 document collection on WhatsApp (docs/03-roadmap-appendix/phase4.md §7.5, PRD WA-02):
// documents.request.create and .deliver, documents.intake.receive, .scan, .mask and .classify, and
// documents.trial.set on real Postgres. Projects are made in company 3; company 4 is the wrong
// one. Every customer, number and digit here is made up, and every customer is this file's own.
import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type DocumentIntakeMoved,
  type DocumentIntakeReceived,
  type DocumentRequestDelivered,
  type DocumentRequestDto,
  type Principal,
} from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  testPhone,
  tierId,
  whatsappChannel,
  whatsappCustomer,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { failureOf, runCommand } from '../../src/command/run-command';
import { classifyDocument } from '../../src/commands/documents/classify';
import {
  maskDocumentIntake,
  receiveDocumentIntake,
  scanDocumentIntake,
} from '../../src/commands/documents/intake';
import { deliverDocumentRequest, requestDocuments } from '../../src/commands/documents/request';
import { setDocumentTrial } from '../../src/commands/documents/trial';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';

const E = 3;
const OTHER = 4;
const SHA = 'f'.repeat(64);
const WORDS = 'your latest electricity bill, a photo of your ID card, photos of the site';
/** The checks of a photo the masking step found no number in. */
const PLAIN = { verdict: 'not_scanned', sanitising: 'masked', regionsMasked: 0 };
/** The checks of a photo in which the masking step hid an Aadhaar number, keeping 0123. */
const AADHAAR = { ...PLAIN, regionsMasked: 1, lastFour: { aadhaar: ['0123'], bankAccount: [] } };

let manager: Principal; // Project Manager of company 3, who runs this file's projects
let engineer: Principal; // Field Engineer of company 3, on none of them
let inventory: Principal; // Inventory Manager of company 3: no projects.write
let executive: Principal; // Executive of companies 3 and 4
let channel: string;
const workers = (entityIds: number[] = [E]): Principal => ({
  ...principalFor('system:workers', entityIds),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
});

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox, hosted: false }, input),
  ) as Promise<T>;
}

/** The domain error's code and reason a command failed with, and the stage it failed at. */
async function refusal(
  promise: Promise<unknown>,
): Promise<{ code: string; reason?: string | undefined; stage?: string | undefined }> {
  try {
    await promise;
  } catch (e) {
    const error = e as { code?: string; details?: { reason?: string } };
    return {
      code: error.code ?? 'unknown',
      reason: error.details?.reason,
      stage: failureOf(e)?.stage,
    };
  }
  throw new Error('expected the command to fail');
}

interface CustomerProject {
  entityId: number;
  accountId: string;
  contactId: string;
  projectId: string;
  threadId: string | null;
  waId: string;
}

/**
 * A customer of `entityId` with an open lead and a project of a confirmed order run by the
 * manager; by default with a WhatsApp chat on the company's number and a service consent.
 */
async function customerProject(
  options: { entityId?: number; chat?: boolean; consent?: boolean; optedOut?: boolean } = {},
): Promise<CustomerProject> {
  const entityId = options.entityId ?? E;
  const c = await whatsappCustomer(entityId);
  const order = newId();
  const projectId = newId();
  const threadId = options.chat === false ? null : newId();
  const ch = entityId === E ? channel : (await whatsappChannel(entityId)).channelId;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                 round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${entityId}, ${`J7/SO/2098-99/${order.slice(-8)}`}, '2098-99', ${c.accountId},
                'farm', ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(),
                ${manager.id}, ${manager.id})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                 scheme, flow, owner_id, created_by)
        values (${projectId}, ${entityId}, ${`J7/PRJ/2098-99/${projectId.slice(-8)}`}, '2098-99', ${order},
                ${c.accountId}, 'farmer_pumps', 'none', 'standard', ${manager.id}, ${manager.id})`;
      if (threadId !== null) {
        await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id,
                   contact_phone_id, opted_out_at, last_inbound_at, created_by)
          values (${threadId}, ${entityId}, ${ch}, ${c.waId}, ${c.accountId}, ${c.phoneId},
                  ${options.optedOut === true ? new Date(Date.now() - 3_600_000) : null},
                  now() - interval '2 hours', ${c.owner.id})`;
      }
      if (options.consent !== false) {
        await tx`insert into consents (id, contact_id, channel, purpose, source, text_version, given_at, created_by)
          values (${newId()}, ${c.contactId}, 'whatsapp', 'service', 'whatsapp_opt_in', 'v1',
                  now() - interval '1 day', ${c.owner.id})`;
      }
    }),
  );
  return {
    entityId,
    accountId: c.accountId,
    contactId: c.contactId,
    projectId,
    threadId,
    waId: c.waId,
  };
}

/** A chat of the company from a number no customer holds, matched (wrongly) to `accountId`. */
async function strangerThread(accountId: string): Promise<string> {
  const id = newId();
  await asMigrator(
    (m) => m`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id, created_by)
      values (${id}, ${E}, ${channel}, ${`91${testPhone()}`}, ${accountId}, ${manager.id})`,
  );
  return id;
}

/** A photo the customer sent on `threadId`, through its checks: a ready, masked WhatsApp file. */
async function mediaOn(
  threadId: string,
  options: { scan?: Record<string, unknown>; status?: string } = {},
): Promise<string> {
  const file = newId();
  const message = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                 status, scan_result, created_by)
        values (${file}, ${E}, 'whatsapp_media', 'test', ${`${E}/whatsapp_media/${file}-checked.jpg`},
                'photo.jpg', 'image/jpeg', 10, ${SHA}, ${options.status ?? 'ready'},
                ${tx.json(options.scan ?? PLAIN)}, ${SYSTEM_WORKERS_PRINCIPAL_ID})`;
      await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, provider_message_id, file_id)
        values (${message}, ${E}, ${threadId}, 'inbound', 'media', ${`wamid.j7.${message}`}, ${file})`;
    }),
  );
  return file;
}

/** A paper of the customer's filed by a person, written as the migrator. */
async function filePaper(
  customer: CustomerProject,
  kind: 'electricity_bill' | 'site_photo' | 'identity_proof',
  requirementKey: string = kind,
): Promise<void> {
  const file = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                 status, scan_result, account_id, created_by)
        values (${file}, ${E}, 'customer_document', 'test', ${`${E}/customer_document/${file}.jpg`},
                'paper.jpg', 'image/jpeg', 10, ${SHA}, 'ready', ${tx.json(PLAIN)},
                ${customer.accountId}, ${manager.id})`;
      await tx`insert into documents (id, entity_id, account_id, requirement_key, kind, file_id, sensitive,
                 filed_by_kind, filed_by)
        values (${newId()}, ${E}, ${customer.accountId}, ${requirementKey}, ${kind}, ${file},
                ${kind === 'identity_proof'}, 'person', ${manager.id})`;
    }),
  );
}

/** The customer is asked for the survey step's papers, and the platform sends it. */
async function askSurvey(customer: CustomerProject): Promise<DocumentRequestDto> {
  const request = await run<DocumentRequestDto>(manager, requestDocuments, {
    entityId: customer.entityId,
    projectId: customer.projectId,
    stepKey: 'survey',
  });
  await run(workers([customer.entityId]), deliverDocumentRequest, {
    entityId: customer.entityId,
    requestId: request.id,
    documents: WORDS,
  });
  return request;
}

/** Takes a ready WhatsApp file in and through its scan and masking, as the worker does. */
async function takeIn(file: string): Promise<string> {
  const received = await run<DocumentIntakeReceived>(workers(), receiveDocumentIntake, {
    entityId: E,
    fileId: file,
  });
  if (received.intakeId === null) throw new Error(`not taken in: ${received.outcome}`);
  await run(workers(), scanDocumentIntake, { entityId: E, intakeId: received.intakeId });
  const copy = newId();
  await run(workers(), maskDocumentIntake, {
    entityId: E,
    intakeId: received.intakeId,
    fileId: copy,
    stored: {
      bucket: 'test',
      key: `${E}/customer_document/${copy}.jpg`,
      contentType: 'image/jpeg',
      size: 10,
      sha256: SHA,
    },
  });
  return received.intakeId;
}

const classify = (intakeId: string, answer: { kind: string; confidence: number } | null) =>
  run<DocumentIntakeMoved>(workers(), classifyDocument, { entityId: E, intakeId, answer });

interface IntakeRow {
  state: string;
  sender_is_customer: boolean;
  sensitive: boolean;
  suggested_kind: string | null;
  confidence: string | null;
  review_reason: string | null;
  document_id: string | null;
  masked_file_id: string | null;
  account_id: string;
}

async function intake(id: string): Promise<IntakeRow> {
  const [row] = await asMigrator(
    (m) => m<IntakeRow[]>`select * from document_intakes where id = ${id}`,
  );
  if (!row) throw new Error(`no intake ${id}`);
  return row;
}

async function documentsOf(accountId: string): Promise<Record<string, unknown>[]> {
  return asMigrator(
    (m) => m<Record<string, unknown>[]>`
      select d.kind, d.requirement_key, d.project_id, d.file_id, d.sensitive, d.filed_by_kind,
             d.confidence, f.purpose, f.account_id as file_account_id
        from documents d join files f on f.id = d.file_id
       where d.account_id = ${accountId} order by d.filed_at`,
  );
}

async function setTrial(trial: boolean): Promise<void> {
  await run(executive, setDocumentTrial, { entityId: E, trial });
}

beforeAll(async () => {
  manager = await createTestPrincipal('project_manager', [E]);
  engineer = await createTestPrincipal('field_engineer', [E]);
  inventory = await createTestPrincipal('inventory_manager', [E]);
  executive = await createTestPrincipal('executive', [E, OTHER]);
  channel = (await whatsappChannel(E)).channelId;
  // The company's approved template for asking for documents; company 4 registers none.
  await asMigrator(
    (m) => m`insert into whatsapp_templates (id, entity_id, name, label, category, status, purpose,
               params, created_by)
      select ${newId()}, ${E}, 'j7_documents_requested', 'Asking for documents', 'utility',
             'approved', 'documents_requested', '["documents"]'::jsonb, ${executive.id}
       where not exists (select 1 from whatsapp_templates
                          where entity_id = ${E} and purpose = 'documents_requested')`,
  );
});
afterAll(closeDb);

describe('documents.request.create', () => {
  it('asks the project’s customer for the step’s missing mandatory papers, once a day', async () => {
    const customer = await customerProject();
    const request = await run<DocumentRequestDto>(manager, requestDocuments, {
      entityId: E,
      projectId: customer.projectId,
      stepKey: 'survey',
    });
    expect(request).toMatchObject({
      projectId: customer.projectId,
      accountId: customer.accountId,
      stepKey: 'survey',
      requirementKeys: ['electricity_bill', 'identity_proof', 'site_photos'],
      sendOutcome: null,
      closedAt: null,
    });
    const events = await asOutboxPublisher(
      (p) => p<{ type: string; payload_json: Record<string, unknown> }[]>`
        select type, payload_json from outbox_events where aggregate_id = ${request.id}`,
    );
    expect(events).toEqual([
      {
        type: 'documents.request.created',
        payload_json: expect.objectContaining({
          projectId: customer.projectId,
          requirementKeys: ['electricity_bill', 'identity_proof', 'site_photos'],
        }) as unknown,
      },
    ]);
    expect(
      await refusal(
        run(manager, requestDocuments, {
          entityId: E,
          projectId: customer.projectId,
          stepKey: 'survey',
        }),
      ),
    ).toEqual({ code: 'conflict', reason: 'document_request_today', stage: 'handler' });
  });

  it('asks only for what is missing, and nothing when every mandatory paper is filed', async () => {
    const customer = await customerProject();
    const ask = () =>
      run<DocumentRequestDto>(manager, requestDocuments, {
        entityId: E,
        projectId: customer.projectId,
        stepKey: 'survey',
      });
    await filePaper(customer, 'electricity_bill');
    await filePaper(customer, 'site_photo', 'site_photos');
    expect((await ask()).requirementKeys).toEqual(['identity_proof']);
    await filePaper(customer, 'identity_proof');
    expect(await refusal(ask())).toMatchObject({
      code: 'conflict',
      reason: 'document_request_nothing_missing',
    });
  });

  it('refuses a customer it cannot reach on WhatsApp, before recording anything', async () => {
    const ask = (c: CustomerProject) =>
      refusal(
        run(manager, requestDocuments, { entityId: E, projectId: c.projectId, stepKey: 'survey' }),
      ).then((r) => r.reason);
    expect(await ask(await customerProject({ chat: false }))).toBe('document_request_no_chat');
    expect(await ask(await customerProject({ optedOut: true }))).toBe('document_request_opted_out');
    expect(await ask(await customerProject({ consent: false }))).toBe(
      'document_request_no_consent',
    );
  });

  it('refuses a company with no approved template for asking', async () => {
    const elsewhere = await customerProject({ entityId: OTHER });
    const otherManager = await createTestPrincipal('project_manager', [OTHER]);
    expect(
      await refusal(
        run(otherManager, requestDocuments, {
          entityId: OTHER,
          projectId: elsewhere.projectId,
          stepKey: 'survey',
        }),
      ),
    ).toMatchObject({ code: 'conflict', reason: 'document_request_no_template' });
  });

  it('refuses a step outside the project’s flow', async () => {
    const customer = await customerProject();
    expect(
      await refusal(
        run(manager, requestDocuments, {
          entityId: E,
          projectId: customer.projectId,
          stepKey: 'feasibility',
        }),
      ),
    ).toMatchObject({ code: 'validation_failed', reason: 'document_request_step_unknown' });
  });

  it('is refused without projects.write, to an agent, and for a project of another company or not one’s own', async () => {
    const customer = await customerProject();
    const input = { entityId: E, projectId: customer.projectId, stepKey: 'survey' };
    expect(await refusal(run(inventory, requestDocuments, input))).toMatchObject({
      code: 'forbidden',
      stage: 'guard',
    });
    expect(
      await refusal(run(principalFor('agent:orchestrator', [E]), requestDocuments, input)),
    ).toMatchObject({ code: 'forbidden', stage: 'guard' });
    // An engineer writes only the projects they are on.
    expect(await refusal(run(engineer, requestDocuments, input))).toMatchObject({
      code: 'not_found',
      reason: 'project_missing',
    });
    // The manager of company 3 names company 4: outside the request.
    expect(
      await refusal(run(manager, requestDocuments, { ...input, entityId: OTHER })),
    ).toMatchObject({ code: 'forbidden' });
  });
});

describe('documents.request.deliver', () => {
  it('queues the company’s template on the customer’s chat with the list, once', async () => {
    const customer = await customerProject();
    const request = await run<DocumentRequestDto>(manager, requestDocuments, {
      entityId: E,
      projectId: customer.projectId,
      stepKey: 'survey',
    });
    const deliver = () =>
      run<DocumentRequestDelivered>(workers(), deliverDocumentRequest, {
        entityId: E,
        requestId: request.id,
        documents: WORDS,
      });
    const first = await deliver();
    expect(first.outcome).toBe('queued');
    const [message] = await asMigrator(
      (m) => m<
        { thread_id: string; template_name: string; template_params: unknown; status: string }[]
      >`
        select thread_id, template_name, template_params, status from whatsapp_messages
         where id = ${first.messageId ?? ''}`,
    );
    expect(message).toEqual({
      thread_id: customer.threadId,
      template_name: 'j7_documents_requested',
      template_params: [WORDS],
      status: 'queued',
    });
    expect(await deliver()).toEqual({ outcome: 'already', messageId: first.messageId });
    const [count] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from whatsapp_messages
         where thread_id = ${customer.threadId ?? ''} and direction = 'outbound'`,
    );
    expect(count?.n).toBe(1);
  });

  it('is the platform’s alone', async () => {
    const input = { entityId: E, requestId: newId(), documents: WORDS };
    for (const who of [manager, executive, principalFor('agent:concierge', [E])]) {
      expect(await refusal(run(who, deliverDocumentRequest, input))).toMatchObject({
        code: 'forbidden',
        stage: 'guard',
      });
    }
  });
});

describe('a customer’s WhatsApp document', () => {
  beforeAll(async () => {
    await setTrial(false);
  });

  it('is filed by the platform when the answer is sure, from the customer, outside the trial', async () => {
    const customer = await customerProject();
    const request = await askSurvey(customer);
    const intakeId = await takeIn(await mediaOn(customer.threadId ?? ''));
    expect(await intake(intakeId)).toMatchObject({
      state: 'masked',
      sender_is_customer: true,
      sensitive: false,
      account_id: customer.accountId,
    });
    expect(await classify(intakeId, { kind: 'electricity_bill', confidence: 0.93 })).toEqual({
      intakeId,
      state: 'ready',
      reviewReason: null,
    });
    const row = await intake(intakeId);
    expect(row).toMatchObject({
      state: 'ready',
      suggested_kind: 'electricity_bill',
      confidence: '0.930',
    });
    // Filed against the project's customer, from the masked copy alone, as the classifier's.
    expect(await documentsOf(customer.accountId)).toEqual([
      {
        kind: 'electricity_bill',
        requirement_key: 'electricity_bill',
        project_id: customer.projectId,
        file_id: row.masked_file_id,
        sensitive: false,
        filed_by_kind: 'classifier',
        confidence: '0.930',
        purpose: 'customer_document',
        file_account_id: customer.accountId,
      },
    ]);
    // A second answer changes nothing.
    expect(await classify(intakeId, { kind: 'site_photo', confidence: 0.99 })).toMatchObject({
      state: 'ready',
    });
    expect(await documentsOf(customer.accountId)).toHaveLength(1);
    const [open] = await asMigrator(
      (m) => m<{ closed_at: Date | null }[]>`
        select closed_at from document_requests where id = ${request.id}`,
    );
    expect(open?.closed_at).toBeNull();
  });

  it('waits for a person below the threshold, at it is filed', async () => {
    const customer = await customerProject();
    await askSurvey(customer);
    const below = await takeIn(await mediaOn(customer.threadId ?? ''));
    expect(await classify(below, { kind: 'site_photo', confidence: 0.849 })).toEqual({
      intakeId: below,
      state: 'masked',
      reviewReason: 'low_confidence',
    });
    expect(await intake(below)).toMatchObject({
      suggested_kind: 'site_photo',
      confidence: '0.849',
      review_reason: 'low_confidence',
      document_id: null,
    });
    const at = await takeIn(await mediaOn(customer.threadId ?? ''));
    expect(await classify(at, { kind: 'site_photo', confidence: 0.85 })).toMatchObject({
      state: 'ready',
    });
    expect(await documentsOf(customer.accountId)).toHaveLength(1);
  });

  it('waits for a person when the model was not sure, or named a kind not asked for', async () => {
    const customer = await customerProject();
    await askSurvey(customer);
    const unsure = await takeIn(await mediaOn(customer.threadId ?? ''));
    expect(await classify(unsure, null)).toMatchObject({ reviewReason: 'not_sure' });
    expect(await intake(unsure)).toMatchObject({ suggested_kind: null, confidence: null });
    const other = await takeIn(await mediaOn(customer.threadId ?? ''));
    expect(await classify(other, { kind: 'agreement', confidence: 0.98 })).toMatchObject({
      reviewReason: 'kind_not_requested',
    });
    expect(await documentsOf(customer.accountId)).toEqual([]);
  });

  it('waits for a person when the sender is not the customer, however sure the answer', async () => {
    const customer = await customerProject();
    await askSurvey(customer);
    const stranger = await strangerThread(customer.accountId);
    const intakeId = await takeIn(await mediaOn(stranger));
    expect(await intake(intakeId)).toMatchObject({
      sender_is_customer: false,
      account_id: customer.accountId,
    });
    expect(await classify(intakeId, { kind: 'electricity_bill', confidence: 1 })).toMatchObject({
      reviewReason: 'sender_not_customer',
    });
    expect(await documentsOf(customer.accountId)).toEqual([]);
    // The filing definer refuses a stranger's file whatever a caller asks of it.
    const unclassified = await takeIn(await mediaOn(stranger));
    const forced = await asPrincipal(workers(), (ctx) =>
      ctx.tx.execute(
        sql`select app.document_intake_classified(${unclassified}::uuid, 'electricity_bill', 1, null,
                                                  'electricity_bill', ${newId()}::uuid)`,
      ),
    ).then(
      () => 'filed',
      () => 'refused',
    );
    expect(forced).toBe('refused');
  });

  it('is never taken for, nor filed against, another customer', async () => {
    const asked = await customerProject();
    await askSurvey(asked);
    // Another customer's chat, with no request of its own: their file is not taken in.
    const other = await customerProject();
    const theirs = await mediaOn(other.threadId ?? '');
    expect(
      await run<DocumentIntakeReceived>(workers(), receiveDocumentIntake, {
        entityId: E,
        fileId: theirs,
      }),
    ).toEqual({ outcome: 'no_request', intakeId: null });
    // A copy that names another customer than the project's is refused by the machine.
    const intakeId = await takeIn(await mediaOn(asked.threadId ?? ''));
    await asMigrator(
      (m) => m`update files set account_id = ${other.accountId}
                where id = (select masked_file_id from document_intakes where id = ${intakeId})`,
    );
    expect(
      await refusal(classify(intakeId, { kind: 'electricity_bill', confidence: 0.99 })),
    ).toMatchObject({ code: 'forbidden', reason: 'file_customer_mismatch' });
    expect(await documentsOf(other.accountId)).toEqual([]);
    expect(await documentsOf(asked.accountId)).toEqual([]);
  });

  it('files an identity paper only as one, keeping only its last four digits', async () => {
    const customer = await customerProject();
    await askSurvey(customer);
    const named = await takeIn(await mediaOn(customer.threadId ?? '', { scan: AADHAAR }));
    expect(await intake(named)).toMatchObject({ sensitive: true });
    expect(await classify(named, { kind: 'electricity_bill', confidence: 0.97 })).toMatchObject({
      reviewReason: 'identity_paper',
    });
    const paper = await takeIn(await mediaOn(customer.threadId ?? '', { scan: AADHAAR }));
    expect(await classify(paper, { kind: 'identity_proof', confidence: 0.96 })).toMatchObject({
      state: 'ready',
    });
    const [kept] = await asMigrator(
      (m) => m<{ kind: string; last4: string }[]>`
        select i.kind, i.last4 from identity_documents i
          join document_intakes d on d.document_id = i.document_id
         where d.id = ${paper}`,
    );
    expect(kept).toEqual({ kind: 'aadhaar', last4: '0123' });
    expect(await documentsOf(customer.accountId)).toEqual([
      expect.objectContaining({ kind: 'identity_proof', sensitive: true }),
    ]);
  });

  it('closes the ask once every paper it named is filed', async () => {
    const customer = await customerProject();
    const request = await askSurvey(customer);
    for (const [kind, confidence] of [
      ['electricity_bill', 0.9],
      ['site_photo', 0.91],
    ] as const) {
      const id = await takeIn(await mediaOn(customer.threadId ?? ''));
      await classify(id, { kind, confidence });
    }
    const paper = await takeIn(await mediaOn(customer.threadId ?? '', { scan: AADHAAR }));
    await classify(paper, { kind: 'identity_proof', confidence: 0.9 });
    const [row] = await asMigrator(
      (m) => m<{ close_reason: string | null }[]>`
        select close_reason from document_requests where id = ${request.id}`,
    );
    expect(row?.close_reason).toBe('fulfilled');
    // A later file finds no open ask.
    expect(
      await run<DocumentIntakeReceived>(workers(), receiveDocumentIntake, {
        entityId: E,
        fileId: await mediaOn(customer.threadId ?? ''),
      }),
    ).toEqual({ outcome: 'no_request', intakeId: null });
  });

  it('waits for a person during the trial, whatever the answer', async () => {
    const customer = await customerProject();
    await askSurvey(customer);
    const intakeId = await takeIn(await mediaOn(customer.threadId ?? ''));
    await setTrial(true);
    try {
      expect(await classify(intakeId, { kind: 'electricity_bill', confidence: 0.99 })).toEqual({
        intakeId,
        state: 'masked',
        reviewReason: 'trial',
      });
    } finally {
      await setTrial(false);
    }
    expect(await documentsOf(customer.accountId)).toEqual([]);
  });

  it('takes a file in once, and only once its checks are done', async () => {
    const customer = await customerProject();
    await askSurvey(customer);
    const checking = await mediaOn(customer.threadId ?? '', { status: 'scanning' });
    expect(
      await run<DocumentIntakeReceived>(workers(), receiveDocumentIntake, {
        entityId: E,
        fileId: checking,
      }),
    ).toEqual({ outcome: 'not_ready', intakeId: null });
    const file = await mediaOn(customer.threadId ?? '');
    const first = await run<DocumentIntakeReceived>(workers(), receiveDocumentIntake, {
      entityId: E,
      fileId: file,
    });
    expect(first.outcome).toBe('received');
    expect(
      await run<DocumentIntakeReceived>(workers(), receiveDocumentIntake, {
        entityId: E,
        fileId: file,
      }),
    ).toEqual({ outcome: 'already', intakeId: first.intakeId });
    // Its scan is recorded once, in order.
    const intakeId = first.intakeId ?? '';
    await run(workers(), scanDocumentIntake, { entityId: E, intakeId });
    expect(
      await refusal(run(workers(), scanDocumentIntake, { entityId: E, intakeId })),
    ).toMatchObject({ code: 'conflict', reason: 'document_filing_transition_not_allowed' });
  });

  it('is the platform’s alone, and of the worker’s own company', async () => {
    const customer = await customerProject();
    await askSurvey(customer);
    const intakeId = await takeIn(await mediaOn(customer.threadId ?? ''));
    const answer = { kind: 'electricity_bill', confidence: 0.99 };
    for (const who of [manager, executive, principalFor('agent:orchestrator', [E])]) {
      expect(
        await refusal(run(who, classifyDocument, { entityId: E, intakeId, answer })),
      ).toMatchObject({ code: 'forbidden', stage: 'guard' });
      expect(
        await refusal(run(who, receiveDocumentIntake, { entityId: E, fileId: newId() })),
      ).toMatchObject({ code: 'forbidden', stage: 'guard' });
    }
    // The worker of company 4 does not see company 3's document.
    expect(
      await refusal(run(workers([OTHER]), classifyDocument, { entityId: OTHER, intakeId, answer })),
    ).toMatchObject({ code: 'not_found', reason: 'document_intake_missing' });
    expect(await intake(intakeId)).toMatchObject({ state: 'masked', document_id: null });
  });
});

describe('documents.trial.set', () => {
  it('is an Executive’s, audited, and on until switched off', async () => {
    const settings = (entityId: number) =>
      asMigrator(
        (m) =>
          m<
            { trial: boolean }[]
          >`select trial from document_settings where entity_id = ${entityId}`,
      );
    await asMigrator((m) => m`delete from document_settings where entity_id = ${OTHER}`);
    expect(await settings(OTHER)).toEqual([]);
    expect(await run(executive, setDocumentTrial, { entityId: OTHER, trial: false })).toEqual({
      entityId: OTHER,
      trial: false,
    });
    expect(await settings(OTHER)).toEqual([{ trial: false }]);
    await run(executive, setDocumentTrial, { entityId: OTHER, trial: true });
    const rows = await asMigrator(
      (m) => m<{ before: Record<string, unknown>; after: Record<string, unknown> }[]>`
        select before_json as before, after_json as after from audit_logs
         where command = 'documents.trial.set' and actor_principal_id = ${executive.id}
           and aggregate_id = ${String(OTHER)}
         order by created_at`,
    );
    expect(rows.map((r) => [r.before.documentTrial, r.after.documentTrial])).toEqual([
      [true, false],
      [false, true],
    ]);
    // A Project Manager writes documents for the company, not for every company.
    expect(
      await refusal(run(manager, setDocumentTrial, { entityId: E, trial: false })),
    ).toMatchObject({ code: 'forbidden', stage: 'guard' });
  });
});
