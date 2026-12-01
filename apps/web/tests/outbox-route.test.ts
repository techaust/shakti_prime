import { ErrorEnvelope, newId, OutboxPublishResponse } from '@shakti/contracts';
import { closeOutboxDb } from '@shakti/db/outbox';
import { asMigrator, asOutboxPublisher, closeDb, settleOutbox } from '@shakti/db/testing';
import { OUTBOX_BATCH_SIZE } from '@shakti/domain';
import type * as QStash from '@upstash/qstash';
import { createHash, createHmac } from 'node:crypto';
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from 'vitest';
import { leaveEventsWaiting } from './support/outbox-backlog';

// Sentry's cron check-in, recorded rather than sent.
const checkIns = vi.hoisted(() => ({ sent: [] as [string, string][] }));
vi.mock('../src/observability/check-ins', () => ({
  sendCheckIn: (job: string, status: string) => {
    checkIns.sent.push([job, status]);
    return Promise.resolve();
  },
}));

// The QStash client as the publisher calls it, so no run leaves this machine: every batch is
// kept and every message accepted. The signature check is the package's own.
const queue = vi.hoisted(() => ({ batches: [] as { body: { id?: string } }[][] }));
vi.mock('@upstash/qstash', async (importOriginal) => ({
  ...(await importOriginal<typeof QStash>()),
  Client: class {
    batchJSON(messages: { body: { id?: string } }[]) {
      queue.batches.push(messages);
      return Promise.resolve(messages.map(() => ({ messageId: 'm', url: 'u' })));
    }
    urlGroups = { addEndpoints: () => Promise.resolve() };
  },
}));

const { POST } = await import('../src/app/api/v1/workers/outbox/publish/route');

// Low-entropy phrases, so the secret scan never mistakes them for real keys (CLAUDE.md).
const CURRENT_KEY = 'outbox-route-test-current-signing-key';
const NEXT_KEY = 'outbox-route-test-next-signing-key';
const ROUTE_URL = 'http://localhost:3000/api/v1/workers/outbox/publish';
const QSTASH_ENV = [
  'QSTASH_TOKEN',
  'QSTASH_CURRENT_SIGNING_KEY',
  'QSTASH_NEXT_SIGNING_KEY',
] as const;
const saved = new Map<string, string | undefined>();

let outbound: MockInstance<typeof fetch>;
beforeEach(() => {
  queue.batches.length = 0;
  outbound = vi.spyOn(globalThis, 'fetch');
  for (const name of [...QSTASH_ENV, 'BETTER_AUTH_URL']) saved.set(name, process.env[name]);
  process.env.QSTASH_TOKEN = 'outbox-route-test-token';
  process.env.QSTASH_CURRENT_SIGNING_KEY = CURRENT_KEY;
  process.env.QSTASH_NEXT_SIGNING_KEY = NEXT_KEY;
  process.env.BETTER_AUTH_URL = 'http://localhost:3000';
});
afterEach(() => {
  // Nothing in this file reaches the network: the queue above stands in for QStash.
  const called = outbound.mock.calls.map(([target]) =>
    target instanceof Request ? target.url : String(target),
  );
  outbound.mockRestore();
  expect(called).toEqual([]);
  for (const [name, value] of saved) {
    if (value === undefined) Reflect.deleteProperty(process.env, name);
    else process.env[name] = value;
  }
});
afterAll(async () => {
  await closeOutboxDb();
  await closeDb();
});

const base64url = (value: string | Buffer) => Buffer.from(value).toString('base64url');

/** A signature as QStash makes it: an HS256 token naming the route and the body's hash. */
function sign(body: string, options: { key?: string; url?: string } = {}): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const claims = base64url(
    JSON.stringify({
      iss: 'Upstash',
      sub: options.url ?? ROUTE_URL,
      iat: now,
      nbf: now,
      exp: now + 300,
      jti: newId(),
      body: createHash('sha256').update(body).digest('base64url'),
    }),
  );
  const signature = createHmac('sha256', options.key ?? CURRENT_KEY)
    .update(`${header}.${claims}`)
    .digest('base64url');
  return `${header}.${claims}.${signature}`;
}

function call(
  body: string,
  signature?: string,
  requestId?: string,
  extra: Record<string, string> = {},
): Promise<Response> {
  const headers = new Headers({ 'content-type': 'application/json', ...extra });
  if (signature !== undefined) headers.set('upstash-signature', signature);
  if (requestId !== undefined) headers.set('x-request-id', requestId);
  return POST(new Request(ROUTE_URL, { method: 'POST', headers, body }));
}

/** A due event; by default of a type nobody listens to yet. */
async function pendingRow(type = 'admin.user.reactivated'): Promise<string> {
  const id = newId();
  await asMigrator(
    (
      m,
    ) => m`insert into outbox_events (id, entity_id, type, aggregate_type, aggregate_id, payload_json)
             values (${id}, 1, ${type}, 'user', ${newId()}, '{"v": 1}'::jsonb)`,
  );
  return id;
}

async function publishedAt(id: string): Promise<Date | null> {
  const [row] = await asOutboxPublisher(
    (p) =>
      p<{ published_at: Date | null }[]>`select published_at from outbox_events where id = ${id}`,
  );
  return row?.published_at ?? null;
}

describe('POST /api/v1/workers/outbox/publish', () => {
  it('answers 503 and does nothing where the queue is not configured', async () => {
    Reflect.deleteProperty(process.env, 'QSTASH_TOKEN');
    const id = await pendingRow();
    const response = await call('{}', sign('{}'));
    expect(response.status).toBe(503);
    expect(ErrorEnvelope.parse(await response.json()).error.code).toBe('integration_unavailable');
    expect(await publishedAt(id)).toBeNull();
  });

  it.each([
    ['no signature', undefined],
    ['a signature made with another key', sign('{}', { key: 'some-other-signing-key' })],
    ['a signature of another body', sign('{"run": true}')],
    ['a signature for another address', sign('{}', { url: 'https://example.com/other' })],
    ['something that is not a signature', 'not-a-token'],
  ])('refuses a call with %s', async (_label, signature) => {
    const id = await pendingRow();
    const response = await call('{}', signature);
    expect(response.status).toBe(401);
    expect(ErrorEnvelope.parse(await response.json()).error).toMatchObject({
      code: 'unauthorized',
      message: 'Please sign in to continue.',
    });
    expect(await publishedAt(id)).toBeNull();
  });

  /**
   * A run signed with `key` reaches a fresh event nobody listens to. A run stops once a claim of
   * a hundred fails whole, so whatever is waiting is settled first (the file's setup does so for
   * earlier files; the test below leaves its own).
   */
  async function runsPublisher(key: string): Promise<void> {
    await settleOutbox();
    const id = await pendingRow();
    const response = await call('{}', sign('{}', { key }));
    expect(response.status).toBe(200);
    const counts = OutboxPublishResponse.parse(await response.json());
    expect(counts.claimed).toBeGreaterThanOrEqual(1);
    expect(counts.skipped).toBeGreaterThanOrEqual(1);
    // Nobody listens to this event yet: delivered without being sent.
    expect(await publishedAt(id)).toEqual(expect.any(Date));
    expect(queue.batches.flat().map((m) => m.body.id)).not.toContain(id);
  }

  it.each([
    ['the current key', CURRENT_KEY],
    ['the next key, during a rotation', NEXT_KEY],
  ])('runs the publisher for a call signed with %s', (_label, key) => runsPublisher(key));

  it('reaches its event whatever earlier files left waiting ahead of it', async () => {
    // A claim's worth that cannot be delivered, so a run that met it first would stop there.
    await leaveEventsWaiting(OUTBOX_BATCH_SIZE, { v: 0 });
    await runsPublisher(CURRENT_KEY);
  });

  it('sends an event a worker listens to in the run’s batch, and records it delivered', async () => {
    await settleOutbox();
    const id = await pendingRow('crm.lead.created');
    const response = await call('{}', sign('{}'));
    expect(response.status).toBe(200);
    expect(OutboxPublishResponse.parse(await response.json()).published).toBeGreaterThanOrEqual(1);
    expect(queue.batches.flat().map((m) => m.body.id)).toContain(id);
    expect(await publishedAt(id)).toEqual(expect.any(Date));
  });

  it('checks in to the minute monitor for the schedule’s call only, never for a nudge (review L4)', async () => {
    checkIns.sent.length = 0;
    expect((await call('{}', sign('{}'))).status).toBe(200);
    expect(checkIns.sent).toEqual([]);
    const scheduled = await call('{}', sign('{}'), undefined, {
      'upstash-schedule-id': 'outbox-publish-dev',
    });
    expect(scheduled.status).toBe(200);
    expect(checkIns.sent).toEqual([['outbox-publish', 'ok']]);
  });

  it("answers with the caller's well-formed request id, and a new one for any other", async () => {
    const given = `outbox-route-${newId()}`;
    const kept = await call('{}', sign('{}'), given);
    expect(kept.status).toBe(200);
    expect(kept.headers.get('x-request-id')).toBe(given);

    const refused = await call('{}', undefined, given);
    expect(refused.status).toBe(401);
    expect(refused.headers.get('x-request-id')).toBe(given);
    expect(ErrorEnvelope.parse(await refused.json()).error.requestId).toBe(given);

    const replaced = await call('{}', sign('{}'), 'not safe to echo');
    expect(replaced.headers.get('x-request-id')).not.toBe('not safe to echo');
    expect(replaced.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("answers with the platform's request id over the caller's, as every route and action does", async () => {
    const platform = `bom1::route-${newId()}`;
    const response = await POST(
      new Request(ROUTE_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'upstash-signature': sign('{}'),
          'x-vercel-id': platform,
          'x-request-id': 'chosen-by-caller',
        },
        body: '{}',
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('x-request-id')).toBe(platform);
  });

  it('refuses a body larger than a worker call carries, reading none of a declared one, and runs nothing', async () => {
    const id = await pendingRow();
    const declared = new Request(ROUTE_URL, {
      method: 'POST',
      headers: { 'upstash-signature': sign('{}'), 'content-length': '1048576' },
      body: '{}',
    });
    const refused = await POST(declared);
    expect(refused.status).toBe(400);
    expect(refused.headers.get('upstash-nonretryable-error')).toBe('true');
    expect(ErrorEnvelope.parse(await refused.json()).error.code).toBe('validation_failed');
    expect(declared.bodyUsed).toBe(false);

    // Sent without a length, it is read only as far as the cap.
    const big = JSON.stringify({ pad: 'x'.repeat(8 * 1024) });
    const streamed = await POST(
      new Request(ROUTE_URL, {
        method: 'POST',
        headers: { 'upstash-signature': sign(big) },
        body: new Blob([big]).stream(),
        duplex: 'half',
      } as RequestInit),
    );
    expect(streamed.status).toBe(400);
    expect(await publishedAt(id)).toBeNull();
  });
});
