import { newId, type Principal, type WhatsAppWebhook } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  testPhone,
  testTag,
  whatsappChannel,
  type WhatsAppChannelFixture,
  whatsappCustomer,
} from '@shakti/db/testing';
import {
  activeWhatsAppNumber,
  archiveEntityChannel,
  claimWhatsAppMessage,
  executeCommand,
  executeQuery,
  ingestIdempotencyKey,
  memoryFileStore,
  memoryKeyValue,
  qualityIsLow,
  recordWhatsAppOptOut,
  readWhatsAppThread,
  recordInboundWhatsApp,
  recordQuality,
  recordWhatsAppSend,
  restoreEntityChannel,
  setEntityChannel,
  sendWhatsAppMessage,
  type KeyValue,
  WORKSHOP_DEFAULTS,
} from '@shakti/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { ProviderError } from '../src/integrations/http';
import { readThreadView } from '../src/screens/messaging/thread-view';
import { MediaTooLarge } from '../src/integrations/whatsapp/media';
import type { WhatsAppClient } from '../src/integrations/whatsapp/client';
import { systemWorkersPrincipal } from '../src/workers/events/system-principal';
import { handleFileUploaded } from '../src/workers/files/handle-file-uploaded';
import { mp4, oggOpus } from '../src/workers/files/recording-samples';
import { sendQueuedMessage } from '../src/workers/messaging/send';
import type { DocumentMasker } from '../src/workers/ocr/mask-document';
import {
  whatsappHandler,
  type WhatsAppHandlerDeps,
  type WhatsAppIngestCall,
} from '../src/workers/webhooks/whatsapp';
import { ingestThroughCommand } from '../src/workers/webhooks/whatsapp-deps';

// W1 on real Postgres (docs/03-roadmap-appendix/phase2.md §6.1): the `meta_whatsapp` handler
// given recorded-shape deliveries, and the messaging worker with a fake WhatsApp client. Company 1
// and company 2 each have their WhatsApp number; every customer is new on each run.

/** The Concierge's setting for company 1 here: switched on with a spending limit (A3). */
const CONCIERGE_SETTING = newId();

/** Sets the Concierge on or off for company 1, with a spending limit. */
async function concierge(enabled: boolean, createdBy: string): Promise<void> {
  await asMigrator(async (m) => {
    await m`delete from agent_configs where agent = 'agent:concierge' and action_type is null
             and entity_id = 1`;
    await m`insert into agent_configs (id, agent, action_type, entity_id, daily_spend_cap_paise, enabled, created_by)
             values (${CONCIERGE_SETTING}, 'agent:concierge', null, 1, 10000, ${enabled}, ${createdBy})`;
  });
}

let executiveId: string;

afterAll(async () => {
  await asMigrator((m) => m`delete from agent_configs where id = ${CONCIERGE_SETTING}`);
  await closeDb();
});

let one: WhatsAppChannelFixture;
let two: WhatsAppChannelFixture;
let welcome: string;

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

beforeAll(async () => {
  one = await whatsappChannel(1);
  two = await whatsappChannel(2);
  const exec = await createTestPrincipal('executive', [1]);
  // Company 1's welcome and STOP confirmation, approved, unless a suite registered them already.
  await asMigrator(async (m) => {
    for (const [name, purpose] of [
      ['w1_web_welcome', 'welcome'],
      ['w1_web_stop_note', 'opt_out_confirmation'],
    ] as const) {
      await m`insert into whatsapp_templates (id, entity_id, name, label, category, status, purpose, created_by)
        values (${newId()}, 1, ${name}, ${name}, 'utility', 'approved', ${purpose}, ${exec.id})
        on conflict do nothing`;
    }
    await m`update whatsapp_templates set status = 'approved' where entity_id = 1 and purpose is not null`;
  });
  const [row] = await asMigrator(
    (m) => m<{ name: string }[]>`select name from whatsapp_templates
                                   where entity_id = 1 and purpose = 'welcome'`,
  );
  welcome = row?.name ?? '';
  // The Concierge answers company 1's chats: switched on with a spending limit.
  executiveId = exec.id;
  await concierge(true, executiveId);
});

function deps(over: Partial<WhatsAppHandlerDeps> = {}): WhatsAppHandlerDeps & {
  calls: WhatsAppIngestCall[];
} {
  const calls: WhatsAppIngestCall[] = [];
  return {
    keyValue: memoryKeyValue(),
    now: () => new Date(),
    ingestLead: (call) => {
      calls.push(call);
      return Promise.resolve(null);
    },
    downloadMedia: undefined,
    store: undefined,
    calls,
    ...over,
  };
}

const context = () => ({ inboxId: newId(), requestId: newId(), attempts: 1 });
const seconds = (at = Date.now()) => String(Math.floor(at / 1000));

/** A delivery of one change to a company number: messages and statuses as Meta sends them. */
function delivery(
  phoneNumberId: string,
  value: { messages?: unknown[]; statuses?: unknown[]; contacts?: unknown[] },
): WhatsAppWebhook {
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
              metadata: { display_phone_number: '919000000001', phone_number_id: phoneNumberId },
              ...value,
            },
          },
        ],
      },
    ],
  };
}

const text = (from: string, body: string, id = `wamid.${newId()}`) => ({
  from,
  id,
  timestamp: seconds(),
  type: 'text',
  text: { body },
});

async function threadsOf(waId: string) {
  return asMigrator(
    (m) => m<
      {
        id: string;
        entity_id: number;
        account_id: string | null;
        handled_by: string;
        handoff_reason: string | null;
        opted_out_at: Date | null;
      }[]
    >`select id, entity_id, account_id, handled_by, handoff_reason, opted_out_at from whatsapp_threads
          where wa_id = ${waId} order by entity_id`,
  );
}

async function messagesOf(threadId: string) {
  return asMigrator(
    (m) => m<
      {
        id: string;
        direction: string;
        kind: string;
        template_name: string | null;
        file_id: string | null;
        status: string | null;
      }[]
    >`select id, direction, kind, template_name, file_id, status from whatsapp_messages
          where thread_id = ${threadId} order by created_at, id`,
  );
}

/** The number of a company's channel, as Meta's quality events and the rating's key name it. */
async function numberOf(channelId: string): Promise<string> {
  const [row] = await asMigrator(
    (m) =>
      m<{ number_e164: string }[]>`select number_e164 from entity_channels where id = ${channelId}`,
  );
  return row?.number_e164 ?? '';
}

/** Meta's word on a number, as its quality events carry it. */
const qualityEvent = (number: string, event: string, limit?: string): WhatsAppWebhook => ({
  object: 'whatsapp_business_account',
  entry: [
    {
      id: 'waba-test',
      changes: [
        {
          field: 'phone_number_quality_update',
          value: {
            display_phone_number: number.slice(1),
            event,
            ...(limit === undefined ? {} : { current_limit: limit }),
          },
        },
      ],
    },
  ],
});

describe('the meta_whatsapp handler', () => {
  it('records a message in the company of the number it was sent to, and never in another', async () => {
    const customer = await whatsappCustomer(1);
    const d = deps();
    const handle = whatsappHandler(d);
    expect(
      await handle(
        delivery(one.phoneNumberId, { messages: [text(customer.waId, 'Hi')] }),
        context(),
      ),
    ).toEqual({
      entityId: 1,
    });
    // The same customer writes to company 2's number: company 2 has no such customer, so its own
    // chat opens unmatched there and goes to the intake; company 1's chat is untouched.
    expect(
      await handle(
        delivery(two.phoneNumberId, { messages: [text(customer.waId, 'Hi')] }),
        context(),
      ),
    ).toEqual({
      entityId: 2,
    });
    const threads = await threadsOf(customer.waId);
    expect(threads.map((t) => [t.entity_id, t.account_id])).toEqual([
      [1, customer.accountId],
      [2, null],
    ]);
    expect(
      (await messagesOf(threads[0]?.id ?? '')).filter((m) => m.direction === 'inbound'),
    ).toHaveLength(1);
    expect(d.calls.map((c) => c.input.entityId)).toEqual([2]);
  });

  it('records nothing for a number of no company, with a code on the delivery', async () => {
    const waId = `91${testPhone()}`;
    expect(
      await whatsappHandler(deps())(
        delivery('no-such-number', { messages: [text(waId, 'Hi')] }),
        context(),
      ),
    ).toEqual({ entityId: null, code: 'whatsapp_number_unknown' });
    expect(await threadsOf(waId)).toEqual([]);
  });

  it('keeps the code where another company’s message of the same delivery went through', async () => {
    const [here, nobody] = [await whatsappCustomer(1), `91${testPhone()}`];
    const known = delivery(one.phoneNumberId, { messages: [text(here.waId, 'Hi')] });
    const lost = delivery('no-such-number', { messages: [text(nobody, 'Hello?')] });
    const handle = whatsappHandler(deps());
    expect(await handle({ ...known, entry: [...known.entry, ...lost.entry] }, context())).toEqual({
      entityId: 1,
      code: 'whatsapp_number_unknown',
    });
    expect(await threadsOf(nobody)).toEqual([]);
    expect(await threadsOf(here.waId)).toHaveLength(1);
  });

  it('stores a repeated message once, and sends the welcome once on the first message', async () => {
    const customer = await whatsappCustomer(1);
    const handle = whatsappHandler(deps());
    const first = text(customer.waId, 'Is the 5 HP pump in stock?');
    await handle(delivery(one.phoneNumberId, { messages: [first] }), context());
    await handle(delivery(one.phoneNumberId, { messages: [first] }), context());
    await handle(
      delivery(one.phoneNumberId, { messages: [text(customer.waId, 'And the price?')] }),
      context(),
    );
    const [thread] = await threadsOf(customer.waId);
    const messages = await messagesOf(thread?.id ?? '');
    expect(messages.filter((m) => m.direction === 'inbound')).toHaveLength(2);
    expect(messages.filter((m) => m.direction === 'outbound').map((m) => m.template_name)).toEqual([
      welcome,
    ]);
  });

  it('greets a new customer whose first word is START, and lifts a STOP by it without a greeting', async () => {
    const customer = await whatsappCustomer(1);
    const handle = whatsappHandler(deps());
    const say = (words: string) =>
      handle(delivery(one.phoneNumberId, { messages: [text(customer.waId, words)] }), context());
    const sent = async () => {
      const [thread] = await threadsOf(customer.waId);
      return {
        stopped: thread?.opted_out_at !== null,
        kinds: (await messagesOf(thread?.id ?? ''))
          .filter((m) => m.direction === 'outbound')
          .map((m) => m.kind),
      };
    };
    await say('START');
    expect(await sent()).toEqual({ stopped: false, kinds: ['template'] });
    await say('STOP');
    expect(await sent()).toEqual({ stopped: true, kinds: ['template', 'system'] });
    // WhatsApp gives a time in whole seconds, and a START of the same second is not after the STOP.
    await new Promise((done) => setTimeout(done, 1_100));
    await say('START');
    expect(await sent()).toEqual({ stopped: false, kinds: ['template', 'system'] });
  });

  it('opts a number out on STOP and queues the one confirmation; HUMAN hands the chat to people', async () => {
    const customer = await whatsappCustomer(1);
    const handle = whatsappHandler(deps());
    await handle(
      delivery(one.phoneNumberId, { messages: [text(customer.waId, 'HUMAN')] }),
      context(),
    );
    let [thread] = await threadsOf(customer.waId);
    expect(thread?.handled_by).toBe('people');
    // HUMAN as the first word: people answer, so no welcome.
    expect((await messagesOf(thread?.id ?? '')).filter((m) => m.direction === 'outbound')).toEqual(
      [],
    );
    await handle(
      delivery(one.phoneNumberId, { messages: [text(customer.waId, 'Band karo')] }),
      context(),
    );
    await handle(
      delivery(one.phoneNumberId, { messages: [text(customer.waId, 'stop')] }),
      context(),
    );
    [thread] = await threadsOf(customer.waId);
    expect(thread?.opted_out_at).not.toBeNull();
    expect(
      (await messagesOf(thread?.id ?? ''))
        .filter((m) => m.direction === 'outbound')
        .map((m) => m.kind),
    ).toEqual(['system']);
  });

  it('gives a number no customer holds to the intake with I1’s input, and matches the chat to the customer it made', async () => {
    const waId = `91${testPhone()}`;
    let made: string | undefined;
    const d = deps({
      ingestLead: async (call) => {
        const customer = await whatsappCustomer(1, { e164: call.input.contact.phone });
        made = customer.accountId;
        return { accountId: customer.accountId };
      },
    });
    const message = {
      ...text(waId, 'I saw your ad'),
      referral: { ctwa_clid: 'ARAkLkA8rmlFeiCktEJQ', source_type: 'ad', source_id: '120000000001' },
    };
    const calls: WhatsAppIngestCall[] = [];
    const recording: WhatsAppHandlerDeps = {
      ...d,
      ingestLead: (call) => {
        calls.push(call);
        return d.ingestLead(call);
      },
    };
    await whatsappHandler(recording)(
      delivery(one.phoneNumberId, {
        messages: [message],
        contacts: [{ wa_id: waId, profile: { name: 'Ramesh' } }],
      }),
      context(),
    );
    expect(calls).toEqual([
      {
        input: {
          entityId: 1,
          channel: 'whatsapp',
          pipelineKey: 'farmer_pumps',
          externalId: message.id,
          contact: { name: 'Ramesh', phone: `+${waId}` },
          attribution: {
            ctwaClid: 'ARAkLkA8rmlFeiCktEJQ',
            referralSourceId: '120000000001',
            referralSourceType: 'ad',
          },
        },
        idempotencyKey: ingestIdempotencyKey('whatsapp', message.id),
      },
    ]);
    const [thread] = await threadsOf(waId);
    expect(thread?.account_id).toBe(made);
  });

  it('makes one WhatsApp lead through I1’s crm.lead.ingest for a number no customer holds, though the message comes twice', async () => {
    const waId = `91${testPhone()}`;
    const handle = whatsappHandler(deps({ ingestLead: ingestThroughCommand }));
    const payload = delivery(one.phoneNumberId, {
      messages: [text(waId, 'Solar pump ka rate batao')],
      contacts: [{ wa_id: waId, profile: { name: 'Suresh' } }],
    });
    await handle(payload, context());
    await handle(payload, context());
    const leads = await asMigrator(
      (m) => m<{ source: string; entity_id: number; account_id: string }[]>`
        select ls.code as source, o.entity_id, o.account_id from opportunities o
          join lead_sources ls on ls.id = o.source_id
          join account_contacts ac on ac.account_id = o.account_id
          join contact_phones cp on cp.contact_id = ac.contact_id
         where cp.e164 = ${`+${waId}`}`,
    );
    expect(leads).toHaveLength(1);
    expect(leads[0]).toMatchObject({ source: 'whatsapp', entity_id: 1 });
    const [thread] = await threadsOf(waId);
    expect(thread?.account_id).toBe(leads[0]?.account_id);
  });

  it('keeps a customer’s photo as a file of their own chat, waiting for its checks, once', async () => {
    const customer = await whatsappCustomer(1);
    const store = memoryFileStore();
    const downloads: string[] = [];
    const handle = whatsappHandler(
      deps({
        store,
        downloadMedia: (mediaId) => {
          downloads.push(mediaId);
          return Promise.resolve({ bytes: PNG, contentType: 'image/png' });
        },
      }),
    );
    const photo = {
      from: customer.waId,
      id: `wamid.${newId()}`,
      timestamp: seconds(),
      type: 'image',
      image: { id: 'media-1', mime_type: 'image/png', caption: 'My bill' },
    };
    await handle(delivery(one.phoneNumberId, { messages: [photo] }), context());
    await handle(delivery(one.phoneNumberId, { messages: [photo] }), context());
    const [thread] = await threadsOf(customer.waId);
    const inbound = (await messagesOf(thread?.id ?? '')).filter((m) => m.direction === 'inbound');
    expect(inbound).toHaveLength(1);
    const fileId = inbound[0]?.file_id ?? '';
    expect(fileId).not.toBe('');
    const [file] = await asMigrator(
      (m) => m<{ purpose: string; status: string; entity_id: number }[]>`
        select purpose, status, entity_id from files where id = ${fileId}`,
    );
    expect(file).toEqual({ purpose: 'whatsapp_media', status: 'scanning', entity_id: 1 });
    expect(store.objects.size).toBe(1);
    // Kept once: a repeat finds the file and downloads nothing.
    expect(downloads).toEqual(['media-1']);
    // Read with its chat: the customer's owner reads it, a caller of another team does not.
    const sees = (who: Principal) =>
      asPrincipal(
        who,
        async ({ tx }) => (await tx.execute(sql`select id from files where id = ${fileId}`)).length,
      );
    expect(await sees(customer.owner)).toBe(1);
    expect(await sees(await createTestPrincipal('tele_caller_cc', [1]))).toBe(0);
  });

  it('keeps one file when two deliveries of a photo run at once, even if the checks finish between them', async () => {
    const customer = await whatsappCustomer(1);
    const store = memoryFileStore();
    const photo = {
      from: customer.waId,
      id: `wamid.${newId()}`,
      timestamp: seconds(),
      type: 'image',
      image: { id: 'media-twice', mime_type: 'image/png' },
    };
    // The slow delivery: it reads the message (no file yet), then waits inside its download.
    let started: () => void = () => undefined;
    const inDownload = new Promise<void>((resolve) => {
      started = resolve;
    });
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const slow = whatsappHandler(
      deps({
        store,
        downloadMedia: async () => {
          started();
          await released;
          return { bytes: PNG, contentType: 'image/png' };
        },
      }),
    )(delivery(one.phoneNumberId, { messages: [photo] }), context());
    await inDownload;
    // The other delivery keeps the file, and its checks mask it and delete the original.
    await whatsappHandler(
      deps({
        store,
        downloadMedia: () => Promise.resolve({ bytes: PNG, contentType: 'image/png' }),
      }),
    )(delivery(one.phoneNumberId, { messages: [photo] }), context());
    const [thread] = await threadsOf(customer.waId);
    const fileId = (await messagesOf(thread?.id ?? '')).find(
      (m) => m.direction === 'inbound',
    )?.file_id;
    const [kept] = await asMigrator(
      (m) => m<{ key: string }[]>`select key from files where id = ${fileId ?? ''}`,
    );
    const masked = (kept?.key ?? '').replace(/\.png$/, '-masked.png');
    await store.put(masked, PNG, 'image/png');
    await store.delete(kept?.key ?? '');
    await asPrincipal(systemWorkersPrincipal(1), ({ tx }) =>
      tx.execute(
        sql`update files set key = ${masked}, status = 'ready' where id = ${fileId ?? ''}::uuid`,
      ),
    );
    // The slow delivery finishes: its attach is refused and what it stored is deleted.
    release();
    await slow;
    expect([...store.objects.keys()]).toEqual([masked]);
    const after = (await messagesOf(thread?.id ?? '')).find((m) => m.direction === 'inbound');
    expect(after?.file_id).toBe(fileId);
    const [files] = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from files
                                 where purpose = 'whatsapp_media' and key like ${`%${fileId ?? ''}%`}`,
    );
    expect(files?.n).toBe(1);
  });

  /** A voice note, a video or a sticker sent by a new customer, kept and then checked. */
  async function sentFile(
    type: 'audio' | 'video' | 'sticker',
    mimeType: string,
    bytes: Uint8Array,
    caption?: string,
  ) {
    const customer = await whatsappCustomer(1);
    const store = memoryFileStore();
    const downloads: string[] = [];
    const message = {
      from: customer.waId,
      id: `wamid.${newId()}`,
      timestamp: seconds(),
      type,
      [type]: { id: `media-${type}`, mime_type: mimeType, ...(caption && { caption }) },
    };
    const handle = whatsappHandler(
      deps({
        store,
        // As once the owner decides that videos are kept.
        keepVideos: true,
        downloadMedia: (mediaId) => {
          downloads.push(mediaId);
          return Promise.resolve({ bytes, contentType: mimeType.split(';')[0] ?? '' });
        },
      }),
    );
    await handle(delivery(one.phoneNumberId, { messages: [message] }), context());
    await handle(delivery(one.phoneNumberId, { messages: [message] }), context());
    expect(downloads).toEqual([`media-${type}`]);
    const [thread] = await threadsOf(customer.waId);
    const [sent] = (await messagesOf(thread?.id ?? '')).filter((m) => m.direction === 'inbound');
    const fileId = sent?.file_id ?? '';
    const [body] = await asMigrator(
      (m) => m<{ body: string | null }[]>`
        select body_masked as body from whatsapp_messages where file_id = ${fileId}`,
    );
    const outcome = await handleFileUploaded(
      {
        id: newId(),
        sequence: '1',
        type: 'files.file.uploaded',
        entityId: 1,
        aggregateType: 'file',
        aggregateId: fileId,
        payload: { purpose: 'whatsapp_media', v: 1 },
      },
      {
        store,
        principal: systemWorkersPrincipal(1),
        hosted: false,
        // What a photo's masking answers when it finds no number: the picture it was given, a JPEG.
        masker: () =>
          Promise.resolve({
            mask: async (photo: Buffer) => ({
              status: 'clean' as const,
              image: await sharp(photo).jpeg().toBuffer(),
              rects: 0,
            }),
            close: () => Promise.resolve(),
          } as unknown as DocumentMasker),
      },
    );
    const [file] = await asMigrator(
      (m) => m<{ status: string; content_type: string; key: string; reason: string | null }[]>`
        select status, content_type, key, scan_result ->> 'rejectReason' as reason
          from files where id = ${fileId}`,
    );
    const events = await asOutboxPublisher(
      (p) => p<{ type: string }[]>`select type from outbox_events where aggregate_id = ${fileId}`,
    );
    const view = await readThreadView(
      customer.owner,
      newId(),
      { entityId: 1, threadId: thread?.id ?? '' },
      memoryKeyValue(),
    );
    const fileKind = view.messages.find((m) => m.fileId === fileId)?.fileKind;
    return {
      store,
      outcome,
      file,
      fileKind,
      caption: body?.body,
      events: events.map((e) => e.type),
    };
  }

  it('keeps a voice note and a video with their chat once checked, and offers neither as a document', async () => {
    const voice = await sentFile('audio', 'audio/ogg; codecs=opus', oggOpus());
    expect(voice.outcome).toEqual({ status: 'ready' });
    expect(voice.file).toMatchObject({ status: 'ready', content_type: 'audio/ogg' });
    expect(voice.fileKind).toBe('sound');
    // The copy with its comments taken out, under a key of its own.
    expect(voice.file?.key).toMatch(/^1\/whatsapp_media\/[0-9a-f-]+-checked\.ogg$/);
    // No `messaging.media.checked`, the one event that may show a file to a model (J7).
    expect(voice.events).toEqual(['files.file.uploaded']);

    const video = await sentFile('video', 'video/mp4', mp4(), 'Pump noise');
    expect(video.file).toMatchObject({ status: 'ready', content_type: 'video/mp4' });
    expect(video.caption).toBe('Pump noise');
    expect(video.fileKind).toBe('video');
    expect(video.events).toEqual(['files.file.uploaded']);
    // The copy without the place it was filmed at replaces the original, which is deleted.
    expect([...video.store.objects.keys()]).toEqual([video.file?.key]);
    expect(video.file?.key).toMatch(/-checked\.mp4$/);
  });

  it('fetches and keeps no video until that is decided, and its chat says one came', async () => {
    expect(WORKSHOP_DEFAULTS.whatsapp.keepVideos).toBe(false);
    const customer = await whatsappCustomer(1);
    const store = memoryFileStore();
    const downloads: string[] = [];
    const handle = whatsappHandler(
      deps({
        store,
        downloadMedia: (mediaId) => {
          downloads.push(mediaId);
          // Whatever the message said, this is a video by the type it came with.
          return Promise.resolve({ bytes: mp4(), contentType: 'video/mp4' });
        },
      }),
    );
    const sent = (type: string, media: Record<string, unknown>) => ({
      from: customer.waId,
      id: `wamid.${newId()}`,
      timestamp: seconds(),
      type,
      [type]: media,
    });
    const messages = [
      sent('video', { id: 'v1', mime_type: 'video/mp4', caption: 'Pump noise' }),
      sent('video', { id: 'v2' }),
      sent('document', { id: 'v3', mime_type: 'video/3gpp', filename: 'Pump.3gp' }),
      sent('document', { id: 'v4', mime_type: 'application/pdf', filename: 'Pump.pdf' }),
    ];
    // Delivered twice, as Meta repeats a delivery.
    await handle(delivery(one.phoneNumberId, { messages }), context());
    await handle(delivery(one.phoneNumberId, { messages }), context());
    // Only the file said to be a PDF was fetched, and it was a video, so it was not kept either.
    expect(new Set(downloads)).toEqual(new Set(['v4']));
    expect(store.objects.size).toBe(0);
    const [thread] = await threadsOf(customer.waId);
    const view = await readThreadView(
      customer.owner,
      newId(),
      { entityId: 1, threadId: thread?.id ?? '' },
      memoryKeyValue(),
    );
    const inbound = view.messages.filter((m) => m.direction === 'inbound');
    expect(inbound).toHaveLength(4);
    for (const m of inbound) {
      expect(m).toMatchObject({ fileId: null, mediaSummary: { verdict: 'not_kept' } });
    }
    expect(inbound.map((m) => m.body)).toContain('Pump noise');
  });

  it('keeps a sticker as a photo is kept, and never offers it as a document', async () => {
    const webp = new Uint8Array(
      await sharp({ create: { width: 64, height: 64, channels: 4, background: '#00000000' } })
        .webp()
        .toBuffer(),
    );
    const sticker = await sentFile('sticker', 'image/webp', webp);
    expect(sticker.file).toMatchObject({ status: 'ready', content_type: 'image/jpeg' });
    expect(sticker.fileKind).toBe('sticker');
    expect(sticker.events).toEqual(['files.file.uploaded']);
  });

  it('refuses a file whose bytes are not the type it was sent as, and deletes them', async () => {
    const page = new TextEncoder().encode('<!doctype html><script>alert(1)</script>');
    for (const [type, mimeType, bytes] of [
      ['audio', 'audio/ogg', page],
      ['audio', 'audio/mpeg', mp4()],
      ['video', 'video/mp4', oggOpus()],
      ['sticker', 'image/webp', PNG],
    ] as const) {
      const sent = await sentFile(type, mimeType, bytes);
      expect(sent.outcome).toEqual({ status: 'rejected' });
      expect(sent.file).toMatchObject({ status: 'rejected', reason: 'file_unreadable' });
      expect(sent.store.objects.size).toBe(0);
    }
  });

  it('goes on without a file that is too large or of another type, and finishes the message', async () => {
    const waId = `91${testPhone()}`;
    const store = memoryFileStore();
    const video = (mime: string) => ({
      from: waId,
      id: `wamid.${newId()}`,
      timestamp: seconds(),
      type: 'video',
      video: { id: 'media-large', mime_type: mime },
    });
    const d = deps({
      store,
      downloadMedia: () => Promise.reject(new MediaTooLarge('video/mp4')),
    });
    await whatsappHandler(d)(
      delivery(one.phoneNumberId, { messages: [video('video/mp4'), video('video/quicktime')] }),
      context(),
    );
    const [thread] = await threadsOf(waId);
    const inbound = (await messagesOf(thread?.id ?? '')).filter((m) => m.direction === 'inbound');
    expect(inbound.map((m) => m.file_id)).toEqual([null, null]);
    expect(store.objects.size).toBe(0);
    // The steps after the file still ran: the number went to the intake.
    expect(d.calls.length).toBeGreaterThan(0);
  });

  it('sends no STOP confirmation on a retry after the customer opted back in', async () => {
    const customer = await whatsappCustomer(1);
    const stop = text(customer.waId, 'STOP');
    const workers = systemWorkersPrincipal(1);
    // The first try recorded the message and the opt-out, then stopped before the confirmation.
    const recorded = await executeCommand(workers, { entityIds: [1] }, recordInboundWhatsApp, {
      phoneNumberId: one.phoneNumberId,
      waId: customer.waId,
      providerMessageId: stop.id,
      kind: 'text',
      body: 'STOP',
      buttonPayload: null,
      sentAt: new Date(Number(stop.timestamp) * 1000).toISOString(),
      handledBy: 'people',
    });
    await executeCommand(workers, { entityIds: [1] }, recordWhatsAppOptOut, {
      entityId: 1,
      threadId: recorded.threadId,
      at: new Date(Number(stop.timestamp) * 1000).toISOString(),
    });
    // The customer opts back in before the retry.
    await asMigrator(
      (
        m,
      ) => m`insert into consents (id, contact_id, channel, purpose, source, text_version, given_at, created_by)
        values (${newId()}, ${customer.contactId}, 'whatsapp', 'service', 'verbal', 'v1', now() + interval '1 second', ${customer.owner.id})`,
    );
    await whatsappHandler(deps())(delivery(one.phoneNumberId, { messages: [stop] }), context());
    const outbound = (await messagesOf(recorded.threadId)).filter(
      (m) => m.direction === 'outbound',
    );
    expect(outbound.map((m) => m.kind)).not.toContain('system');
  });

  it('never downloads or stores a kept file again after its checks replaced the original', async () => {
    const customer = await whatsappCustomer(1);
    const store = memoryFileStore();
    const downloads: string[] = [];
    const handle = whatsappHandler(
      deps({
        store,
        downloadMedia: (mediaId) => {
          downloads.push(mediaId);
          return Promise.resolve({ bytes: PNG, contentType: 'image/png' });
        },
      }),
    );
    const photo = {
      from: customer.waId,
      id: `wamid.${newId()}`,
      timestamp: seconds(),
      type: 'image',
      image: { id: 'media-aadhaar', mime_type: 'image/png' },
    };
    await handle(delivery(one.phoneNumberId, { messages: [photo] }), context());
    const [thread] = await threadsOf(customer.waId);
    const fileId = (await messagesOf(thread?.id ?? '')).find(
      (m) => m.direction === 'inbound',
    )?.file_id;
    // The checks as they end for a masked identity document: the masked copy under a new key,
    // the original deleted from the store.
    const [original] = await asMigrator(
      (m) => m<{ key: string }[]>`select key from files where id = ${fileId ?? ''}`,
    );
    const masked = (original?.key ?? '').replace(/\.png$/, '-masked.png');
    await store.put(masked, PNG, 'image/png');
    await store.delete(original?.key ?? '');
    await asPrincipal(systemWorkersPrincipal(1), ({ tx }) =>
      tx.execute(
        sql`update files set key = ${masked}, status = 'ready' where id = ${fileId ?? ''}::uuid`,
      ),
    );
    // Meta sends the message again, in another batch.
    await handle(delivery(one.phoneNumberId, { messages: [photo] }), context());
    expect(downloads).toEqual(['media-aadhaar']);
    expect([...store.objects.keys()]).toEqual([masked]);
  });

  it('finishes every step on the next try when one failed after the message was recorded', async () => {
    const waId = `91${testPhone()}`;
    let failing = true;
    const handle = whatsappHandler(
      deps({
        ingestLead: () =>
          failing ? Promise.reject(new Error('the intake is down')) : Promise.resolve(null),
      }),
    );
    const stop = text(waId, 'STOP');
    // The STOP is recorded, then the intake fails before the opt-out: the delivery is retried.
    await expect(
      handle(delivery(one.phoneNumberId, { messages: [stop] }), context()),
    ).rejects.toThrow();
    let [thread] = await threadsOf(waId);
    expect(thread?.opted_out_at).toBeNull();
    // A new chat starts with the assistant, which drafts replies a person sends (A3).
    expect(thread?.handled_by).toBe('assistant');
    failing = false;
    await handle(delivery(one.phoneNumberId, { messages: [stop] }), context());
    await handle(delivery(one.phoneNumberId, { messages: [stop] }), context());
    [thread] = await threadsOf(waId);
    expect(thread?.opted_out_at).not.toBeNull();
    const messages = await messagesOf(thread?.id ?? '');
    expect(messages.filter((m) => m.direction === 'inbound')).toHaveLength(1);
    expect(messages.filter((m) => m.direction === 'outbound').map((m) => m.kind)).toEqual([
      'system',
    ]);

    // The welcome too: missed on the first try, sent once on the next ones.
    const other = `91${testPhone()}`;
    failing = true;
    const hello = text(other, 'Hello');
    await expect(
      handle(delivery(one.phoneNumberId, { messages: [hello] }), context()),
    ).rejects.toThrow();
    failing = false;
    await handle(delivery(one.phoneNumberId, { messages: [hello] }), context());
    await handle(delivery(one.phoneNumberId, { messages: [hello] }), context());
    const [chat] = await threadsOf(other);
    expect(
      (await messagesOf(chat?.id ?? ''))
        .filter((m) => m.direction === 'outbound')
        .map((m) => m.template_name),
    ).toEqual([welcome]);
  });

  it('opts the number out of every company on a STOP, and on Meta’s Stop promotions button', async () => {
    const customer = await whatsappCustomer(1);
    const handle = whatsappHandler(deps());
    await handle(
      delivery(one.phoneNumberId, { messages: [text(customer.waId, 'Hello')] }),
      context(),
    );
    await handle(
      delivery(two.phoneNumberId, { messages: [text(customer.waId, 'Hello')] }),
      context(),
    );
    await handle(
      delivery(one.phoneNumberId, {
        messages: [
          {
            from: customer.waId,
            id: `wamid.${newId()}`,
            timestamp: seconds(),
            type: 'button',
            button: { text: 'Stop promotions', payload: 'Stop promotions' },
          },
        ],
      }),
      context(),
    );
    const threads = await threadsOf(customer.waId);
    expect(threads.map((t) => [t.entity_id, t.opted_out_at !== null])).toEqual([
      [1, true],
      [2, true],
    ]);
  });

  it('moves a sent message’s status only forward, whatever order the statuses come in', async () => {
    const customer = await whatsappCustomer(1);
    const handle = whatsappHandler(deps());
    await handle(
      delivery(one.phoneNumberId, { messages: [text(customer.waId, 'Hello')] }),
      context(),
    );
    const [thread] = await threadsOf(customer.waId);
    const [queued] = (await messagesOf(thread?.id ?? '')).filter((m) => m.direction === 'outbound');
    const wamid = `wamid.${newId()}`;
    const workers = systemWorkersPrincipal(1);
    await executeCommand(workers, { entityIds: [1] }, claimWhatsAppMessage, {
      entityId: 1,
      messageId: queued?.id,
    });
    await executeCommand(workers, { entityIds: [1] }, recordWhatsAppSend, {
      entityId: 1,
      messageId: queued?.id,
      status: 'sent',
      providerMessageId: wamid,
    });
    const status = (s: string) => ({
      id: wamid,
      status: s,
      timestamp: seconds(),
      recipient_id: customer.waId,
    });
    await handle(
      delivery(one.phoneNumberId, {
        statuses: [status('read'), status('delivered'), status('sent')],
      }),
      context(),
    );
    expect((await messagesOf(thread?.id ?? '')).find((m) => m.id === queued?.id)?.status).toBe(
      'read',
    );
  });

  it('records a template’s status in each company that registered it, and a number’s quality', async () => {
    const exec = await createTestPrincipal('executive', [1, 2]);
    const name = `w1_web_${testTag(12)}`;
    await asMigrator(
      (
        m,
      ) => m`insert into whatsapp_templates (id, entity_id, name, label, category, created_by) values
        (${newId()}, 1, ${name}, 'Visit update', 'utility', ${exec.id}),
        (${newId()}, 2, ${name}, 'Visit update', 'utility', ${exec.id})`,
    );
    const kv: KeyValue = memoryKeyValue();
    const handle = whatsappHandler(deps({ keyValue: kv }));
    const result = await handle(
      {
        object: 'whatsapp_business_account',
        entry: [
          {
            id: 'waba-test',
            changes: [
              {
                field: 'message_template_status_update',
                value: {
                  event: 'APPROVED',
                  message_template_id: 1,
                  message_template_name: name,
                  message_template_language: 'en_US',
                },
              },
            ],
          },
        ],
      },
      context(),
    );
    expect(result).toEqual({ entityId: null });
    const statuses = await asMigrator(
      (m) => m<{ status: string }[]>`select status from whatsapp_templates where name = ${name}`,
    );
    expect(statuses.map((s) => s.status)).toEqual(['approved', 'approved']);
    const number = await numberOf(one.channelId);
    await handle(qualityEvent(number, 'FLAGGED', 'TIER_1K'), context());
    expect(await kv.get('whatsapp:limit')).toBe('1000');
    expect(await qualityIsLow(kv, number)).toBe(true);
    // Meta lowers the limit of a number that stays Low: the offers stay held.
    await handle(qualityEvent(number, 'DOWNGRADE', 'TIER_250'), context());
    expect(await kv.get('whatsapp:limit')).toBe('250');
    expect(await qualityIsLow(kv, number)).toBe(true);
    await handle(qualityEvent(number, 'UNFLAGGED'), context());
    expect(await qualityIsLow(kv, number)).toBe(false);
  });

  it('keeps a rating by the number: it goes with it when it is changed, taken out or brought back', async () => {
    const exec = await createTestPrincipal('executive', [3]);
    const channel = await whatsappChannel(3);
    const first = await numberOf(channel.channelId);
    const second = `+91${testPhone()}`;
    const kv: KeyValue = memoryKeyValue();
    const handle = whatsappHandler(deps({ keyValue: kv }));
    const low = async () => {
      const inUse = await executeQuery(
        exec,
        { entityIds: [3] },
        (ctx) => activeWhatsAppNumber(ctx, 3),
        { name: 'number' },
      );
      return [inUse, await qualityIsLow(kv, inUse)];
    };
    const run = (command: Parameters<typeof executeCommand>[2], input: object) =>
      executeCommand(exec, { entityIds: [3] }, command, { entityId: 3, ...input });
    await handle(qualityEvent(first, 'FLAGGED'), context());
    expect(await low()).toEqual([first, true]);
    // Meta's word on a number no company has yet is kept for the day one has it; its limit is not.
    expect(await handle(qualityEvent(second, 'UNFLAGGED', 'TIER_100K'), context())).toEqual({
      entityId: null,
      code: 'whatsapp_number_unknown',
    });
    expect(await kv.get('whatsapp:limit')).toBeNull();
    try {
      // The company changes its Low number: the new one's offers go.
      const changed = (await run(setEntityChannel, {
        channel: 'whatsapp',
        number: second,
        verified: false,
      })) as { id: string };
      expect(await low()).toEqual([second, false]);
      // Out of use, the first is rated better and the second Low; brought back, each has its own.
      await handle(qualityEvent(first, 'UNFLAGGED'), context());
      await run(archiveEntityChannel, { channelId: changed.id });
      expect(await low()).toEqual([null, false]);
      await handle(qualityEvent(second, 'FLAGGED'), context());
      await run(restoreEntityChannel, { channelId: changed.id });
      expect(await low()).toEqual([second, true]);
      await run(archiveEntityChannel, { channelId: changed.id });
      await run(restoreEntityChannel, { channelId: channel.channelId });
      expect(await low()).toEqual([first, false]);
    } finally {
      await asMigrator(async (m) => {
        await m`update entity_channels set is_active = false
                 where entity_id = 3 and channel = 'whatsapp' and number_e164 = ${second}`;
        await m`update entity_channels set is_active = true where id = ${channel.channelId}
                   and not is_active`;
      });
    }
  });
});

describe('the messaging worker', () => {
  function client(answer: () => Promise<{ messageId: string; waId: undefined }>) {
    const sent: string[] = [];
    const fake: WhatsAppClient = {
      sendText: async (m) => {
        sent.push(m.to);
        return answer();
      },
      sendTemplate: async (m) => {
        sent.push(m.to);
        return answer();
      },
    };
    return { fake, sent };
  }

  async function queuedText(): Promise<{ owner: Principal; threadId: string; messageId: string }> {
    const customer = await whatsappCustomer(1);
    await whatsappHandler(deps())(
      delivery(one.phoneNumberId, { messages: [text(customer.waId, 'HUMAN')] }),
      context(),
    );
    const [thread] = await threadsOf(customer.waId);
    const queued = await executeCommand(customer.owner, { entityIds: [1] }, sendWhatsAppMessage, {
      entityId: 1,
      threadId: thread?.id,
      kind: 'text',
      body: 'Your engineer visits tomorrow.',
    });
    return { owner: customer.owner, threadId: thread?.id ?? '', messageId: queued.id };
  }

  const job = (messageId: string) => ({ eventId: newId(), entityId: 1, messageId });
  const workerDeps = (fake: WhatsAppClient | undefined, keyValue: KeyValue = memoryKeyValue()) => ({
    principal: systemWorkersPrincipal(1),
    keyValue,
    requestId: newId(),
    now: () => new Date(),
    client: () => fake,
    hosted: false,
    buttonSecret: undefined,
    store: undefined,
    siteUrl: undefined,
  });

  it('sends a queued message once and records Meta’s id; a repeat sends nothing', async () => {
    const { messageId, threadId } = await queuedText();
    const wamid = `wamid.${newId()}`;
    const { fake, sent } = client(() => Promise.resolve({ messageId: wamid, waId: undefined }));
    expect(await sendQueuedMessage(job(messageId), workerDeps(fake))).toMatchObject({
      status: 'sent',
      providerMessageId: wamid,
    });
    expect(await sendQueuedMessage(job(messageId), workerDeps(fake))).toMatchObject({
      status: 'skipped',
    });
    expect(sent).toHaveLength(1);
    expect((await messagesOf(threadId)).find((m) => m.id === messageId)?.status).toBe('sent');
  });

  it('refuses a message to a number that opted out after it was queued, and never calls WhatsApp', async () => {
    const { messageId, threadId } = await queuedText();
    await executeCommand(systemWorkersPrincipal(1), { entityIds: [1] }, recordWhatsAppOptOut, {
      entityId: 1,
      threadId,
      at: new Date().toISOString(),
    });
    const { fake, sent } = client(() => Promise.resolve({ messageId: 'wamid.x', waId: undefined }));
    expect(await sendQueuedMessage(job(messageId), workerDeps(fake))).toMatchObject({
      status: 'refused',
      refusal: 'opted_out',
    });
    expect(sent).toEqual([]);
  });

  it('refuses a message whose number opted out between its checks and its sending', async () => {
    const { messageId, threadId } = await queuedText();
    const { fake, sent } = client(() => Promise.resolve({ messageId: 'wamid.z', waId: undefined }));
    // The STOP lands after the worker read its facts: while it reads the budget, before it takes
    // the message.
    const store = memoryKeyValue();
    let stopped = false;
    const racing: KeyValue = {
      ...store,
      get: async (key) => {
        if (!stopped) {
          stopped = true;
          await executeCommand(
            systemWorkersPrincipal(1),
            { entityIds: [1] },
            recordWhatsAppOptOut,
            {
              entityId: 1,
              threadId,
              at: new Date().toISOString(),
            },
          );
        }
        return store.get(key);
      },
    };
    expect(await sendQueuedMessage(job(messageId), workerDeps(fake, racing))).toMatchObject({
      status: 'refused',
      refusal: 'opted_out',
    });
    expect(stopped).toBe(true);
    expect(sent).toEqual([]);
    expect((await messagesOf(threadId)).find((m) => m.id === messageId)?.status).toBe('refused');
  });

  it('holds an offer while the company’s number is rated Low, and sends it once after a better rating', async () => {
    const customer = await whatsappCustomer(1);
    await whatsappHandler(deps())(
      delivery(one.phoneNumberId, { messages: [text(customer.waId, 'HUMAN')] }),
      context(),
    );
    const [thread] = await threadsOf(customer.waId);
    const name = `offer_${testTag(12)}`;
    await asMigrator(
      (
        m,
      ) => m`insert into whatsapp_templates (id, entity_id, name, label, category, status, created_by)
        values (${newId()}, 1, ${name}, 'Season offer', 'marketing', 'approved', ${executiveId})`,
    );
    const queue = (input: Record<string, unknown>) =>
      executeCommand(customer.owner, { entityIds: [1] }, sendWhatsAppMessage, {
        entityId: 1,
        threadId: thread?.id ?? '',
        ...input,
      });
    const offer = await queue({ kind: 'template', templateName: name, params: [] });
    const reply = await queue({ kind: 'text', body: 'Your engineer visits tomorrow.' });
    const kv = memoryKeyValue();
    // The chat says why the offer waits, and of the offer alone.
    const chat = (store: KeyValue = kv) =>
      readThreadView(customer.owner, newId(), { entityId: 1, threadId: thread?.id ?? '' }, store);
    expect(await chat()).toMatchObject({ offersHeld: false });
    const number = await numberOf(one.channelId);
    await recordQuality(kv, number, 'FLAGGED', undefined, new Date());
    const held = await chat();
    expect(held.offersHeld).toBe(true);
    expect(held.messages.filter((m) => m.isOffer).map((m) => m.id)).toEqual([offer.id]);
    const broken = { ...kv, get: () => Promise.reject(new Error('the store is away')) };
    expect(await chat(broken)).toMatchObject({ offersHeld: false });
    let n = 0;
    const { fake, sent } = client(() => {
      n += 1;
      return Promise.resolve({ messageId: `wamid.${newId()}.${String(n)}`, waId: undefined });
    });
    expect(await sendQueuedMessage(job(offer.id), workerDeps(fake, kv))).toMatchObject({
      status: 'held',
      held: 'quality_held',
    });
    expect(sent).toEqual([]);
    // It keeps its place in the chat, waiting to go, and a reply goes meanwhile.
    const statusOf = async (id: string) =>
      (await messagesOf(thread?.id ?? '')).find((m) => m.id === id)?.status;
    expect(await statusOf(offer.id)).toBe('queued');
    const shown = async () => {
      const view = await chat();
      return [view.offersHeld, view.messages.filter((m) => m.isHeld).map((m) => m.id)];
    };
    expect(await shown()).toEqual([true, [offer.id]]);
    expect(await sendQueuedMessage(job(reply.id), workerDeps(fake, kv))).toMatchObject({
      status: 'sent',
    });
    // The rating is better: the chat still says the offer was held, since nothing sends it later.
    await recordQuality(kv, number, 'UNFLAGGED', undefined, new Date());
    expect(await shown()).toEqual([false, [offer.id]]);
    // Another company's rating holds nothing here.
    await recordQuality(kv, await numberOf(two.channelId), 'FLAGGED', undefined, new Date());
    expect(await sendQueuedMessage(job(offer.id), workerDeps(fake, kv))).toMatchObject({
      status: 'sent',
    });
    expect(await sendQueuedMessage(job(offer.id), workerDeps(fake, kv))).toMatchObject({
      status: 'skipped',
    });
    expect(sent).toHaveLength(2);
    expect(await statusOf(offer.id)).toBe('sent');
  });

  it('shows a message taken but never answered as not delivered, and the platform’s as sent automatically', async () => {
    const customer = await whatsappCustomer(1);
    await whatsappHandler(deps())(
      delivery(one.phoneNumberId, { messages: [text(customer.waId, 'Hello')] }),
      context(),
    );
    const [thread] = await threadsOf(customer.waId);
    const [queued] = (await messagesOf(thread?.id ?? '')).filter((m) => m.direction === 'outbound');
    // Taken by a worker that stopped before it recorded Meta's answer, five minutes ago.
    await asMigrator(
      (m) => m`update whatsapp_messages set send_attempted_at = now() - interval '5 minutes'
                where id = ${queued?.id ?? ''}`,
    );
    const view = await executeQuery(
      customer.owner,
      { entityIds: [1] },
      (ctx) => readWhatsAppThread(ctx, { entityId: 1, threadId: thread?.id }),
      { name: 'messaging.thread' },
    );
    // The assistant drafts replies (A3), so a chat with people may be given back to it.
    expect(view.assistantOn).toBe(true);
    const shown = view.messages.find((m) => m.id === queued?.id);
    expect(shown).toMatchObject({ status: 'failed', sentByName: null });
    expect(shown?.templateLabel).toEqual(
      (
        await asMigrator(
          (m) => m<{ label: string }[]>`select label from whatsapp_templates
                                       where entity_id = 1 and name = ${welcome}`,
        )
      )[0]?.label,
    );
  });

  it('records a timeout as failed and never sends the message again', async () => {
    const { messageId } = await queuedText();
    const { fake, sent } = client(() => Promise.reject(new ProviderError('whatsapp', 'timeout')));
    expect(await sendQueuedMessage(job(messageId), workerDeps(fake))).toMatchObject({
      status: 'failed',
    });
    expect(await sendQueuedMessage(job(messageId), workerDeps(fake))).toMatchObject({
      status: 'skipped',
    });
    expect(sent).toHaveLength(1);
  });

  it('waits when WhatsApp is not set up here, and when the chat is over 20 messages an hour', async () => {
    const { messageId, threadId } = await queuedText();
    await expect(sendQueuedMessage(job(messageId), workerDeps(undefined))).rejects.toMatchObject({
      code: 'integration_unavailable',
    });
    const owner = await createTestPrincipal('tele_caller_cc', [1]);
    await asMigrator(async (m) => {
      for (let i = 0; i < 20; i += 1) {
        await m`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, body_masked, status, sent_by, created_at)
          values (${newId()}, 1, ${threadId}, 'outbound', 'text', 'x', 'queued', ${owner.id}, now())`;
      }
      await m`update whatsapp_messages set send_attempted_at = now()
                where thread_id = ${threadId} and id <> ${messageId} and status = 'queued'`;
    });
    const { fake, sent } = client(() => Promise.resolve({ messageId: 'wamid.y', waId: undefined }));
    await expect(sendQueuedMessage(job(messageId), workerDeps(fake))).rejects.toMatchObject({
      code: 'rate_limited',
    });
    expect(sent).toEqual([]);
  });
});

describe('who answers a new chat', () => {
  it('is the assistant only while the Concierge may run in the company; else people, with no give-back', async () => {
    const handle = whatsappHandler(deps());
    const opened = async () => {
      const customer = await whatsappCustomer(1);
      await handle(
        delivery(one.phoneNumberId, { messages: [text(customer.waId, 'Hello')] }),
        context(),
      );
      const [thread] = await threadsOf(customer.waId);
      const view = await executeQuery(
        customer.owner,
        { entityIds: [1] },
        (ctx) => readWhatsAppThread(ctx, { entityId: 1, threadId: thread?.id }),
        { name: 'messaging.thread' },
      );
      return {
        handledBy: thread?.handled_by,
        reason: thread?.handoff_reason,
        assistantOn: view.assistantOn,
      };
    };
    expect(await opened()).toEqual({ handledBy: 'assistant', reason: null, assistantOn: true });
    try {
      await concierge(false, executiveId);
      expect(await opened()).toEqual({
        handledBy: 'people',
        reason: 'no_assistant',
        assistantOn: false,
      });
    } finally {
      await concierge(true, executiveId);
    }
  });
});
