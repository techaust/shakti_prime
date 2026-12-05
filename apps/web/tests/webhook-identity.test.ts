import { newId } from '@shakti/contracts';
import { verhoeffCheckDigit } from '@shakti/contracts/masking';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  asOutboxPublisher,
  closeDb,
  testPhone,
  whatsappChannel,
  type WhatsAppChannelFixture,
} from '@shakti/db/testing';
import { closeWebhookDb } from '@shakti/db/webhooks';
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi, type MockInstance } from 'vitest';

// SECURITY §5 for the webhook backbone (phase 2 design §5.1): a WhatsApp text and a photo's caption
// carrying a typed Aadhaar number are delivered through the signed route on real Postgres and
// processed by the worker in this process (no queue, as locally and in CI). The number's digits
// but its last four are then nowhere: not in `webhook_inbox.payload_json`, the message rows, an
// audit row, an event, a log line or an error report. The number is made up, its last digit the
// Verhoeff check digit as a real one's is.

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

const { POST: WHATSAPP } = await import('../src/app/api/v1/webhooks/meta/whatsapp/route');
const { TEST_WEBHOOK_ENV, whatsappDelivery } = await import('../src/webhooks/signed-deliveries');
const { logger } = await import('../src/log');

const BASE = '27456789013';
const AADHAAR = `${BASE}${verhoeffCheckDigit(BASE)}`;
const SPACED = `${AADHAAR.slice(0, 4)} ${AADHAAR.slice(4, 8)} ${AADHAAR.slice(8)}`;
/** Every way the hidden digits could be written: whole, spaced, or its first eight together. */
const HIDDEN = [AADHAAR, SPACED, AADHAAR.slice(0, 8), SPACED.slice(0, 9)];
const LAST_FOUR = AADHAAR.slice(8);

const QUEUE = ['QSTASH_TOKEN', 'QSTASH_CURRENT_SIGNING_KEY', 'QSTASH_NEXT_SIGNING_KEY'] as const;
const saved = new Map<string, string | undefined>();
const printed: string[] = [];
let logCalls: MockInstance<typeof logger.log>;
let channel: WhatsAppChannelFixture;
let started: Date;

beforeAll(async () => {
  for (const name of [...QUEUE, ...Object.keys(TEST_WEBHOOK_ENV)])
    saved.set(name, process.env[name]);
  for (const name of QUEUE) Reflect.deleteProperty(process.env, name);
  Object.assign(process.env, TEST_WEBHOOK_ENV);
  // With a Sentry address, every `error` line is an error report too.
  vi.stubEnv('SENTRY_DSN', 'https://publickey@o4501.ingest.us.sentry.io/4502');
  // Every line the application prints: the JSON logger writes its info lines to stdout, its
  // warnings and errors through the console.
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      printed.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
    });
  }
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk: string | Uint8Array) => {
    printed.push(typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk));
    return true;
  });
  // And every field handed to the logger before its redaction, still written and reported.
  logCalls = vi.spyOn(logger, 'log');
  channel = await whatsappChannel(1);
  started = new Date(Date.now() - 1_000);
});

afterAll(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  for (const [name, value] of saved) {
    if (value === undefined) Reflect.deleteProperty(process.env, name);
    else process.env[name] = value;
  }
  await closeWebhookDb();
  await closeOutboxDb();
  await closeDb();
});

interface InboxRow {
  event_id: string;
  sha256: string;
  processed: boolean;
  failed: boolean;
  error_code: string | null;
  payload: string;
}

/** The deliveries stored since the case started that hold the message `messageId`. */
function rowsOf(messageId: string): Promise<InboxRow[]> {
  return asMigrator(
    (m) => m<InboxRow[]>`
      select provider_event_id as event_id, payload_sha256 as sha256,
             processed_at is not null as processed, failed_at is not null as failed, error_code,
             payload_json::text as payload
        from webhook_inbox
       where provider = 'meta_whatsapp' and received_at >= ${started}
         and payload_json::text like ${`%${messageId}%`}`,
  );
}

/** The stored delivery holding `messageId` once the worker has handled it, up to ten seconds. */
async function handled(messageId: string): Promise<InboxRow> {
  for (let i = 0; i < 100; i += 1) {
    const [row] = await rowsOf(messageId);
    if (row !== undefined && (row.processed || row.failed)) return row;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`delivery of ${messageId} was not handled`);
}

describe('an identity number typed into WhatsApp (SECURITY §5)', () => {
  it('is masked in the stored delivery and the message rows, and is in no audit row, event, log line or error report', async () => {
    const waId = `91${testPhone()}`;
    const textId = `wamid.${newId()}`;
    const photoId = `wamid.${newId()}`;
    const at = String(Math.floor(Date.now() / 1000));
    const d = whatsappDelivery(newId(), {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'waba-identity',
          changes: [
            {
              field: 'messages',
              value: {
                messaging_product: 'whatsapp',
                metadata: {
                  display_phone_number: '919000000001',
                  phone_number_id: channel.phoneNumberId,
                },
                contacts: [{ profile: { name: 'Bhagwati' }, wa_id: waId }],
                messages: [
                  {
                    from: waId,
                    id: textId,
                    timestamp: at,
                    type: 'text',
                    text: { body: `Mera Aadhaar ${SPACED} hai` },
                  },
                  {
                    from: waId,
                    id: photoId,
                    timestamp: at,
                    type: 'image',
                    // A file type the chat keeps no copy of, so no download is needed here.
                    image: { id: `media-${newId()}`, mime_type: 'image/gif', caption: AADHAAR },
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    const raw = await d.request().text();
    expect(raw).toContain(AADHAAR);
    const answer = await WHATSAPP(d.request(), { params: Promise.resolve(undefined) });
    expect(answer.status).toBe(200);

    const row = await handled(textId);
    expect(row).toMatchObject({ processed: true, error_code: null });
    // The checksum, and the event id with it, is not of the bytes that held the number.
    const rawSha = createHash('sha256').update(raw).digest('hex');
    expect(row.sha256).not.toBe(rawSha);
    expect(row.event_id).toBe(row.sha256);
    // Delivered again, it masks to the same text and finds its row: still one.
    expect((await WHATSAPP(d.request(), { params: Promise.resolve(undefined) })).status).toBe(200);
    expect(await rowsOf(textId)).toHaveLength(1);
    expect(row.payload).toContain(`Mera Aadhaar XXXX XXXX ${LAST_FOUR} hai`);
    expect(row.payload).toContain(`"caption": "XXXXXXXX${LAST_FOUR}"`);
    // The sender's number is the worker's to read, as it came.
    expect(row.payload).toContain(`"from": "${waId}"`);

    // The message rows hold the text masked as before: the worker's masking changes nothing more.
    const messages = await asMigrator(
      (m) => m<{ id: string; body: string | null }[]>`
        select provider_message_id as id, body_masked as body from whatsapp_messages
         where provider_message_id in (${textId}, ${photoId}) order by provider_message_id`,
    );
    expect(Object.fromEntries(messages.map((r) => [r.id, r.body]))).toEqual({
      [textId]: `Mera Aadhaar XXXX XXXX ${LAST_FOUR} hai`,
      [photoId]: `XXXXXXXX${LAST_FOUR}`,
    });

    const audit = await asMigrator(
      (m) => m<{ t: string }[]>`
        select to_jsonb(a)::text as t from audit_logs a where created_at >= ${started}`,
    );
    const events = await asOutboxPublisher(
      (p) => p<{ t: string }[]>`
        select to_jsonb(o)::text as t from outbox_events o where created_at >= ${started}`,
    );
    // The capture is live: the route's own line is among what it caught.
    const logged = logCalls.mock.calls.map((call) => JSON.stringify(call));
    expect(logged.join('\n')).toContain('webhooks.received');
    const everything = [
      row.payload,
      row.event_id,
      row.sha256,
      ...messages.map((r) => r.body ?? ''),
      ...audit.map((r) => r.t),
      ...events.map((r) => r.t),
      ...printed,
      ...logged,
      JSON.stringify(sentry.calls),
    ].join('\n');
    for (const hidden of HIDDEN) expect(everything).not.toContain(hidden);
  });
});
