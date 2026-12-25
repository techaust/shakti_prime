import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type DeliveredEvent,
  type DiscomPackDto,
  type DocumentDto,
  type DocumentRequestDto,
  type Principal,
  type WhatsAppWebhook,
} from '@shakti/contracts';
import { closeOutboxDb } from '@shakti/db/outbox';
import { closeWebhookDb } from '@shakti/db/webhooks';
import { createHmac } from 'node:crypto';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  inLetters,
  principalFor,
  whatsappChannel,
  whatsappCustomer,
  type WhatsAppChannelFixture,
} from '@shakti/db/testing';
import {
  beginUpload,
  completeProject,
  completeUpload,
  createAiProvider,
  deliverDocumentRequest,
  executeCommand,
  fakeModelTransport,
  fakeReply,
  fileDocument,
  memoryFileStore,
  memoryLogger,
  openSubsidy,
  prepareDiscomPack,
  readSubsidyFlow,
  requestDocuments,
  sha256Hex,
  takeInWhatsAppDocument,
  verhoeffCheckDigit,
  type AnyCommand,
} from '@shakti/domain';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import en from '../messages/en.json';
import type { PrintRenderer } from '../src/print/renderer';
import type { DocumentMasker } from '../src/workers/ocr/mask-document';
import { fieldFixture, type FieldFixture, type FieldJob } from './support/field-fixture';
import { fieldKeys, fieldSyncDeps, FieldPhone, signInPhone } from './support/field-phone';
import {
  digitsOn,
  digitsOnFile,
  expectNoHiddenDigits,
  expectNoNumberRead,
  hiddenForms,
  recordingKeyValue,
  tablesHolding,
} from './support/identity-scan';
import { coveringMasker, pdfOf, scanOf } from './support/pdf-fixtures';

// G4 point 1 (docs/runs/phase4/g4-phase4-exit.md; SECURITY §11 item 8, extended to the whole of
// Phase 4): a generated photo and an image-only PDF, each carrying a valid twelve-digit Aadhaar
// number, go through every Phase 4 path that takes a customer document, as each path runs:
//   - J3: the Project Manager's upload on the web, its checks and its filing;
//   - J7: the customer's WhatsApp photo, its checks, its take-in and the classifier, whose
//     stand-in keeps everything it is sent;
//   - J10: the PM Surya Ghar pack printed for the customer whose identity paper is filed;
//   - J11: the handover kit, with a certificate scan that carries the number;
//   - the engineer's sync pull of the projects.
// Afterwards neither the number nor its first eight digits is anywhere: every text, character and
// JSON column of the database (the outbox and the audit rows with them), the captured log lines
// and error reports, the key-value store, the file store's keys, the pages printed, the pull and
// the stand-in model's input; and OCR reads no eight of its digits off a kept copy, a picture
// the model was shown or a page printed. Only the last four are kept. The number is made up, on
// a base of this suite's own, so no other suite's rows can hold it. Where the English OCR model is
// set (`OCR_LANG_PATH`, as CI's jobs set it) the real masking step runs; elsewhere a stand-in
// covers a corner of the page, and only the searches of text run, since the pictures still carry
// the number.

const sentry = vi.hoisted(() => ({ calls: [] as unknown[] }));
vi.mock('@sentry/nextjs', () => {
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      sentry.calls.push([name, ...args]);
      return undefined;
    };
  const scope = {
    setLevel: record('setLevel'),
    setFingerprint: record('setFingerprint'),
    setTag: record('setTag'),
    setExtras: record('setExtras'),
  };
  return {
    captureException: record('captureException'),
    captureMessage: record('captureMessage'),
    flush: () => Promise.resolve(true),
    withScope: (run: (s: typeof scope) => void) => {
      run(scope);
    },
  };
});

const { handleFileUploaded } = await import('../src/workers/files/handle-file-uploaded');
const { vaultMasker } = await import('../src/workers/ocr/vault-masker');
const { renderMaskedPages } = await import('../src/workers/files/pdf-pages');
const { whatsappHandler } = await import('../src/workers/webhooks/whatsapp');
const { receiveWebhook } = await import('../src/webhooks/receive');
const { WEBHOOK_VERIFIERS } = await import('../src/webhooks/providers');
const { TEST_ORIGIN, TEST_WEBHOOK_ENV } = await import('../src/webhooks/signed-deliveries');
const { processWebhook } = await import('../src/workers/webhooks/process');
const { renderJobOf } = await import('../src/workers/pdf/job');
const { renderPdfJob } = await import('../src/workers/pdf/render-job');

const realOcr = (process.env.OCR_LANG_PATH ?? '') !== '';

const BASE = '35791246801';
const NUMBER = `${BASE}${verhoeffCheckDigit(BASE)}`;
const SPACED = `${NUMBER.slice(0, 4)} ${NUMBER.slice(4, 8)} ${NUMBER.slice(8)}`;
const HIDDEN = hiddenForms(NUMBER);
const LAST_FOUR = NUMBER.slice(8);
/** Words of the caption no masking touches (no digit): the positive control of the search. */
const MARKER = `g4 identity caption ${inLetters(newId().slice(-12))}`;

const E = 1;
/** A PDF of one page as Chromium writes its page objects: the stand-in renderer's answer. */
const PDF = new TextEncoder().encode(
  '%PDF-1.4\n1 0 obj << /Type /Pages /Count 1 >> endobj\n2 0 obj << /Type /Page >> endobj\n%%EOF\n',
);

const store = memoryFileStore('memory');
const keyValue = recordingKeyValue();
const logs = memoryLogger();
const printed: string[] = [];
const pages: string[] = [];
const pulled: string[] = [];
const transport = fakeModelTransport([fakeReply('{"kind":"identity_proof","confidence":0.95}')]);
const workers = principalFor('system:workers', [E], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
const masker = (): Promise<DocumentMasker> =>
  realOcr ? vaultMasker() : Promise.resolve(coveringMasker());

let fx: FieldFixture;
let channel: WhatsAppChannelFixture;
let rooftop: FieldJob;
let pumps: FieldJob;
let phone: FieldPhone;
/** The files and documents each path kept, by path. */
const kept: { path: string; fileId: string }[] = [];

beforeAll(async () => {
  vi.stubEnv('SENTRY_DSN', 'https://publickey@o4501.ingest.us.sentry.io/4502');
  // Every line the application prints, the JSON logger's included.
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      printed.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
    });
  }
  fx = await fieldFixture('01990000-0000-7000-8000-0000e7', E);
  channel = await whatsappChannel(E);
  const executive = await createTestPrincipal('executive', [E]);
  await asMigrator(
    (m) => m`insert into whatsapp_templates (id, entity_id, name, label, category, status, purpose,
               params, created_by)
      select ${newId()}, ${E}, 'g4_documents_requested', 'Asking for documents', 'utility',
             'approved', 'documents_requested', '["documents"]'::jsonb, ${executive.id}
       where not exists (select 1 from whatsapp_templates
                          where entity_id = ${E} and purpose = 'documents_requested')`,
  );
  const engineer = await fx.person('field_engineer', 'G4 identity engineer');
  rooftop = await fx.job({ assignees: [engineer.userId], steps: [], flow: 'surya_ghar' });
  pumps = await fx.job({ assignees: [engineer.userId], steps: [] });
  const field = await fieldKeys();
  const signedIn = await signInPhone(field, {
    userId: engineer.userId,
    roleKey: 'field_engineer',
    entityIds: [E],
  });
  phone = new FieldPhone(signedIn, () => fieldSyncDeps(field, keyValue, logs));
});

afterAll(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await fx.remove();
  await closeOutboxDb();
  await closeWebhookDb();
  await closeDb();
});

const options = { drawnFor: undefined, hosted: false, logger: logs };

function run<T>(who: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return executeCommand(who, { entityIds: [E] }, command, input, options) as Promise<T>;
}

/** The file checks of `purpose`, delivered until they finish, as the event worker runs them. */
async function checks(fileId: string, purpose: 'customer_document' | 'whatsapp_media') {
  let payload: DeliveredEvent['payload'] = { purpose, v: 1 };
  for (let delivery = 0; delivery < 20; delivery += 1) {
    const outcome = await handleFileUploaded(
      {
        id: newId(),
        sequence: '1',
        type: 'files.file.uploaded',
        entityId: E,
        aggregateType: 'file',
        aggregateId: fileId,
        payload,
      },
      { store, principal: workers, hosted: false, masker, logger: logs },
    );
    if (outcome.status !== 'masking') return outcome;
    payload = { purpose, maskedPages: outcome.maskedPages, v: 1 };
  }
  throw new Error('the checks did not finish');
}

/** J3: the Project Manager's upload for `accountId`, as the Documents tab makes it, then checked. */
async function uploadOnWeb(
  bytes: Uint8Array,
  contentType: 'image/jpeg' | 'application/pdf',
  name: string,
  accountId: string,
): Promise<string> {
  const slot = await executeCommand(
    fx.office,
    { entityIds: [E] },
    beginUpload,
    {
      entityId: E,
      purpose: 'customer_document',
      name,
      contentType,
      size: bytes.length,
      sha256: sha256Hex(bytes),
      bucket: store.bucket,
      accountId,
    },
    options,
  );
  await store.put(slot.key, bytes, contentType);
  await executeCommand(
    fx.office,
    { entityIds: [E] },
    completeUpload,
    {
      fileId: slot.fileId,
      purpose: 'customer_document',
      stored: { size: bytes.length, sha256: sha256Hex(bytes) },
    },
    options,
  );
  expect(await checks(slot.fileId, 'customer_document')).toEqual({ status: 'ready' });
  // The upload's own bytes are gone: only the checked copy is kept.
  expect(store.objects.has(slot.key)).toBe(false);
  return slot.fileId;
}

/** A photo of a paper that carries the number, drawn from a PDF page. */
async function photoOfNumber(heading: string): Promise<Uint8Array> {
  const [photo] = await renderMaskedPages(await pdfOf([`${heading} ${SPACED}`]));
  if (photo === undefined) throw new Error('no photo');
  return photo;
}

/** The newest print request of `aggregateId`, as the outbox delivers it. */
async function printRequestOf(aggregateType: string, aggregateId: string): Promise<DeliveredEvent> {
  const [row] = await asOutboxPublisher(
    (p) => p<{ id: string; sequence: string; payload_json: Record<string, unknown> }[]>`
      select id, sequence::text, payload_json from outbox_events
       where aggregate_id = ${aggregateId} and type = 'print.document.requested'
       order by sequence desc limit 1`,
  );
  if (row === undefined) throw new Error(`no print request for ${aggregateId}`);
  return {
    id: row.id,
    sequence: row.sequence,
    type: 'print.document.requested',
    entityId: E,
    aggregateType,
    aggregateId,
    payload: { ...row.payload_json, v: 1 },
  };
}

/** The render worker, with Chromium's stand-in keeping each page it is given. */
function print(event: DeliveredEvent) {
  const renderer: PrintRenderer = {
    renderPdf: (html) => {
      pages.push(html);
      return Promise.resolve(Buffer.from(PDF));
    },
    renderLabel: () => Promise.reject(new Error('no labels here')),
    renderImage: () => Promise.reject(new Error('no images here')),
    connected: () => true,
    close: () => Promise.resolve(),
  };
  return renderPdfJob(renderJobOf(event), {
    principal: workers,
    requestId: newId(),
    store,
    cipher: undefined,
    renderer: () => Promise.resolve(renderer),
    hosted: false,
    logger: logs,
  });
}

/** A delivery of one change to the company's number, as Meta sends it. */
function delivery(value: { messages: unknown[] }): WhatsAppWebhook {
  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'waba-test',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: {
                display_phone_number: '919000000001',
                phone_number_id: channel.phoneNumberId,
              },
              ...value,
            },
          },
        ],
      },
    ],
  };
}

describe('an identity number through every Phase 4 path (SECURITY §11 item 8)', () => {
  it('J3: keeps the identity paper uploaded on the web only masked, with its last four digits', async () => {
    const photo = await photoOfNumber('Aadhaar No');
    const fileId = await uploadOnWeb(
      photo,
      'image/jpeg',
      `aadhaar ${SPACED}.jpg`,
      rooftop.accountId,
    );
    const document = await run<DocumentDto>(fx.office, fileDocument, {
      entityId: E,
      accountId: rooftop.accountId,
      fileId,
      kind: 'identity_proof',
      requirementKey: 'identity_proof',
    });
    expect(document.sensitive).toBe(true);
    if (realOcr) expect(document.lastFour).toEqual([{ kind: 'aadhaar', lastFour: LAST_FOUR }]);
    kept.push({ path: 'J3 photo', fileId });
  }, 180_000);

  it('J3 and J11: keeps a scan carrying the number as an identity paper only, which no kit prints', async () => {
    // A scan that shows the customer's number, uploaded as their commissioning report. (The words
    // are the masking step's own test page: a page it cannot place the number on is refused.)
    const scan = await scanOf(`Aadhaar No ${SPACED}`);
    const fileId = await uploadOnWeb(
      scan,
      'application/pdf',
      'commissioning scan.pdf',
      pumps.accountId,
    );
    const filing = {
      entityId: E,
      accountId: pumps.accountId,
      fileId,
      kind: 'commissioning_report',
      requirementKey: 'commissioning_report',
    };
    // The masking step found an identity number on it: it is filed as an identity paper or not at
    // all. (Where the stand-in masks, nothing was found, and it is filed as it was given.)
    if (realOcr) {
      await expect(run(fx.office, fileDocument, filing)).rejects.toMatchObject({
        details: { reason: 'document_identity_kind' },
      });
    }
    const document = await run<DocumentDto>(
      fx.office,
      fileDocument,
      realOcr ? { ...filing, kind: 'identity_proof', requirementKey: 'identity_proof' } : filing,
    );
    expect(document.sensitive).toBe(realOcr);
    kept.push({ path: 'J3 scan', fileId });

    // The engineer's phone pulls both projects before the handover.
    await phone.pull();
    pulled.push(JSON.stringify([...phone.held.entries()]));
    expect(phone.held.has(`projects:${pumps.id}`)).toBe(true);
    expect(phone.held.has(`projects:${rooftop.id}`)).toBe(true);

    await run(fx.office, completeProject, { entityId: E, projectId: pumps.id });
    const [handover] = await asMigrator(
      (m) => m<{ id: string }[]>`select id from project_handovers where project_id = ${pumps.id}`,
    );
    const before = pages.length;
    await print(await printRequestOf('project_handover', handover?.id ?? ''));
    expect(pages.length).toBe(before + 1);
    // An identity paper is never a certificate of the kit: the kit has no such page.
    if (realOcr) {
      expect(pages.at(-1)).not.toContain(en.print.handoverKit.certificates.commissioning_report);
    }
  }, 300_000);

  it('J7: takes the customer’s WhatsApp photo in masked, and the classifier is shown only the masked copy', async () => {
    const customer = await whatsappCustomer(E);
    const job = await fx.job({ assignees: [], steps: [], accountId: customer.accountId });
    const threadId = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id,
                   contact_phone_id, last_inbound_at, created_by)
          values (${threadId}, ${E}, ${channel.channelId}, ${customer.waId}, ${customer.accountId},
                  ${customer.phoneId}, now() - interval '2 hours', ${customer.owner.id})`;
        await tx`insert into consents (id, contact_id, channel, purpose, source, text_version, given_at, created_by)
          values (${newId()}, ${customer.contactId}, 'whatsapp', 'service', 'whatsapp_opt_in', 'v1',
                  now() - interval '1 day', ${customer.owner.id})`;
      }),
    );
    const request = await run<DocumentRequestDto>(fx.office, requestDocuments, {
      entityId: E,
      projectId: job.id,
      stepKey: 'survey',
    });
    await run(workers, deliverDocumentRequest, {
      entityId: E,
      requestId: request.id,
      documents: 'a photo of your ID card',
    });

    // The customer sends the photo with the number typed in its caption too.
    const photo = await photoOfNumber('Aadhaar');
    const handle = whatsappHandler({
      keyValue,
      now: () => new Date(),
      ingestLead: () => Promise.resolve(null),
      downloadMedia: () => Promise.resolve({ bytes: photo, contentType: 'image/jpeg' }),
      store,
      logger: logs,
    });
    // Meta's delivery reaches the WhatsApp route as it does live: signed, stored once in
    // `webhook_inbox` as `webhook_receiver` (`app.webhook_receive()`), then processed from the
    // inbox, here by the handler above (its media download the stand-in's).
    const body = JSON.stringify(
      delivery({
        messages: [
          {
            from: customer.waId,
            id: `wamid.${newId()}`,
            timestamp: String(Math.floor(Date.now() / 1000)),
            type: 'image',
            image: {
              id: `media-${newId()}`,
              mime_type: 'image/jpeg',
              caption: `${MARKER} ${SPACED}`,
            },
          },
        ],
      }),
    );
    const processing: Promise<unknown>[] = [];
    const receive = receiveWebhook('meta_whatsapp', WEBHOOK_VERIFIERS.meta_whatsapp, {
      deps: {
        env: TEST_WEBHOOK_ENV,
        qstash: () => undefined,
        later: (task) => {
          processing.push(task());
        },
        process: (inboxId, options) =>
          processWebhook(inboxId, { ...options, handlers: { meta_whatsapp: handle } }),
      },
    });
    const answer = await receive(
      new Request(`${TEST_ORIGIN}/api/v1/webhooks/meta/whatsapp`, {
        method: 'POST',
        body,
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': `sha256=${createHmac('sha256', TEST_WEBHOOK_ENV.WHATSAPP_APP_SECRET).update(body).digest('hex')}`,
        },
      }),
    );
    expect(answer.status).toBe(200);
    await Promise.all(processing);
    expect(processing).toHaveLength(1);
    // Stored once in the inbox, with the caption's words, and processed from it.
    const inbox = await asMigrator(
      (m) => m<{ processed: boolean }[]>`
        select processed_at is not null as processed from webhook_inbox
         where provider = 'meta_whatsapp' and payload_json::text like ${`%${MARKER}%`}`,
    );
    expect(inbox).toEqual([{ processed: true }]);
    const [message] = await asMigrator(
      (m) => m<{ file_id: string | null }[]>`
        select file_id from whatsapp_messages
         where thread_id = ${threadId} and direction = 'inbound' and file_id is not null`,
    );
    const fileId = message?.file_id ?? '';
    expect(fileId).not.toBe('');
    expect(await checks(fileId, 'whatsapp_media')).toEqual({ status: 'ready' });

    const provider = createAiProvider({
      claude: transport,
      voyage: undefined,
      keyValue,
      logger: logs,
      retries: 0,
    });
    const outcome = await takeInWhatsAppDocument(E, fileId, {
      principal: workers,
      store,
      provider,
      pdfPages: renderMaskedPages,
      requestId: newId(),
      hosted: false,
      logger: logs,
    });
    expect(outcome).toMatchObject({ outcome: 'done' });
    expect(transport.requests).toHaveLength(1);
    const [intake] = await asMigrator(
      (m) => m<{ masked_file_id: string | null }[]>`
        select masked_file_id from document_intakes where source_file_id = ${fileId}`,
    );
    kept.push(
      { path: 'J7 photo', fileId },
      { path: 'J7 copy', fileId: intake?.masked_file_id ?? '' },
    );
  }, 180_000);

  it('J10: prints the PM Surya Ghar pack of the customer whose identity paper is filed without a digit of it', async () => {
    await run(fx.office, openSubsidy, { entityId: E, projectId: rooftop.id });
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update subsidy_applications
                    set state = 'portal_registration', discom = 'G4 Vidyut Vitran Nigam',
                        consumer_no = '210987650000', sanctioned_load_kw = 3
                  where project_id = ${rooftop.id}`;
      }),
    );
    const flow = await asPrincipal(fx.office, (c) => readSubsidyFlow(c.tx, E, rooftop.id));
    const gate = flow.gates.find((g) => g.gate === 'portal_registration');
    if (gate === undefined) throw new Error('no gate');
    const pack = await run<DiscomPackDto>(fx.office, prepareDiscomPack, {
      entityId: E,
      gateId: gate.id,
    });
    const before = pages.length;
    await print(await printRequestOf('discom_pack', pack.id));
    expect(pages.length).toBe(before + 1);
    expect(pages.at(-1)).toContain('G4 Vidyut Vitran Nigam');
  }, 120_000);

  it('keeps neither the number nor its first eight digits anywhere afterwards', async () => {
    expect(kept.map((k) => k.path)).toEqual(['J3 photo', 'J3 scan', 'J7 photo', 'J7 copy']);
    // The positive controls: the search reads through row security, on a business table and a
    // partition of the chat messages.
    const [project] = await asMigrator(
      (m) => m<{ project_no: string }[]>`select project_no from projects where id = ${rooftop.id}`,
    );
    const controls = await tablesHolding([MARKER, project?.project_no ?? rooftop.id]);
    expect(controls).toContain('public.projects');
    expect(controls.some((t) => t.startsWith('messaging_partitions.'))).toBe(true);

    expect(await tablesHolding(HIDDEN)).toEqual([]);
    const events = await asOutboxPublisher(
      (p) => p<{ t: string }[]>`select payload_json::text as t from outbox_events
                                 where payload_json::text like any(${HIDDEN.map((h) => `%${h}%`)})`,
    );
    expect(events).toEqual([]);
    expectNoHiddenDigits(
      [
        ...logs.entries.map((e) => JSON.stringify(e)),
        ...printed,
        JSON.stringify(sentry.calls),
        ...keyValue.written,
        [...store.objects.keys()].join('\n'),
        ...pages,
        ...pulled,
        JSON.stringify(transport.requests, (_key, value: unknown) =>
          value instanceof Uint8Array ? `[${String(value.length)} bytes]` : value,
        ),
      ].join('\n'),
      HIDDEN,
    );
    // The last four are kept, and only them.
    if (realOcr) {
      const [identity] = await asMigrator(
        (m) => m<{ last4: string }[]>`
          select i.last4 from identity_documents i join documents d on d.id = i.document_id
           where d.file_id = ${kept[0]?.fileId ?? ''}`,
      );
      expect(identity?.last4).toBe(LAST_FOUR);
    }
  });

  it.skipIf(!realOcr)(
    'reads no eight digits of the number off a kept copy, a picture the model saw or a page printed',
    async () => {
      const ids = kept.map((k) => k.fileId);
      const copies = [...store.objects.entries()].filter(([key]) =>
        ids.some((id) => key.includes(id)),
      );
      expect(copies.length).toBeGreaterThanOrEqual(3);
      for (const [, object] of copies) {
        expectNoNumberRead(await digitsOnFile(object.bytes, object.contentType), NUMBER);
      }
      for (const request of transport.requests) {
        for (const document of request.documents ?? []) {
          expectNoNumberRead(await digitsOn(document.bytes), NUMBER);
        }
      }
      const inlined = pages.flatMap((page) =>
        [...page.matchAll(/data:image\/(?:jpeg|png);base64,([A-Za-z0-9+/=]+)/g)].map(
          (m) => m[1] ?? '',
        ),
      );
      for (const image of inlined) {
        expectNoNumberRead(await digitsOn(new Uint8Array(Buffer.from(image, 'base64'))), NUMBER);
      }
    },
    600_000,
  );
});
