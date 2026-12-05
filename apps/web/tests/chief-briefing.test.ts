import { ErrorEnvelope, newId, ChiefBriefingWorkerResponse } from '@shakti/contracts';
import { closeOutboxDb } from '@shakti/db/outbox';
import { closeDb } from '@shakti/db/testing';
import {
  createAiProvider,
  fakeModelTransport,
  fakeReply,
  memoryKeyValue,
  memoryLogger,
} from '@shakti/domain';
import { createHash, createHmac } from 'node:crypto';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { POST } from '../src/app/api/v1/workers/agents/briefing/route';
import { runChiefBriefings } from '../src/workers/chief-briefing';

// The Chief of Staff's 08:00 run outside a Next.js request (AG3): the signature check, the runtime
// and the database are real. What one company's run records is proved in packages/domain
// (chief-briefing.test.ts).

afterAll(async () => {
  await closeOutboxDb();
  await closeDb();
});

// Low-entropy phrases, so the secret scan never mistakes them for real keys (CLAUDE.md).
const CURRENT_KEY = 'chief-briefing-test-current-signing-key';
const ROUTE_URL = 'http://localhost:3000/api/v1/workers/agents/briefing';
const QSTASH_ENV = ['QSTASH_TOKEN', 'QSTASH_CURRENT_SIGNING_KEY', 'QSTASH_NEXT_SIGNING_KEY'];

const saved = new Map<string, string | undefined>();
beforeEach(() => {
  for (const name of [...QSTASH_ENV, 'BETTER_AUTH_URL']) saved.set(name, process.env[name]);
  process.env.QSTASH_TOKEN = 'chief-briefing-test-token';
  process.env.QSTASH_CURRENT_SIGNING_KEY = CURRENT_KEY;
  process.env.QSTASH_NEXT_SIGNING_KEY = 'chief-briefing-test-next-signing-key';
  process.env.BETTER_AUTH_URL = 'http://localhost:3000';
});
afterEach(() => {
  for (const [name, value] of saved) {
    if (value === undefined) Reflect.deleteProperty(process.env, name);
    else process.env[name] = value;
  }
});

const base64url = (value: string | Buffer) => Buffer.from(value).toString('base64url');

/** A signature as QStash makes it: an HS256 token naming the route and the body's hash. */
function sign(body: string, key = CURRENT_KEY, address = ROUTE_URL): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const claims = base64url(
    JSON.stringify({
      iss: 'Upstash',
      sub: address,
      iat: now,
      nbf: now,
      exp: now + 300,
      jti: newId(),
      body: createHash('sha256').update(body).digest('base64url'),
    }),
  );
  const signature = createHmac('sha256', key).update(`${header}.${claims}`).digest('base64url');
  return `${header}.${claims}.${signature}`;
}

function call(body: string, signature?: string): Promise<Response> {
  const headers = new Headers({ 'content-type': 'application/json' });
  if (signature !== undefined) headers.set('upstash-signature', signature);
  return POST(new Request(ROUTE_URL, { method: 'POST', headers, body }));
}

/** A day no other run writes, so the run's steps are keyed apart from every other. */
const someDay = () =>
  `${String(6000 + Math.floor(Math.random() * 3000))}-07-${String(1 + Math.floor(Math.random() * 28)).padStart(2, '0')}`;

describe('POST /api/v1/workers/agents/briefing', () => {
  it.each([
    ['no signature', () => undefined],
    ['a signature made with another key', (body: string) => sign(body, 'some-other-signing-key')],
    [
      'a signature for another route',
      (body: string) =>
        sign(body, CURRENT_KEY, 'http://localhost:3000/api/v1/workers/agents/demotion'),
    ],
  ])('refuses a call with %s', async (_label, signatureFor) => {
    const body = '{}';
    const response = await call(body, signatureFor(body));
    expect(response.status).toBe(401);
    expect(ErrorEnvelope.parse(await response.json()).error.code).toBe('unauthorized');
  });

  it('refuses for good a body it does not take', async () => {
    const body = JSON.stringify({ afterId: newId() });
    const response = await call(body, sign(body));
    expect(response.status).toBe(400);
    expect(response.headers.get('upstash-nonretryable-error')).toBe('true');
  });

  it('runs every live company in turn for a signed call, and is done', async () => {
    const body = JSON.stringify({ runDate: someDay() });
    const response = await call(body, sign(body));
    expect(response.status).toBe(200);
    const result = ChiefBriefingWorkerResponse.parse(await response.json());
    expect(result.done).toBe(true);
    expect(result.companies).toBeGreaterThanOrEqual(1);
  }, 120_000);
});

describe('the briefing run', () => {
  it('asks no model in a company with no cap set, and records nothing', async () => {
    const transport = fakeModelTransport([fakeReply('Nothing is waiting this morning.')]);
    const deps = {
      provider: createAiProvider({
        claude: transport,
        voyage: undefined,
        keyValue: memoryKeyValue(),
        logger: memoryLogger(),
      }),
      logger: memoryLogger(),
    };
    // Company 4 onwards: no suite sets the Chief's cap there, so every run stops before the model.
    const result = await runChiefBriefings({ entityId: 4, runDate: someDay() }, { deps });
    expect(result).toMatchObject({ recorded: 0, done: true });
    expect(transport.requests).toHaveLength(0);
  });
});
