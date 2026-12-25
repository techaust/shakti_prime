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
import { executeCommand } from '../../src/command/execute';
import { failureOf, runCommand } from '../../src/command/run-command';
import { classifyDocument } from '../../src/commands/documents/classify';
import { unfileDocument } from '../../src/commands/documents/documents';
import {
  maskDocumentIntake,
  reserveIntakeCopy,
  receiveDocumentIntake,
  scanDocumentIntake,
} from '../../src/commands/documents/intake';
import { deliverDocumentRequest, requestDocuments } from '../../src/commands/documents/request';
import { setDocumentTrial } from '../../src/commands/documents/trial';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import {
  fileDocumentIntake,
  rejectDocumentIntake,
  viewDocumentIntake,
} from '../../src/commands/documents/queue';
import { takeInWhatsAppDocument } from '../../src/documents/take-in';
import { createAiProvider } from '../../src/ai/provider';
import { fakeModelTransport, fakeReply, ModelCallError } from '../../src/ai/transport';
import { memoryFileStore, sha256Hex } from '../../src/ports/file-store';
import { memoryKeyValue } from '../../src/ports/key-value';
import { memoryLogger } from '../../src/ports/logger';
import { storeHolding } from '../fixtures/stored-bytes';
import { readApprovalsQueue, readPaperToCheck } from '../../src/queries/projects/approvals-queue';
import { readProjectPapers } from '../../src/queries/projects/project-papers';
import { readBefore, toldOf } from '../as-read-press';
import { heldCommand, meets } from '../held-command';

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
/** Where this file's WhatsApp photos and their masked copies are kept. */
const store = memoryFileStore('test');
const workers = (entityIds: number[] = [E]): Principal => ({
  ...principalFor('system:workers', entityIds),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
});

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(
      command,
      { context, audit, outbox, fileStore: storeHolding(input), hosted: false },
      input,
    ),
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

/** The database's own refusal of a statement: its SQLSTATE and message. */
async function databaseRefusal(
  promise: Promise<unknown>,
): Promise<{ code: string; message: string }> {
  try {
    await promise;
  } catch (e) {
    const cause = (e instanceof Error && e.cause instanceof Error ? e.cause : e) as {
      code?: string;
      message?: string;
    };
    return { code: cause.code ?? 'unknown', message: cause.message ?? '' };
  }
  throw new Error('expected the statement to fail');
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
  options: {
    scan?: Record<string, unknown>;
    status?: string;
    bytes?: Uint8Array;
    pdf?: boolean;
  } = {},
): Promise<string> {
  const file = newId();
  const message = newId();
  const type = options.pdf === true ? 'application/pdf' : 'image/jpeg';
  const key = `${E}/whatsapp_media/${file}-checked.${options.pdf === true ? 'pdf' : 'jpg'}`;
  const sha = options.bytes === undefined ? SHA : sha256Hex(options.bytes);
  if (options.bytes !== undefined) await store.put(key, options.bytes, type);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                 status, scan_result, created_by)
        values (${file}, ${E}, 'whatsapp_media', ${store.bucket}, ${key},
                'photo.jpg', ${type}, ${options.bytes?.length ?? 10}, ${sha}, ${options.status ?? 'ready'},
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
      requirementKeys: ['electricity_bill', 'identity_proof'],
      // The photos are taken by our own team, so the customer is not asked for them.
      leftOut: ['site_photos'],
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
          requirementKeys: ['electricity_bill', 'identity_proof'],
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
    expect(await ask()).toMatchObject({
      requirementKeys: ['identity_proof'],
      leftOut: ['site_photos'],
    });
    await filePaper(customer, 'identity_proof');
    // Only the photos are missing, which are not the customer's to give.
    expect(await refusal(ask())).toMatchObject({
      code: 'conflict',
      reason: 'document_request_not_customers',
    });
    await filePaper(customer, 'site_photo', 'site_photos');
    expect(await refusal(ask())).toMatchObject({
      code: 'conflict',
      reason: 'document_request_nothing_missing',
    });
  });

  it('asks for the papers the page showed, not for one taken off since (AGENTS.md §5)', async () => {
    const customer = await customerProject();
    await filePaper(customer, 'electricity_bill');
    await filePaper(customer, 'site_photo', 'site_photos');
    // The step the project's Papers tab stands at.
    await asMigrator(
      (m) => m`insert into project_milestones (id, entity_id, project_id, position, key)
               values (${newId()}, ${E}, ${customer.projectId}, 1, 'survey')`,
    );
    const missing = async (ctx: Parameters<typeof readProjectPapers>[0]) => {
      const papers = await readProjectPapers(ctx, {
        entityId: E,
        projectId: customer.projectId,
      });
      return { requirementKeys: papers.missingOf.survey ?? [] };
    };
    const [bill] = await asMigrator(
      (m) => m<{ id: string }[]>`select id from documents
                where account_id = ${customer.accountId} and requirement_key = 'electricity_bill'`,
    );
    const seen = await readBefore(manager, missing, {
      by: executive,
      command: unfileDocument,
      input: { entityId: E, documentId: bill?.id, reason: 'Another customer’s bill' },
    });
    expect(seen).toEqual({ requirementKeys: ['identity_proof'] });
    const press = (shown: typeof seen) =>
      executeCommand(manager, { entityIds: [E] }, requestDocuments, {
        entityId: E,
        projectId: customer.projectId,
        stepKey: 'survey',
        seen: shown,
      });
    const told = await toldOf(press(seen));
    expect(told).toEqual({
      changed: ['requirementKeys'],
      by: null,
      at: null,
      now: { requirementKeys: ['electricity_bill', 'identity_proof'] },
    });
    const asked = await asMigrator(
      (m) => m`select id from document_requests where project_id = ${customer.projectId}`,
    );
    expect(asked).toEqual([]);
    expect(
      (await press({ requirementKeys: ['identity_proof', 'electricity_bill'] })).requirementKeys,
    ).toEqual(['electricity_bill', 'identity_proof']);
  });

  it('meets a paper being taken off: asks for those the page showed, as if it came first', async () => {
    const customer = await customerProject();
    await filePaper(customer, 'electricity_bill');
    const [bill] = await asMigrator(
      (m) => m<{ id: string }[]>`select id from documents
                where account_id = ${customer.accountId} and requirement_key = 'electricity_bill'`,
    );
    const held = await heldCommand(executive, unfileDocument, {
      entityId: E,
      documentId: bill?.id,
      reason: 'Another customer’s bill',
    });
    const met = await meets(held, () =>
      executeCommand(manager, { entityIds: [E] }, requestDocuments, {
        entityId: E,
        projectId: customer.projectId,
        stepKey: 'survey',
        seen: { requirementKeys: ['identity_proof', 'site_photos'] },
      }),
    );
    expect(met).toMatchObject({
      waited: false,
      refused: undefined,
      other: { requirementKeys: ['identity_proof'], leftOut: ['site_photos'] },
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

  it('is held for nobody while the store is asked for its copy, and waits for no erasure after', async () => {
    const customer = await customerProject();
    await askSurvey(customer);
    const taken = await run<DocumentIntakeReceived>(workers(), receiveDocumentIntake, {
      entityId: E,
      fileId: await mediaOn(customer.threadId ?? ''),
    });
    const intakeId = taken.intakeId ?? '';
    await run(workers(), scanDocumentIntake, { entityId: E, intakeId });
    const copyId = newId();
    const input = {
      entityId: E,
      intakeId,
      fileId: copyId,
      stored: {
        bucket: 'test',
        key: `${E}/customer_document/${copyId}.jpg`,
        contentType: 'image/jpeg',
        size: 10,
        sha256: SHA,
      },
    };
    await run(workers(), reserveIntakeCopy, input);
    /** Records the copy while `during` runs, from when the store is asked until it answers. */
    const mask = async (during: () => Promise<void>) => {
      const held = storeHolding(input);
      return asPrincipal(workers(), (context) =>
        runCommand(
          maskDocumentIntake,
          {
            context,
            audit,
            outbox,
            hosted: false,
            fileStore: {
              ...held,
              head: async (key) => {
                await during();
                return held.head(key);
              },
            },
          },
          input,
        ),
      );
    };
    // An erasure that holds the document and wants its copy's row next: the record gives way at once.
    let erased: Promise<unknown> = Promise.resolve();
    const holding = await refusal(
      mask(async () => {
        await new Promise<void>((documentHeld) => {
          erased = asMigrator((m) =>
            m.begin(async (tx) => {
              await tx`select 1 from document_intakes where id = ${intakeId} for update`;
              documentHeld();
              await tx`select 1 from files where id = ${copyId} for update`;
            }),
          );
        });
      }),
    );
    expect(holding.stage).toBe('handler');
    await erased;
    // Somebody else changes the document meanwhile, and does not wait.
    await mask(() =>
      asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local lock_timeout = '300ms'`;
          await tx`select 1 from document_intakes where id = ${intakeId} for update`;
        }),
      ),
    );
    expect(await intake(intakeId)).toMatchObject({ state: 'masked', masked_file_id: copyId });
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
    expect(await classify(at, { kind: 'electricity_bill', confidence: 0.85 })).toMatchObject({
      state: 'ready',
    });
    expect(await documentsOf(customer.accountId)).toHaveLength(1);
  });

  it('decides on the answer as given and stores it rounded (review L2)', async () => {
    const customer = await customerProject();
    await askSurvey(customer);
    const intakeId = await takeIn(await mediaOn(customer.threadId ?? ''));
    expect(await classify(intakeId, { kind: 'site_photo', confidence: 0.8496 })).toMatchObject({
      reviewReason: 'low_confidence',
    });
    expect(await intake(intakeId)).toMatchObject({ confidence: '0.850', document_id: null });
  });

  it('is refused by the filing definer below the threshold, whatever the command asks (review L1)', async () => {
    const customer = await customerProject();
    await askSurvey(customer);
    const intakeId = await takeIn(await mediaOn(customer.threadId ?? ''));
    const force = (confidence: number, threshold: number | null) =>
      databaseRefusal(
        asPrincipal(workers(), (ctx) =>
          ctx.tx.execute(
            sql`select app.document_intake_classified(${intakeId}::uuid, 'electricity_bill',
                                                      ${confidence}::numeric, null,
                                                      'electricity_bill', ${newId()}::uuid,
                                                      ${threshold}::numeric)`,
          ),
        ),
      );
    const below = {
      code: '42501',
      message: 'the platform files only a confidence at or above the threshold',
    };
    expect(await force(0.5, 0.85)).toEqual(below);
    expect(await force(0.99, null)).toEqual(below);
    expect(await documentsOf(customer.accountId)).toEqual([]);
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
    // The filing definer refuses a stranger's file whatever a caller asks of it (review L5).
    const unclassified = await takeIn(await mediaOn(stranger));
    expect(
      await databaseRefusal(
        asPrincipal(workers(), (ctx) =>
          ctx.tx.execute(
            sql`select app.document_intake_classified(${unclassified}::uuid, 'electricity_bill', 1,
                                                      null, 'electricity_bill', ${newId()}::uuid,
                                                      0.85)`,
          ),
        ),
      ),
    ).toEqual({
      code: '42501',
      message: 'a file from a number not of the customer is never filed by the platform',
    });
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
    // Nor is a copy's row anyone's to reserve but the worker's, of its own company, while the paper is
    // being taken in: this one is.
    const copy = newId();
    const reserved = {
      entityId: E,
      intakeId,
      fileId: copy,
      stored: {
        bucket: 'local',
        key: `${String(E)}/customer_document/${copy}.jpg`,
        contentType: 'image/jpeg',
        size: 3,
        sha256: 'b'.repeat(64),
      },
    };
    expect(await refusal(run(executive, reserveIntakeCopy, reserved))).toMatchObject({
      code: 'forbidden',
      stage: 'guard',
    });
    expect(
      await refusal(run(workers([OTHER]), reserveIntakeCopy, { ...reserved, entityId: OTHER })),
    ).toMatchObject({ code: 'conflict' });
    expect(await refusal(run(workers(), reserveIntakeCopy, reserved))).toMatchObject({
      code: 'conflict',
    });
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

describe('documents waiting for a person', () => {
  beforeAll(async () => {
    await setTrial(false);
  });

  /** A document of a fresh customer, waiting for a person for the reason the answer gives. */
  async function waiting(
    answer: { kind: string; confidence: number } | null = null,
    scan?: Record<string, unknown>,
  ): Promise<{ customer: CustomerProject; intakeId: string }> {
    const customer = await customerProject();
    await askSurvey(customer);
    const intakeId = await takeIn(await mediaOn(customer.threadId ?? '', scan ? { scan } : {}));
    await classify(intakeId, answer);
    return { customer, intakeId };
  }

  /** The papers to check of the company, as Papers and approvals lists them. */
  const papers = (who: Principal, input: { entityId?: number; cursor?: string } = {}) =>
    asPrincipal(who, (ctx) =>
      readApprovalsQueue(ctx, { side: 'todo', group: 'paper', entityId: E, ...input }),
    );

  /** The same list read to its end: earlier runs' papers wait before this one's. */
  const wholeQueue = async (who: Principal) => {
    const rows = [];
    let cursor: string | null = null;
    do {
      const page: Awaited<ReturnType<typeof papers>> = await papers(
        who,
        cursor === null ? {} : { cursor },
      );
      rows.push(...page.rows);
      cursor = page.nextCursor;
    } while (cursor !== null);
    return rows;
  };

  it('are listed oldest first for whoever writes their project, with why each waits', async () => {
    const { customer, intakeId } = await waiting({ kind: 'site_photo', confidence: 0.4 });
    const queue = await wholeQueue(manager);
    expect(queue.find((row) => row.id === intakeId)).toMatchObject({
      kind: 'paper_to_check',
      action: 'file_papers',
      projectId: customer.projectId,
      suggestedKind: 'site_photo',
      reviewReason: 'low_confidence',
    });
    const times = queue.map((row) => row.since);
    expect([...times].sort()).toEqual(times);
    expect(
      await asPrincipal(manager, (ctx) => readPaperToCheck(ctx, { entityId: E, intakeId })),
    ).toMatchObject({
      stepKey: 'survey',
      // Site photos are the engineer's to add, so the customer was not asked for them.
      askedFor: ['electricity_bill', 'identity_proof'],
      confidence: 0.4,
      mayFile: true,
    });
    // An engineer on none of the projects sees none of them.
    const theirs = await wholeQueue(engineer);
    expect(theirs.find((row) => row.id === intakeId)).toBeUndefined();
    // The project's papers count it, name what the step still lacks and say it was asked for today.
    await asMigrator(
      (m) => m`insert into project_milestones (id, entity_id, project_id, position, key, state)
               values (${newId()}, ${E}, ${customer.projectId}, 1, 'survey', 'open')`,
    );
    const tab = await asPrincipal(manager, (ctx) =>
      readProjectPapers(ctx, { entityId: E, projectId: customer.projectId }),
    );
    expect(tab.toFile).toBe(1);
    expect(tab.stepKey).toBe('survey');
    expect(tab.neededNow.map((n) => n.requirementKey).sort()).toEqual([
      'electricity_bill',
      'identity_proof',
      'site_photos',
    ]);
    expect(tab.asks).toMatchObject({ survey: { askedToday: true, outcome: 'queued' } });
  });

  it('page documents taken in the same microsecond across a page boundary, each once', async () => {
    // More than a page of copies of one waiting document, all taken in at one instant with
    // microseconds a millisecond cannot hold, and older than any other, so the first page ends
    // inside the group.
    const { intakeId } = await waiting(null);
    const made = Array.from({ length: 55 }, () => newId());
    const at = '2001-02-03T04:05:06.123456Z';
    await asMigrator((m) =>
      m.begin(async (tx) => {
        for (const id of made) {
          const [source, masked] = [newId(), newId()];
          for (const [copy, column] of [
            [source, 'source_file_id'],
            [masked, 'masked_file_id'],
          ] as const) {
            await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                        sha256, status, scan_result, created_by, account_id)
                     select ${copy}, f.entity_id, f.purpose, f.bucket, f.key || ${`-${copy}`}, f.name,
                            f.content_type, f.size, f.sha256, f.status, f.scan_result, f.created_by,
                            f.account_id
                       from files f join document_intakes i on f.id = i.${tx(column)}
                      where i.id = ${intakeId}`;
          }
          await tx`insert into document_intakes (id, entity_id, request_id, project_id, account_id,
                     thread_id, message_id, source_file_id, state, sender_is_customer, scan_clean,
                     masked_file_id, sensitive, classified_at, review_reason, created_by, created_at)
                   select ${id}, entity_id, request_id, project_id, account_id, thread_id, message_id,
                          ${source}, state, sender_is_customer, scan_clean, ${masked}, sensitive,
                          classified_at, review_reason, created_by, ${at}::timestamptz
                     from document_intakes where id = ${intakeId}`;
        }
      }),
    );
    try {
      const seen: string[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < 4; page++) {
        const queue = await papers(manager, cursor === undefined ? {} : { cursor });
        seen.push(...queue.rows.map((row) => row.id).filter((id) => made.includes(id)));
        cursor = queue.nextCursor ?? undefined;
        if (cursor === undefined || seen.length >= made.length) break;
      }
      expect(new Set(seen).size).toBe(seen.length);
      expect(seen).toHaveLength(made.length);
    } finally {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          const files = await tx<{ id: string }[]>`
            select unnest(array[source_file_id, masked_file_id]) as id
              from document_intakes where id = any(${made}::uuid[])`;
          await tx`delete from document_intakes where id = any(${made}::uuid[])`;
          await tx`delete from files where id = any(${files.map((f) => f.id)}::uuid[])`;
        }),
      );
    }
  });

  it('are filed by a person as the kind they choose, against the project’s own customer', async () => {
    const { customer, intakeId } = await waiting(null);
    const filed = await run<DocumentIntakeMoved>(manager, fileDocumentIntake, {
      entityId: E,
      intakeId,
      kind: 'electricity_bill',
      requirementKey: 'electricity_bill',
    });
    expect(filed).toEqual({ intakeId, state: 'ready', reviewReason: null });
    expect(await documentsOf(customer.accountId)).toEqual([
      expect.objectContaining({
        kind: 'electricity_bill',
        filed_by_kind: 'person',
        confidence: null,
        file_account_id: customer.accountId,
      }),
    ]);
    expect(
      await refusal(
        run(manager, fileDocumentIntake, {
          entityId: E,
          intakeId,
          kind: 'electricity_bill',
          requirementKey: null,
        }),
      ),
    ).toMatchObject({ code: 'conflict', reason: 'document_filing_transition_not_allowed' });
  });

  it('are not filed as a paper that does not take their kind: the refusal names the field', async () => {
    const { customer, intakeId } = await waiting(null);
    const refused: unknown = await run(manager, fileDocumentIntake, {
      entityId: E,
      intakeId,
      kind: 'agreement',
      requirementKey: 'electricity_bill',
    }).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(refused).toMatchObject({
      code: 'validation_failed',
      details: {
        reason: 'document_kind_not_accepted',
        issues: [{ path: 'requirementKey' }],
      },
    });
    expect(await documentsOf(customer.accountId)).toEqual([]);
    expect(await intake(intakeId)).toMatchObject({ state: 'masked' });
  });

  it('are counted for each company of the request, as the caller reads them', async () => {
    await waiting(null);
    const counts = async (who: Principal, entityId: number, entityIds = who.entityIds) =>
      (await papers({ ...who, entityIds }, { entityId })).counts.todo;
    const mine = await counts(manager, E);
    expect(mine).toBeGreaterThan(0);
    expect(await counts(executive, E)).toBe(mine);
    // No other company's papers, for a person of company 3 or a request of another company.
    await expect(counts(manager, OTHER)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(counts(executive, E, [OTHER])).rejects.toMatchObject({ code: 'forbidden' });
    // An engineer on none of the projects counts none of their papers.
    expect(await counts(engineer, E)).toBe(0);
  });

  it('file a stranger’s file only by a person', async () => {
    const customer = await customerProject();
    await askSurvey(customer);
    const intakeId = await takeIn(await mediaOn(await strangerThread(customer.accountId)));
    await classify(intakeId, { kind: 'site_photo', confidence: 0.99 });
    await run(manager, fileDocumentIntake, {
      entityId: E,
      intakeId,
      kind: 'site_photo',
      requirementKey: 'site_photos',
    });
    expect(await documentsOf(customer.accountId)).toEqual([
      expect.objectContaining({ kind: 'site_photo', filed_by_kind: 'person' }),
    ]);
  });

  it('file an identity paper only as one, and only with documents.sensitive.read', async () => {
    const { intakeId } = await waiting({ kind: 'electricity_bill', confidence: 0.9 }, AADHAAR);
    const gm = await createTestPrincipal('general_manager', [E]);
    expect(
      await refusal(
        run(gm, fileDocumentIntake, {
          entityId: E,
          intakeId,
          kind: 'identity_proof',
          requirementKey: 'identity_proof',
        }),
      ),
    ).toMatchObject({ code: 'forbidden', reason: 'document_sensitive_forbidden' });
    expect(
      await refusal(
        run(manager, fileDocumentIntake, {
          entityId: E,
          intakeId,
          kind: 'electricity_bill',
          requirementKey: 'electricity_bill',
        }),
      ),
    ).toMatchObject({ code: 'validation_failed', reason: 'document_identity_kind' });
    await run(manager, fileDocumentIntake, {
      entityId: E,
      intakeId,
      kind: 'identity_proof',
      requirementKey: 'identity_proof',
    });
    const [kept] = await asMigrator(
      (m) => m<{ last4: string }[]>`
        select i.last4 from identity_documents i
          join document_intakes d on d.document_id = i.document_id where d.id = ${intakeId}`,
    );
    expect(kept).toEqual({ last4: '0123' });
  });

  it('are rejected with a reason, their copy marked removed and its bytes sent for deletion', async () => {
    const { customer, intakeId } = await waiting({ kind: 'agreement', confidence: 0.9 });
    const moved = await run<DocumentIntakeMoved>(manager, rejectDocumentIntake, {
      entityId: E,
      intakeId,
      reason: 'Not the customer’s bill',
    });
    expect(moved.state).toBe('rejected');
    const row = await intake(intakeId);
    const [copy] = await asMigrator(
      (m) => m<{ deleted: boolean }[]>`
        select deleted_at is not null as deleted from files where id = ${row.masked_file_id ?? ''}`,
    );
    expect(copy?.deleted).toBe(true);
    const events = await asOutboxPublisher(
      (p) => p<{ type: string; payload_json: Record<string, unknown> }[]>`
        select type, payload_json from outbox_events where aggregate_id = ${intakeId}`,
    );
    expect(events).toEqual([
      {
        type: 'documents.intake.rejected',
        payload_json: expect.objectContaining({ maskedFileId: row.masked_file_id }) as unknown,
      },
    ]);
    expect(await documentsOf(customer.accountId)).toEqual([]);
  });

  it('open a masked copy, auditing each opening of an identity paper (review H1)', async () => {
    const paper = await waiting({ kind: 'identity_proof', confidence: 0.5 }, AADHAAR);
    const plain = await waiting({ kind: 'electricity_bill', confidence: 0.5 });
    const openings = async (intakeId: string) =>
      asMigrator(
        (m) => m<{ actor: string; entity_id: number; after: Record<string, unknown> }[]>`
          select actor_principal_id as actor, entity_id, after_json as after from audit_logs
           where command = 'documents.intake.view' and aggregate_id = ${intakeId}`,
      );
    const view = await run<{ intakeId: string; fileId: string; sensitive: boolean }>(
      manager,
      viewDocumentIntake,
      { entityId: E, intakeId: paper.intakeId },
    );
    expect(view).toEqual({
      intakeId: paper.intakeId,
      fileId: (await intake(paper.intakeId)).masked_file_id,
      sensitive: true,
    });
    expect(await openings(paper.intakeId)).toEqual([
      {
        actor: manager.id,
        entity_id: E,
        after: { documentKind: 'identity_proof', sensitive: true },
      },
    ]);
    // An ordinary paper opens without a row, as J3's ordinary documents do.
    await run(manager, viewDocumentIntake, { entityId: E, intakeId: plain.intakeId });
    expect(await openings(plain.intakeId)).toEqual([]);
    const gm = await createTestPrincipal('general_manager', [E]);
    expect(
      await refusal(run(gm, viewDocumentIntake, { entityId: E, intakeId: paper.intakeId })),
    ).toMatchObject({ code: 'forbidden', reason: 'document_sensitive_forbidden' });
    for (const who of [inventory, principalFor('agent:orchestrator', [E])]) {
      expect(
        await refusal(run(who, viewDocumentIntake, { entityId: E, intakeId: plain.intakeId })),
      ).toMatchObject({ code: 'forbidden', stage: 'guard' });
    }
    // A Project Manager of another company finds nothing to open.
    const otherManager = await createTestPrincipal('project_manager', [OTHER]);
    expect(
      await refusal(
        run(otherManager, viewDocumentIntake, { entityId: OTHER, intakeId: paper.intakeId }),
      ),
    ).toMatchObject({ code: 'not_found', reason: 'document_intake_missing' });
    expect(await openings(paper.intakeId)).toHaveLength(1);
  });

  it('are filed by an engineer on the project only as the customer’s owner (review M1)', async () => {
    const { customer, intakeId } = await waiting(null);
    await asMigrator(
      (m) => m`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        values (${newId()}, ${E}, ${customer.projectId}, ${engineer.id}, ${manager.id})`,
    );
    expect(
      await refusal(
        run(engineer, fileDocumentIntake, {
          entityId: E,
          intakeId,
          kind: 'electricity_bill',
          requirementKey: 'electricity_bill',
        }),
      ),
    ).toMatchObject({ code: 'forbidden' });
    expect(await intake(intakeId)).toMatchObject({ state: 'masked', document_id: null });
    // Once the engineer owns the customer in the company, J3's rule lets them file it.
    await asMigrator(
      (m) => m`update account_entities set owner_id = ${engineer.id}
                where account_id = ${customer.accountId} and entity_id = ${E}`,
    );
    await run(engineer, fileDocumentIntake, {
      entityId: E,
      intakeId,
      kind: 'electricity_bill',
      requirementKey: 'electricity_bill',
    });
    expect(await intake(intakeId)).toMatchObject({ state: 'ready' });
  });

  it('are filed and rejected only by people who write the project, of its company', async () => {
    const { intakeId } = await waiting(null);
    const file = { entityId: E, intakeId, kind: 'electricity_bill', requirementKey: null };
    const reject = { entityId: E, intakeId, reason: 'Not a bill' };
    for (const who of [inventory, principalFor('agent:orchestrator', [E]), workers()]) {
      expect(await refusal(run(who, fileDocumentIntake, file))).toMatchObject({
        code: 'forbidden',
        stage: 'guard',
      });
      expect(await refusal(run(who, rejectDocumentIntake, reject))).toMatchObject({
        code: 'forbidden',
        stage: 'guard',
      });
    }
    expect(await refusal(run(engineer, fileDocumentIntake, file))).toMatchObject({
      code: 'not_found',
      reason: 'document_intake_missing',
    });
    const otherManager = await createTestPrincipal('project_manager', [OTHER]);
    expect(
      await refusal(run(otherManager, rejectDocumentIntake, { ...reject, entityId: OTHER })),
    ).toMatchObject({ code: 'not_found', reason: 'document_intake_missing' });
    expect(await intake(intakeId)).toMatchObject({ state: 'masked' });
  });
});

describe('the worker’s take-in (messaging.media.checked)', () => {
  const PHOTO = new TextEncoder().encode('masked photo of a bill');

  beforeAll(async () => {
    await setTrial(false);
  });

  function deps(answers: (string | ModelCallError)[] | null) {
    const transport = fakeModelTransport(
      answers === null ? [] : answers.map((a) => (typeof a === 'string' ? fakeReply(a) : a)),
    );
    const provider = createAiProvider({
      claude: answers === null ? undefined : transport,
      voyage: undefined,
      keyValue: memoryKeyValue(),
      logger: memoryLogger(),
      retries: 0,
    });
    const logger = memoryLogger();
    return {
      transport,
      logger,
      deps: {
        principal: workers(),
        store,
        provider,
        pdfPages: () => Promise.resolve([]),
        requestId: newId(),
        hosted: false,
        logger,
      },
    };
  }

  /** The cause the take-in logged for leaving a paper "not sure", and the paper's state. */
  async function notSure(file: string, logger: ReturnType<typeof memoryLogger>) {
    const [row] = await asMigrator(
      (m) => m<{ state: string; review_reason: string | null }[]>`
        select state, review_reason from document_intakes where source_file_id = ${file}`,
    );
    const cause = logger.entries.find((e) => e.event === 'documents.classify_not_sure')?.fields
      .cause;
    return { ...row, cause };
  }

  it('leaves the paper for a person when the model is unavailable, not delivered for ever', async () => {
    const customer = await customerProject();
    await askSurvey(customer);
    const file = await mediaOn(customer.threadId ?? '', { bytes: PHOTO });
    const { logger, deps: d } = deps([new ModelCallError('http', { status: 503 })]);
    expect(await takeInWhatsAppDocument(E, file, d)).toMatchObject({ state: 'masked' });
    expect(await notSure(file, logger)).toEqual({
      state: 'masked',
      review_reason: 'not_sure',
      cause: 'model_unavailable',
    });
  });

  it('ends as a moved document, not tried for ever, when the customer’s details went meanwhile', async () => {
    const customer = await customerProject();
    await askSurvey(customer);
    const file = await mediaOn(customer.threadId ?? '', { bytes: PHOTO });
    const { intakeId } = await run<DocumentIntakeReceived>(workers(), receiveDocumentIntake, {
      entityId: E,
      fileId: file,
    });
    await run(workers(), scanDocumentIntake, { entityId: E, intakeId });
    // The retention rule reached the customer, whose papers may have no new file any more.
    await asMigrator(
      (m) => m`update accounts set anonymised_at = now() where id = ${customer.accountId}`,
    );
    const { transport, deps: d } = deps(['{"kind":"electricity_bill","confidence":0.9}']);
    for (let delivery = 0; delivery < 2; delivery += 1) {
      expect(await takeInWhatsAppDocument(E, file, d)).toEqual({ outcome: 'moved', intakeId });
    }
    const [copies] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from files
         where purpose = 'customer_document' and account_id = ${customer.accountId}`,
    );
    expect(copies?.n).toBe(0);
    expect(transport.requests).toHaveLength(0);
  });

  it('leaves the paper for a person when its copy cannot be read back', async () => {
    const customer = await customerProject();
    await askSurvey(customer);
    const file = await mediaOn(customer.threadId ?? '', { bytes: PHOTO });
    const { logger, transport, deps: d } = deps(['{"kind":"electricity_bill","confidence":0.9}']);
    const unreadable: typeof store = {
      ...store,
      get: (key) =>
        key.includes('/customer_document/') ? Promise.resolve(undefined) : store.get(key),
    };
    expect(await takeInWhatsAppDocument(E, file, { ...d, store: unreadable })).toMatchObject({
      state: 'masked',
    });
    expect(await notSure(file, logger)).toEqual({
      state: 'masked',
      review_reason: 'not_sure',
      cause: 'copy_unreadable',
    });
    expect(transport.requests).toHaveLength(0);
  });

  it('leaves a PDF for a person when its pages cannot be drawn, drawing only those it reads', async () => {
    const customer = await customerProject();
    await askSurvey(customer);
    const file = await mediaOn(customer.threadId ?? '', { bytes: PHOTO, pdf: true });
    const { logger, transport, deps: d } = deps(['{"kind":"electricity_bill","confidence":0.9}']);
    const asked: number[] = [];
    const broken = {
      ...d,
      pdfPages: (_bytes: Uint8Array, limit: number) => {
        asked.push(limit);
        return Promise.reject(new Error('not a PDF the renderer reads'));
      },
    };
    expect(await takeInWhatsAppDocument(E, file, broken)).toMatchObject({ state: 'masked' });
    expect(asked).toEqual([2]);
    expect(await notSure(file, logger)).toEqual({
      state: 'masked',
      review_reason: 'not_sure',
      cause: 'nothing_to_show',
    });
    expect(transport.requests).toHaveLength(0);
  });

  it('files a sure answer read on the masked copy alone, once however often delivered', async () => {
    const customer = await customerProject();
    await askSurvey(customer);
    const file = await mediaOn(customer.threadId ?? '', { bytes: PHOTO });
    const { transport, deps: d } = deps(['{"kind":"electricity_bill","confidence":0.94}']);
    expect(await takeInWhatsAppDocument(E, file, d)).toMatchObject({
      outcome: 'done',
      state: 'ready',
    });
    const [request] = transport.requests;
    expect(request?.documents).toEqual([{ mediaType: 'image/jpeg', bytes: PHOTO }]);
    const row = await intake(
      (
        await asMigrator(
          (m) => m<{ id: string }[]>`
        select id from document_intakes where source_file_id = ${file}`,
        )
      )[0]?.id ?? '',
    );
    const [copy] = await asMigrator(
      (m) => m<{ key: string; purpose: string }[]>`
        select key, purpose from files where id = ${row.masked_file_id ?? ''}`,
    );
    expect(copy?.purpose).toBe('customer_document');
    expect(await store.get(copy?.key ?? '')).toEqual(PHOTO);
    // A redelivery asks the model nothing and files nothing twice.
    expect(await takeInWhatsAppDocument(E, file, d)).toMatchObject({ state: 'ready' });
    expect(transport.requests).toHaveLength(1);
    expect(await documentsOf(customer.accountId)).toHaveLength(1);
  });

  it('leaves the document for a person when no model is set up here', async () => {
    const customer = await customerProject();
    await askSurvey(customer);
    const file = await mediaOn(customer.threadId ?? '', { bytes: PHOTO });
    expect(await takeInWhatsAppDocument(E, file, deps(null).deps)).toMatchObject({
      state: 'masked',
    });
    const [row] = await asMigrator(
      (m) => m<{ review_reason: string }[]>`
        select review_reason from document_intakes where source_file_id = ${file}`,
    );
    expect(row?.review_reason).toBe('not_sure');
  });

  it('does nothing with a file on a chat with no open ask', async () => {
    const customer = await customerProject();
    const file = await mediaOn(customer.threadId ?? '', { bytes: PHOTO });
    const { transport, deps: d } = deps(['{"kind":"electricity_bill","confidence":0.94}']);
    expect(await takeInWhatsAppDocument(E, file, d)).toEqual({ outcome: 'no_request' });
    expect(transport.requests).toHaveLength(0);
  });
});
