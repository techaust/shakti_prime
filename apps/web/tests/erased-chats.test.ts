import { DomainError, newId, type PrivacyErasure, type WhatsAppWebhook } from '@shakti/contracts';
import {
  asMigrator,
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
  choosePrivacyItem,
  claimWhatsAppMessage,
  erasePrivacyRequest,
  executeCommand,
  executeQuery,
  listPrivacyItems,
  logPrivacyRequest,
  memoryFileStore,
  memoryKeyValue,
  providerIdDigest,
  recordInboundWhatsApp,
  recordWhatsAppStatus,
  sendWhatsAppMessage,
  startPrivacyRequest,
  stopSignsOf,
} from '@shakti/domain';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { WhatsAppClient } from '../src/integrations/whatsapp/client';
import { systemWorkersPrincipal } from '../src/workers/events/system-principal';
import { sendQueuedMessage } from '../src/workers/messaging/send';
import { whatsappHandler, type WhatsAppHandlerDeps } from '../src/workers/webhooks/whatsapp';
import { ingestThroughCommand } from '../src/workers/webhooks/whatsapp-deps';

/**
 * WhatsApp beside an erasure, by the real webhook handler and messaging worker: nothing goes out to
 * a person once their records went, a message or a receipt delivered again makes nobody anew, and no
 * id WhatsApp gave a message still holds the number.
 */

afterAll(closeDb);
vi.setConfig({ testTimeout: 60_000 });

type Principal = Awaited<ReturnType<typeof createTestPrincipal>>;
let exec: Principal;
let channel: WhatsAppChannelFixture;
beforeAll(async () => {
  exec = await createTestPrincipal('executive', [1]);
  channel = await whatsappChannel(1);
});

const workers = () => systemWorkersPrincipal(1);
const scope = { entityIds: [1] };

/** An id as WhatsApp makes one: the customer's number and what is its own, in base64. */
const wamid = (waId: string) => {
  const own = Buffer.from(testTag(16));
  const number = Buffer.from(waId);
  return `wamid.${Buffer.concat([Buffer.from([0x1d, number.length]), number, Buffer.from([0x15, 0x02, 0x12, own.length]), own]).toString('base64')}`;
};

/** Every place of the database that holds one of these ids, or the number itself in any form. */
async function placesOf(...values: string[]): Promise<string[]> {
  return asMigrator(async (m) => {
    const columns = await m<{ t: string; c: string }[]>`
      select format('%I.%I', n.nspname, r.relname) as t, a.attname as c
        from pg_attribute a join pg_class r on r.oid = a.attrelid join pg_namespace n on n.oid = r.relnamespace
       where n.nspname = 'public' and r.relkind in ('r', 'p') and not r.relispartition and a.attnum > 0
         and not a.attisdropped and a.atttypid = any (array['text', 'jsonb', 'json', 'varchar']::regtype[])`;
    const found: string[] = [];
    for (const { t, c } of columns) {
      const rows = await m.unsafe(
        `select 1 from ${t} where exists (select 1 from unnest($1::text[]) v where position(v in "${c}"::text) > 0) limit 1`,
        [values],
      );
      if (rows.length > 0) found.push(`${t.replace('public.', '')}.${c}`);
    }
    return found.filter((place) => !IN_TRANSIT.includes(place)).sort();
  });
}
/** Copies on their way, cleared by themselves in days: an outbox row holds ids alone. */
const IN_TRANSIT = ['idempotency_keys.response_json', 'webhook_inbox.payload_json'];

const text = (from: string, body: string, id: string) => ({
  from,
  id,
  timestamp: String(Math.floor(Date.now() / 1000)),
  type: 'text',
  text: { body },
});

const delivery = (value: object, contacts: object[] = []): WhatsAppWebhook => ({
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
            contacts,
            ...value,
          },
        },
      ],
    },
  ],
});

const handlerDeps = (over: Partial<WhatsAppHandlerDeps> = {}): WhatsAppHandlerDeps => ({
  keyValue: memoryKeyValue(),
  now: () => new Date(),
  ingestLead: ingestThroughCommand,
  downloadMedia: undefined,
  store: undefined,
  ...over,
});
const context = () => ({ inboxId: newId(), requestId: newId(), attempts: 1 });
const deliver = (payload: WhatsAppWebhook, over: Partial<WhatsAppHandlerDeps> = {}) =>
  whatsappHandler(handlerDeps(over))(payload, context());

async function threadOf(messageId: string) {
  const [row] = await asMigrator(
    (m) => m<{ thread_id: string }[]>`
      select thread_id from whatsapp_message_keys
       where provider_message_id = any (${[messageId, providerIdDigest(messageId)]})`,
  );
  return row?.thread_id ?? '';
}

/** The person's request in hand, with every record it asks about to be erased. */
async function inHand(contactId: string): Promise<string> {
  const { id: requestId } = await executeCommand(exec, scope, logPrivacyRequest, {
    entityId: 1,
    kind: 'erasure',
    subject: { kind: 'contact', id: contactId },
    details: 'Asked by phone',
    receivedOn: '2026-01-05',
  });
  await executeCommand(exec, scope, startPrivacyRequest, { entityId: 1, requestId });
  for (const item of (await page(requestId)).items) {
    await executeCommand(exec, scope, choosePrivacyItem, {
      entityId: 1,
      requestId,
      kind: item.kind,
      recordIds: [item.recordId],
      choice: 'erase',
    });
  }
  return requestId;
}
const page = (requestId: string) =>
  executeQuery(exec, scope, (ctx) => listPrivacyItems(ctx, { entityId: 1, requestId }));

async function erase(contactId: string): Promise<PrivacyErasure> {
  const requestId = await inHand(contactId);
  const shown = await page(requestId);
  const done = await executeCommand(exec, scope, erasePrivacyRequest, {
    entityId: 1,
    requestId,
    confirm: true,
    seen: {
      version: shown.version,
      choices: shown.items.flatMap((i) =>
        i.choice === null ? [] : [{ kind: i.kind, recordId: i.recordId, choice: i.choice }],
      ),
    },
  });
  return done.erasure;
}

/** The erasure done and its transaction open until `commit()`. */
async function heldErasure(requestId: string) {
  let commit!: () => void;
  let ready!: (pid: number) => void;
  const released = new Promise<void>((resolve) => (commit = resolve));
  const pid = new Promise<number>((resolve) => (ready = resolve));
  const done = asPrincipal(exec, async ({ tx }) => {
    await tx.execute(sql`select app.erase_privacy_subject(1::smallint, ${requestId}::uuid)`);
    const [me] = (await tx.execute(sql`select pg_backend_pid() as pid`)) as unknown as {
      pid: number;
    }[];
    ready(me?.pid ?? 0);
    await released;
  });
  const holder = await Promise.race([pid, done.then(() => 0)]);
  return {
    async commitOnceMet(): Promise<boolean> {
      const until = Date.now() + 5_000;
      let met = false;
      while (!met && Date.now() < until) {
        const [row] = await asMigrator(
          (m) => m<{ n: number }[]>`select count(*)::int as n from pg_stat_activity
                                     where ${holder} = any (pg_blocking_pids(pid))`,
        );
        met = (row?.n ?? 0) > 0;
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      commit();
      await done;
      return met;
    },
  };
}

function client(messageId: string) {
  const sent: string[] = [];
  const send = (m: { to: string }) => {
    sent.push(m.to);
    return Promise.resolve({ messageId, waId: undefined });
  };
  return { fake: { sendText: send, sendTemplate: send } satisfies WhatsAppClient, sent };
}
const workerDeps = (fake: WhatsAppClient) => ({
  principal: workers(),
  keyValue: memoryKeyValue(),
  requestId: newId(),
  now: () => new Date(),
  client: () => fake,
  hosted: false,
  buttonSecret: undefined,
  store: undefined,
  siteUrl: undefined,
});
const job = (messageId: string) => ({ eventId: newId(), entityId: 1, messageId });

/** A customer who wrote, and what staff typed back, still waiting to go. */
async function conversation() {
  const c = await whatsappCustomer(1);
  const asked = wamid(c.waId);
  await deliver(delivery({ messages: [text(c.waId, 'HUMAN', asked)] }));
  const threadId = await threadOf(asked);
  const queued = await executeCommand(c.owner, scope, sendWhatsAppMessage, {
    entityId: 1,
    threadId,
    kind: 'text',
    body: 'A pump for the well at the old school',
  });
  return { ...c, asked, threadId, messageId: queued.id };
}

describe('a message waiting to go when its person is erased', () => {
  it('is not sent by the worker that read it before the erasure was done', async () => {
    const c = await conversation();
    const erasure = await heldErasure(await inHand(c.contactId));
    const { fake, sent } = client(wamid(c.waId));
    const sending = sendQueuedMessage(job(c.messageId), workerDeps(fake));
    expect(await erasure.commitOnceMet()).toBe(true);
    // Settled on the message, which holds no words any more: it goes to nobody.
    expect(await sending).toMatchObject({ status: 'refused' });
    expect(sent).toEqual([]);
    expect(await placesOf(c.waId, 'A pump for the well at the old school')).toEqual([]);
  });

  it('holds the erasure back while WhatsApp is being handed it, and lets it go once recorded', async () => {
    const c = await conversation();
    const answered = wamid(c.waId);
    let refused: unknown;
    const fake: WhatsAppClient = {
      sendTemplate: () => Promise.reject(new Error('a text is sent')),
      sendText: async () => {
        refused = await erase(c.contactId).catch((e: unknown) => e);
        return { messageId: answered, waId: undefined };
      },
    };
    expect(await sendQueuedMessage(job(c.messageId), workerDeps(fake))).toMatchObject({
      status: 'sent',
    });
    expect(refused).toBeInstanceOf(DomainError);
    expect((refused as DomainError).details?.reason).toBe('privacy_message_on_its_way');
    const [request] = await asMigrator(
      (m) => m<{ id: string }[]>`select id from privacy_requests where contact_id = ${c.contactId}`,
    );
    const shown = await page(request?.id ?? '');
    await executeCommand(exec, scope, erasePrivacyRequest, {
      entityId: 1,
      requestId: request?.id,
      confirm: true,
      seen: { version: shown.version, choices: [] },
    });
    expect(await placesOf(c.waId, answered)).toEqual([]);
  });

  it('is not claimed after it, and one claimed long ago and never answered holds nobody back', async () => {
    const c = await conversation();
    await asMigrator(
      (m) => m`update whatsapp_messages set send_attempted_at = now() - interval '3 minutes'
                where id = ${c.messageId}`,
    );
    await erase(c.contactId);
    // The answer that comes later still: its id is a digest from the first.
    const late = wamid(c.waId);
    await asPrincipal(workers(), ({ tx }) =>
      tx.execute(
        sql`select app.whatsapp_record_send(${c.messageId}::uuid, 'sent', ${late}, null, null)`,
      ),
    );
    expect(await placesOf(late, c.waId)).toEqual([]);
    expect(await threadOf(late)).toBe(c.threadId);
    expect(
      await executeCommand(workers(), scope, claimWhatsAppMessage, {
        entityId: 1,
        messageId: c.messageId,
      }),
    ).toMatchObject({ claimed: false });
  });
});

/** The sign by which the number is remembered, and whether it stands on the list. */
const signOf = (e164: string) => stopSignsOf(e164)[0]?.[1] ?? '';
const listed = async (e164: string): Promise<boolean> => {
  const rows = await asMigrator(
    (m) => m`select 1 from whatsapp_stops where sign = ${signOf(e164)}`,
  );
  return rows.length === 1;
};
const say = (c: { waId: string }, words: string, id = wamid(c.waId)) =>
  deliver(delivery({ messages: [text(c.waId, words, id)] }));
/** What becomes of a text a colleague types in the chat that message opened. */
async function typedIn(threadId: string): Promise<string | undefined> {
  const [row] = await asMigrator(
    (m) =>
      m<{ account_id: string }[]>`select account_id from whatsapp_threads where id = ${threadId}`,
  );
  expect(row?.account_id).toBeTruthy();
  try {
    await executeCommand(exec, scope, sendWhatsAppMessage, {
      entityId: 1,
      threadId,
      kind: 'text',
      body: 'Our visit is tomorrow',
    });
  } catch (e) {
    return (e as DomainError).details?.reason as string;
  }
  return undefined;
}

describe('a STOP whose person was erased', () => {
  it('is in force when they write again, is lifted by START, and no line of a log holds the sign or the number', async () => {
    const lines: string[] = [];
    const spies = (['log', 'info', 'warn', 'error'] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation((...line: unknown[]) => {
        lines.push(line.map(String).join(' '));
      }),
    );
    const out = vi.spyOn(process.stdout, 'write').mockImplementation((line) => {
      lines.push(String(line));
      return true;
    });
    let e164: string;
    try {
      const c = await whatsappCustomer(1);
      e164 = c.e164;
      await say(c, 'STOP');
      await erase(c.contactId);
      expect(await listed(e164)).toBe(true);

      const back = wamid(c.waId);
      await say(c, 'Hello, I need a pump', back);
      const threadId = await threadOf(back);
      expect(await listed(e164)).toBe(false);
      expect(await typedIn(threadId)).toBe('whatsapp_opted_out');
      const waiting = await asMigrator(
        (m) =>
          m`select 1 from whatsapp_messages where thread_id = ${threadId} and direction = 'outbound'`,
      );
      expect(waiting).toHaveLength(0);

      await say(c, 'START');
      expect(await typedIn(threadId)).toBeUndefined();
    } finally {
      for (const spy of [...spies, out]) spy.mockRestore();
    }
    const sign = signOf(e164);
    expect(lines.filter((l) => l.includes(sign) || l.includes(e164.slice(-10)))).toEqual([]);
    expect(await placesOf(sign)).toEqual([]);
  });

  it.each([
    ['STOP', true],
    ['START', false],
  ])('follows a %s delivered again after its chat was erased', async (words, keptAfter) => {
    const c = await whatsappCustomer(1);
    if (words === 'START') await say(c, 'STOP');
    const id = wamid(c.waId);
    // Recorded, and the handler stopped before it read the word.
    await executeCommand(workers(), scope, recordInboundWhatsApp, {
      phoneNumberId: channel.phoneNumberId,
      waId: c.waId,
      providerMessageId: id,
      kind: 'text',
      body: words,
      buttonPayload: null,
      sentAt: new Date().toISOString(),
      handledBy: 'people',
    });
    await erase(c.contactId);
    expect(await listed(c.e164)).toBe(!keptAfter);
    await new Promise((done) => setTimeout(done, 1_100));
    await say(c, words, id);
    expect(await listed(c.e164)).toBe(keptAfter);
    // It made nobody, and the number stands nowhere.
    expect(await placesOf(c.waId, c.waId.slice(2))).toEqual([]);
  });
});

describe('the ids WhatsApp gave the messages of an erased person', () => {
  it('hold the number no more, and a receipt that comes late still finds its message', async () => {
    const c = await conversation();
    const answered = wamid(c.waId);
    await sendQueuedMessage(job(c.messageId), workerDeps(client(answered).fake));
    expect(await placesOf(c.asked, answered)).toEqual([
      'whatsapp_message_keys.provider_message_id',
      'whatsapp_messages.provider_message_id',
    ]);
    await erase(c.contactId);
    // Nor in the middle of a word: the number is there in base64, and its place in it is known.
    expect(await placesOf(c.asked, answered, c.waId, c.asked.slice(6, 24))).toEqual([]);

    await deliver(
      delivery({
        statuses: [
          {
            id: answered,
            status: 'read',
            timestamp: String(Math.floor(Date.now() / 1000)),
            recipient_id: c.waId,
          },
        ],
      }),
    );
    const [message] = await asMigrator(
      (m) =>
        m<{ status: string }[]>`select status from whatsapp_messages where id = ${c.messageId}`,
    );
    expect(message?.status).toBe('read');
    expect(await placesOf(c.asked, answered, c.waId)).toEqual([]);
  });

  it('never reach the audit trail whole, when a command on them fails', async () => {
    const waId = `91${testPhone()}`;
    const id = wamid(waId);
    const inbound = {
      phoneNumberId: newId(),
      waId,
      providerMessageId: id,
      kind: 'text',
      body: 'Hello',
      buttonPayload: null,
      sentAt: new Date().toISOString(),
      handledBy: 'people',
      platform: false,
    };
    await expect(
      executeCommand(workers(), scope, recordInboundWhatsApp, inbound),
    ).rejects.toThrow();
    await expect(
      executeCommand(exec, scope, recordWhatsAppStatus, {
        providerMessageId: id,
        status: 'read',
        at: new Date().toISOString(),
        errorCode: null,
      }),
    ).rejects.toThrow();
    const lead = {
      entityId: 1,
      channel: 'whatsapp',
      pipelineKey: 'none',
      externalId: id,
      contact: { name: 'Person', phone: `+${waId}` },
    };
    await expect(
      ingestThroughCommand({ input: lead as never, idempotencyKey: newId() }),
    ).rejects.toThrow();
    expect(await placesOf(id)).toEqual([]);
    // By its first letters: the trail covers any long run of figures in it.
    expect(await placesOf(providerIdDigest(id).slice(0, 14))).toEqual(['audit_logs.input_json']);
  });
});

describe('a message delivered again after its person was erased', () => {
  it.each([
    ['a text', (from: string, id: string) => text(from, 'Need a pump', id)],
    ['a STOP', (from: string, id: string) => text(from, 'STOP', id)],
    [
      'a photo',
      (from: string, id: string) => ({
        from,
        id,
        timestamp: '1767600000',
        type: 'image',
        image: { id: 'media-1', mime_type: 'image/png' },
      }),
    ],
  ])('%s makes nobody anew, fetches nothing and answers nothing', async (_what, message) => {
    const c = await whatsappCustomer(1);
    const name = `Person ${testTag(10)}`;
    const id = wamid(c.waId);
    const store = memoryFileStore();
    let fetched = 0;
    const over = {
      store,
      downloadMedia: () => {
        fetched += 1;
        return Promise.reject(new Error('nothing is fetched'));
      },
    };
    const payload = delivery({ messages: [message(c.waId, id)] }, [
      { wa_id: c.waId, profile: { name } },
    ]);
    // The first delivery stops after the message was recorded.
    if (_what === 'a photo') await expect(deliver(payload, over)).rejects.toThrow();
    else await deliver(payload, over);
    const threadId = await threadOf(id);
    await erase(c.contactId);
    const before = await asMigrator(
      (m) => m`select * from whatsapp_messages where thread_id = ${threadId} order by id`,
    );
    fetched = 0;
    await deliver(payload, over);
    expect(fetched).toBe(0);
    expect(await placesOf(id, c.waId, name)).toEqual([]);
    expect(
      await asMigrator(
        (m) => m`select * from whatsapp_messages where thread_id = ${threadId} order by id`,
      ),
    ).toEqual(before);
  });

  it('nor does the first delivery, when the erasure comes between its record and the intake', async () => {
    // A chat of a customer another company has: this one's intake is asked for the number.
    const c = await whatsappCustomer(2);
    const name = `Person ${testTag(10)}`;
    const id = wamid(c.waId);
    const erased: string[] = [];
    await deliver(
      delivery({ messages: [text(c.waId, 'Need a pump', id)] }, [
        { wa_id: c.waId, profile: { name } },
      ]),
      {
        ingestLead: async (call) => {
          const both = await createTestPrincipal('executive', [1, 2]);
          const thread = await threadOf(id);
          const { id: requestId } = await executeCommand(
            both,
            { entityIds: [2] },
            logPrivacyRequest,
            {
              entityId: 2,
              kind: 'erasure',
              subject: { kind: 'contact', id: c.contactId },
              details: 'Asked by phone',
              receivedOn: '2026-01-05',
            },
          );
          await executeCommand(both, { entityIds: [2] }, startPrivacyRequest, {
            entityId: 2,
            requestId,
          });
          await asPrincipal(both, ({ tx }) =>
            tx.execute(sql`select app.erase_privacy_subject(2::smallint, ${requestId}::uuid)`),
          );
          const [gone] = await asMigrator(
            (m) =>
              m<
                { gone: boolean }[]
              >`select wa_id is null as gone from whatsapp_threads where id = ${thread}`,
          );
          erased.push(String(gone?.gone));
          return ingestThroughCommand(call);
        },
      },
    );
    expect(erased).toEqual(['true']);
    expect(await placesOf(id, c.waId, name)).toEqual([]);
  });
});
