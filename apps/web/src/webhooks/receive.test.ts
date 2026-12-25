import { LOST_FOR_DAYS, newId, type WebhookProvider } from '@shakti/contracts';
import { isAadhaarNumber, verhoeffCheckDigit } from '@shakti/contracts/masking';
import { memoryKeyValue } from '@shakti/domain';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import whatsappInbound from '../integrations/whatsapp/fixtures/inbound-text.json';
import googleLeadform from './fixtures/google-leadform.json';
import type { QStashConfig } from '../workers/qstash';
import { WEBHOOK_BODY_MAX_BYTES, WEBHOOK_VERIFIERS, type WebhookEnv } from './providers';
import { metaHandshake, receiveWebhook, storedChecksum, type WebhookDeps } from './receive';
import { lastRefusals, refusedKey, refusedLately } from './refusals';
import {
  everyProvider,
  exotelIncomingDelivery,
  googleDelivery,
  TEST_ORIGIN,
  TEST_WEBHOOK_ENV,
  whatsappDelivery,
  type SignedDelivery,
} from './signed-deliveries';

// The webhook routes' helper on stand-in stores (docs/03-roadmap-appendix/phase2.md §5.1); the same
// routes on real Postgres are in apps/web/tests/webhooks.test.ts.

const NOW = new Date();

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');
const spaced = (d: string): string => `${d.slice(0, 4)} ${d.slice(4, 8)} ${d.slice(8)}`;

/** Made up, its last digit the Verhoeff check digit as a real Aadhaar number's is. */
const AADHAAR = `23456789012${verhoeffCheckDigit('23456789012')}`;
const MASKED = `XXXXXXXX${AADHAAR.slice(8)}`;

/** The Aadhaar-shaped numbers ending as `number` does whose first eight digits lie near its own. */
function candidates(number: string): string[] {
  const first = Number(number.slice(0, 8));
  const out: string[] = [];
  for (let p = first - 5_000; p <= first + 5_000; p += 1) {
    const candidate = `${String(p).padStart(8, '0')}${number.slice(8)}`;
    if (isAadhaarNumber(candidate)) out.push(candidate);
  }
  return out;
}

/** A WhatsApp text with the number typed in it, under a message id of its own (`unique`). */
async function typedWhatsApp(unique: string = newId()) {
  const body = JSON.stringify(whatsappInbound)
    .replace('5 HP submersible ka rate batao', `Aadhaar ${AADHAAR}, 5 HP ka rate batao`)
    .replace(/"wamid\.[^"]+"/, `"wamid.${unique}"`);
  const whatsapp = whatsappDelivery(newId(), JSON.parse(body));
  return { whatsapp, raw: await whatsapp.request().text() };
}
const QUEUE: QStashConfig = {
  token: 'queue key for the webhook tests',
  currentSigningKey: 'signing key one for the webhook tests',
  nextSigningKey: 'signing key two for the webhook tests',
  baseUrl: undefined,
  publishUrl: `${TEST_ORIGIN}/api/v1/workers/outbox/publish`,
};

interface Harness {
  deps: Partial<WebhookDeps>;
  rows: Map<
    string,
    { id: string; provider: string; eventId: string; payload: unknown; sha256: string }
  >;
  published: { inboxId: string; deduplicationId: string }[];
  processed: string[];
  keyValue: ReturnType<typeof memoryKeyValue>;
}

function harness(over: Partial<WebhookDeps> = {}, queue: QStashConfig | null = QUEUE): Harness {
  const rows: Harness['rows'] = new Map();
  const published: Harness['published'] = [];
  const processed: string[] = [];
  const keyValue = memoryKeyValue();
  const deps: Partial<WebhookDeps> = {
    env: { ...TEST_WEBHOOK_ENV },
    now: () => NOW,
    receiverConfigured: () => true,
    keyValue: () => keyValue,
    store: (provider, eventId, payload, sha256) => {
      const key = `${provider}:${eventId}`;
      const found = rows.get(key);
      if (found !== undefined) return Promise.resolve({ inboxId: found.id, repeated: true });
      const id = newId();
      rows.set(key, { id, provider, eventId, payload, sha256 });
      return Promise.resolve({ inboxId: id, repeated: false });
    },
    qstash: () => queue ?? undefined,
    publish: (_config, inboxId, deduplicationId) => {
      published.push({ inboxId, deduplicationId });
      return Promise.resolve();
    },
    later: (task) => {
      void task();
    },
    process: (inboxId) => {
      processed.push(inboxId);
      return Promise.resolve({ inboxId, outcome: 'processed', handled: false });
    },
    ...over,
  };
  return { deps, rows, published, processed, keyValue };
}

function route(provider: WebhookProvider, h: Harness) {
  return receiveWebhook(provider, WEBHOOK_VERIFIERS[provider] as never, {
    deps: h.deps,
    ...(provider === 'exotel_incoming' ? { source: 'query' as const } : {}),
  });
}

function call(d: SignedDelivery, h: Harness, tampered = false) {
  return route(d.provider, h)(tampered ? d.tampered() : d.request(), {
    params: Promise.resolve(tampered ? (d.tamperedParams ?? d.params) : d.params),
  });
}

describe('receiveWebhook', () => {
  it('stores every provider’s signed delivery once and publishes it under its row id, within 2 seconds', async () => {
    for (const d of await everyProvider(NOW)) {
      const h = harness();
      const started = performance.now();
      const answer = await call(d, h);
      expect(performance.now() - started, d.provider).toBeLessThan(2_000);
      expect({ provider: d.provider, status: answer.status }).toEqual({
        provider: d.provider,
        status: 200,
      });
      expect(await answer.json()).toEqual({ received: true });
      expect(answer.headers.get('cache-control')).toBe('no-store');
      const [row] = [...h.rows.values()];
      expect(h.rows.size, d.provider).toBe(1);
      expect(h.published).toEqual([{ inboxId: row?.id, deduplicationId: row?.id }]);
      expect(row?.sha256).toMatch(/^[0-9a-f]{64}$/);
      // A repeat is the same row, answered alike and published no more.
      const again = await call(d, h);
      expect(again.status).toBe(200);
      expect(h.rows.size).toBe(1);
      expect(h.published).toHaveLength(1);
    }
  });

  it('stores a delivery to a route with no path parameter, whose params Next.js resolves to undefined', async () => {
    // As `next start` and the hosted platform call `meta/whatsapp`, `meta/leadgen`, `google/leadform`,
    // `exotel/call-status` and `livekit` (G2's webhook load found these answering 500).
    for (const d of (await everyProvider(NOW)).filter((p) => p.provider !== 'exotel_incoming')) {
      const h = harness();
      const answer = await route(d.provider, h)(d.request(), {
        params: Promise.resolve(undefined),
      });
      expect({ provider: d.provider, status: answer.status }).toEqual({
        provider: d.provider,
        status: 200,
      });
      expect(h.rows.size, d.provider).toBe(1);
    }
    // The Passthru route still reads its secret segment from real params.
    const incoming = exotelIncomingDelivery();
    const h = harness();
    const answer = await route('exotel_incoming', h)(incoming.request(), {
      params: Promise.resolve({ secret: TEST_WEBHOOK_ENV.EXOTEL_INCOMING_SECRET }),
    });
    expect(answer.status).toBe(200);
    expect(h.rows.size).toBe(1);
  });

  it('keys each provider on its own event id, and WhatsApp’s batches on the body', async () => {
    const h = harness();
    for (const d of await everyProvider(NOW)) await call(d, h);
    const ids = Object.fromEntries([...h.rows.values()].map((r) => [r.provider, r.eventId]));
    expect(ids.meta_whatsapp).toMatch(/^[0-9a-f]{64}$/);
    expect(ids.meta_whatsapp).toBe(
      [...h.rows.values()].find((r) => r.provider === 'meta_whatsapp')?.sha256,
    );
    expect(ids.meta_leadgen).toMatch(/^[0-9a-f-]{36}$/);
    expect(ids.google_leadform).toMatch(/^[0-9a-f-]{36}$/);
    expect(ids.exotel_status).toMatch(/^[0-9a-f-]{36}:completed$/);
    expect(ids.exotel_incoming).toMatch(/^[0-9a-f-]{36}$/);
    expect(ids.livekit).toMatch(/^EV_/);
  });

  it('drops the Google form key from what it keeps, and takes the checksum of what it keeps', async () => {
    const h = harness();
    const d = googleDelivery();
    await call(d, h);
    const [row] = [...h.rows.values()];
    expect(row?.payload).not.toHaveProperty('google_key');
    expect(row?.payload).toHaveProperty('lead_id');
    expect(row?.sha256).toBe(sha256(JSON.stringify(row?.payload)));
    expect(row?.sha256).toBe(storedChecksum(row?.payload));
    expect(row?.sha256).not.toBe(sha256(await d.request().text()));
  });

  it('masks an identity number a person typed before storing, and keys and checks the row on what it stores', async () => {
    const { whatsapp, raw } = await typedWhatsApp();
    const h = harness();
    expect((await call(whatsapp, h)).status).toBe(200);
    expect(raw).toContain(AADHAAR);
    const [row] = [...h.rows.values()];
    const stored = JSON.stringify(row?.payload);
    expect(stored).toContain(`Aadhaar ${MASKED}, 5 HP ka rate batao`);
    expect(stored).not.toContain(AADHAAR.slice(0, 8));
    // Everything else as it came: the sender's number, the ids and the times.
    expect(stored).toBe(raw.replace(AADHAAR, MASKED));
    // The checksum, and WhatsApp's event id with it, is of the stored payload, not of the bytes.
    expect(row?.sha256).toBe(sha256(stored));
    expect(row?.sha256).not.toBe(sha256(raw));
    expect(row?.eventId).toBe(row?.sha256);
    // Delivered again, the same bytes mask to the same text: the same row, published once.
    expect((await call(whatsapp, h)).status).toBe(200);
    expect(h.rows.size).toBe(1);
    expect(h.published).toHaveLength(1);

    const leadId = newId();
    const lead = {
      ...googleLeadform,
      lead_id: leadId,
      google_key: TEST_WEBHOOK_ENV.GOOGLE_LEADFORM_KEY,
      user_column_data: [
        ...googleLeadform.user_column_data,
        { column_id: 'what_do_you_need', string_value: `Aadhaar ${AADHAAR}` },
      ],
    };
    const g = harness();
    const answer = await route(
      'google_leadform',
      g,
    )(
      new Request(`${TEST_ORIGIN}/api/v1/webhooks/google/leadform`, {
        method: 'POST',
        body: JSON.stringify(lead),
        headers: { 'content-type': 'application/json' },
      }),
    );
    expect(answer.status).toBe(200);
    const [google] = [...g.rows.values()];
    expect(google?.eventId).toBe(leadId);
    expect(JSON.stringify(google?.payload)).not.toContain(AADHAAR.slice(0, 8));
    expect(google?.sha256).toBe(sha256(JSON.stringify(google?.payload)));
    expect(google?.payload).toMatchObject({
      user_column_data: [
        ...googleLeadform.user_column_data,
        { column_id: 'what_do_you_need', string_value: `Aadhaar ${MASKED}` },
      ],
    });
  });

  it('stores nothing the hidden digits can be found by: trying each candidate matches no column', async () => {
    const { whatsapp, raw } = await typedWhatsApp();
    const h = harness();
    await call(whatsapp, h);
    const [row] = [...h.rows.values()];
    const stored = JSON.stringify(row?.payload);
    // The reviewer's search: each number with the four digits kept, a first digit of 2 to 9 and
    // a valid check digit, written back into the stored text in place of the masked one, hashed
    // and compared with every stored column. Here the candidates are those whose first eight
    // digits lie within 5,000 of the real ones, the real number among them.
    const found = (hashes: readonly string[]) =>
      candidates(AADHAAR).filter((c) => {
        const text = stored.replace(MASKED, c);
        return hashes.includes(sha256(text)) || hashes.includes(sha256(text.replace(c, spaced(c))));
      });
    // The search works: against a checksum of the bytes as they came, it finds the number.
    expect(found([sha256(raw)])).toEqual([AADHAAR]);
    // Against what is stored, it finds nothing, and the payload holds none of the candidates.
    expect(found([row?.sha256 ?? '', row?.eventId ?? ''])).toEqual([]);
    expect(candidates(AADHAAR).filter((c) => stored.includes(c.slice(0, 8)))).toEqual([]);
  });

  it('keeps the signed call reference beside Exotel’s fields, over any the body names', async () => {
    const h = harness();
    const [, , , status] = await everyProvider(NOW);
    if (status === undefined) throw new Error('expected the Exotel status delivery');
    await call(status, h);
    const [row] = [...h.rows.values()];
    const payload = row?.payload as Record<string, unknown>;
    expect(payload.bos_ref).toBe(payload.CallSid);
    expect(payload.Status).toBe('completed');
  });

  it('refuses a changed byte with 401, stores nothing and counts it for the hour', async () => {
    for (const d of await everyProvider(NOW)) {
      const h = harness();
      const answer = await call(d, h, true);
      expect({ provider: d.provider, status: answer.status }).toEqual({
        provider: d.provider,
        status: 401,
      });
      const body = (await answer.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe('unauthorized');
      expect(h.rows.size).toBe(0);
      expect(h.published).toEqual([]);
      expect(await h.keyValue.get(refusedKey(d.provider, NOW))).toBe('1');
      expect(await refusedLately(h.keyValue, d.provider, NOW)).toEqual({
        lastDay: 1,
        mayBeMissing: 1,
      });
      expect(await lastRefusals(h.keyValue, d.provider)).toEqual([NOW.toISOString()]);
    }
  });

  it('counts a stranger’s post with no secret at all, and keeps no time of it', async () => {
    for (const d of await everyProvider(NOW)) {
      const h = harness();
      const signed = d.request();
      const { origin, pathname } = new URL(signed.url);
      const body = signed.method === 'GET' ? undefined : '{"hello": "there"}';
      for (let i = 0; i < 3; i += 1) {
        const answer = await route(d.provider, h)(
          new Request(`${origin}${pathname}`, {
            method: signed.method,
            ...(body === undefined ? {} : { body }),
          }),
          { params: Promise.resolve({}) },
        );
        expect({ provider: d.provider, status: answer.status }).toEqual({
          provider: d.provider,
          status: 401,
        });
      }
      expect(await refusedLately(h.keyValue, d.provider, NOW)).toEqual({
        lastDay: 3,
        mayBeMissing: 0,
      });
      expect(await lastRefusals(h.keyValue, d.provider)).toEqual([]);
    }
  });

  it('still refuses when the count cannot be kept', async () => {
    const h = harness({
      keyValue: () => {
        throw new Error('store down');
      },
    });
    const answer = await call(googleDelivery(newId(), 'a key that is not ours'), h);
    expect(answer.status).toBe(401);
  });

  it('answers integration_unavailable before reading anything while the secret or the connection is unset', async () => {
    const d = whatsappDelivery();
    const noSecret = harness({ env: { ...TEST_WEBHOOK_ENV, WHATSAPP_APP_SECRET: '' } });
    const answer = await call(d, noSecret);
    expect(answer.status).toBe(503);
    expect(((await answer.json()) as { error: { code: string } }).error.code).toBe(
      'integration_unavailable',
    );
    expect(noSecret.rows.size).toBe(0);
    const noReceiver = harness({ receiverConfigured: () => false });
    expect((await call(d, noReceiver)).status).toBe(503);
  });

  it('refuses a body over the cap with 400 before checking it, and counts it as a stranger’s', async () => {
    const h = harness();
    const big = JSON.stringify({ lead_id: 'x', padding: 'p'.repeat(WEBHOOK_BODY_MAX_BYTES) });
    const answer = await route(
      'google_leadform',
      h,
    )(new Request(`${TEST_ORIGIN}/api/v1/webhooks/google/leadform`, { method: 'POST', body: big }));
    expect(answer.status).toBe(400);
    expect(await refusedLately(h.keyValue, 'google_leadform', NOW)).toEqual({
      lastDay: 1,
      mayBeMissing: 0,
    });
    expect(await lastRefusals(h.keyValue, 'google_leadform')).toEqual([]);
  });

  it('answers 503 when the delivery cannot be stored, so the provider sends it again', async () => {
    const h = harness({ store: () => Promise.reject(new Error('statement timeout')) });
    const answer = await call(whatsappDelivery(), h);
    expect(answer.status).toBe(503);
    expect(h.published).toEqual([]);
  });

  it('counts what could not be stored as missing only where it is never sent again', async () => {
    for (const d of await everyProvider(NOW)) {
      const h = harness({ store: () => Promise.reject(new Error('statement timeout')) });
      expect((await call(d, h)).status).toBe(503);
      const lost = d.provider === 'exotel_incoming' ? 1 : 0;
      expect(await refusedLately(h.keyValue, d.provider, NOW), d.provider).toEqual({
        lastDay: lost,
        mayBeMissing: lost,
      });
      // The secret was right, so nothing says that it is wrong.
      expect(await lastRefusals(h.keyValue, d.provider)).toEqual([]);
    }
  });

  it('knows on Monday what was turned away on Saturday, and no longer on Tuesday', async () => {
    // The store forgets by its own clock, as the counts would be forgotten.
    let clock = NOW.getTime();
    const keyValue = memoryKeyValue(() => clock);
    const h = harness({ keyValue: () => keyValue });
    const [wrong] = (await everyProvider(NOW)).filter((d) => d.provider === 'google_leadform');
    if (wrong === undefined) throw new Error('expected the lead form’s delivery');
    for (let i = 0; i < 4; i += 1) await call(wrong, h, true);
    const after = (hours: number) => {
      clock = NOW.getTime() + hours * 3_600_000;
      return refusedLately(keyValue, 'google_leadform', new Date(clock));
    };
    expect(await after(40)).toEqual({ lastDay: 0, mayBeMissing: 4 });
    expect(await after(LOST_FOR_DAYS * 24 - 1)).toEqual({ lastDay: 0, mayBeMissing: 4 });
    expect(await after(LOST_FOR_DAYS * 24 + 1)).toEqual({ lastDay: 0, mayBeMissing: 0 });
  });

  it('answers 503 within 2 seconds when the store does not answer in its share', async () => {
    const h = harness({ store: () => new Promise(() => undefined) });
    const started = performance.now();
    const answer = await call(whatsappDelivery(), h);
    expect(answer.status).toBe(503);
    expect(performance.now() - started).toBeLessThan(2_000);
    expect(h.published).toEqual([]);
  });

  it('gives the publish what is left of the 2 seconds', async () => {
    const budgets: number[] = [];
    const h = harness({
      publish: (_config, _inboxId, _dedup, timeoutMs) => {
        budgets.push(timeoutMs);
        return Promise.resolve();
      },
    });
    await call(whatsappDelivery(), h);
    expect(budgets[0]).toBeGreaterThanOrEqual(200);
    expect(budgets[0]).toBeLessThanOrEqual(1_800);
  });

  it('answers 200 when the publish fails: the sweep publishes the row later', async () => {
    const h = harness({ publish: () => Promise.reject(new Error('no answer within 800 ms')) });
    const answer = await call(whatsappDelivery(), h);
    expect(answer.status).toBe(200);
    expect(h.rows.size).toBe(1);
  });

  it('without a queue processes the new row in this process after the answer', async () => {
    const h = harness({}, null);
    const d = whatsappDelivery();
    await call(d, h);
    await call(d, h);
    expect(h.published).toEqual([]);
    expect(h.processed).toEqual([[...h.rows.values()][0]?.id]);
  });

  it('drops NUL characters, which Postgres keeps in no JSON text', async () => {
    const h = harness();
    const d = whatsappDelivery(newId(), {
      object: 'whatsapp_business_account',
      entry: [{ id: '1', changes: [{ field: 'other', value: { note: 'a\u0000b' } }] }],
    });
    await call(d, h);
    expect(JSON.stringify([...h.rows.values()][0]?.payload)).not.toContain('\\u0000');
  });
});

describe('the Meta subscription check', () => {
  const handshake = (env: WebhookEnv) =>
    metaHandshake('meta_whatsapp', WEBHOOK_VERIFIERS.meta_whatsapp, {
      env,
      receiverConfigured: () => true,
    });
  const at = (token: string) =>
    new Request(
      `${TEST_ORIGIN}/api/v1/webhooks/meta/whatsapp?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(token)}&hub.challenge=1158201444`,
    );

  it('answers the challenge as text for the verify phrase', async () => {
    const answer = handshake({ ...TEST_WEBHOOK_ENV })(at(TEST_WEBHOOK_ENV.WHATSAPP_VERIFY_TOKEN));
    expect(answer.status).toBe(200);
    expect(answer.headers.get('content-type')).toContain('text/plain');
    expect(await answer.text()).toBe('1158201444');
  });

  it('answers forbidden for another phrase, and unavailable while unset', () => {
    expect(handshake({ ...TEST_WEBHOOK_ENV })(at('a guess')).status).toBe(403);
    expect(handshake({})(at('anything')).status).toBe(503);
  });
});
