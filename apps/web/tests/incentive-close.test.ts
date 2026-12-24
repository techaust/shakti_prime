import { ErrorEnvelope, newId, IncentiveCloseWorkerResponse } from '@shakti/contracts';
import { closeOutboxDb } from '@shakti/db/outbox';
import { asMigrator, closeDb } from '@shakti/db/testing';
import { createHash, createHmac } from 'node:crypto';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { POST } from '../src/app/api/v1/workers/hr/incentives/close/route';
import { runIncentiveClose } from '../src/workers/incentive-close';

// The daily incentive close outside a Next.js request (HR3): the signature check, the command and
// the database are real. What a close accrues is proved in packages/domain (incentives.test.ts).

afterAll(async () => {
  await closeOutboxDb();
  await closeDb();
});

// Low-entropy phrases, so the secret scan never mistakes them for real keys (CLAUDE.md).
const CURRENT_KEY = 'incentive-close-test-current-signing-key';
const ROUTE_URL = 'http://localhost:3000/api/v1/workers/hr/incentives/close';
const QSTASH_ENV = ['QSTASH_TOKEN', 'QSTASH_CURRENT_SIGNING_KEY', 'QSTASH_NEXT_SIGNING_KEY'];

const saved = new Map<string, string | undefined>();
beforeEach(() => {
  for (const name of [...QSTASH_ENV, 'BETTER_AUTH_URL']) saved.set(name, process.env[name]);
  process.env.QSTASH_TOKEN = 'incentive-close-test-token';
  process.env.QSTASH_CURRENT_SIGNING_KEY = CURRENT_KEY;
  process.env.QSTASH_NEXT_SIGNING_KEY = 'incentive-close-test-next-signing-key';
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

/** The closed months and the incentive movements on the books, by id. */
async function onTheBooks(): Promise<{ closes: string[]; accruals: string[] }> {
  return asMigrator(async (m) => {
    const closes = await m<{ id: string }[]>`select id from incentive_closes`;
    const accruals = await m<{ id: string }[]>`select id from incentive_accruals`;
    return { closes: closes.map((r) => r.id), accruals: accruals.map((r) => r.id) };
  });
}

/**
 * Removes the months closed and the movements written since `before`, as the table owner with the
 * append-only triggers set aside. A run closes at most twelve months of a company, so the closes
 * left behind would, in a few runs, leave no month due for the suites that read one
 * (`packages/db/tests/security/phase5-isolation.test.ts`).
 */
async function removeSince(before: Awaited<ReturnType<typeof onTheBooks>>): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from incentive_accruals where id <> all(${before.accruals})`;
      await tx`delete from incentive_closes where id <> all(${before.closes})`;
    }),
  );
}

describe('POST /api/v1/workers/hr/incentives/close', () => {
  it.each([
    ['no signature', () => undefined],
    ['a signature made with another key', (body: string) => sign(body, 'some-other-signing-key')],
    [
      'a signature for another route',
      (body: string) =>
        sign(body, CURRENT_KEY, 'http://localhost:3000/api/v1/workers/quotes/expire'),
    ],
  ])('refuses a call with %s', async (_label, signatureFor) => {
    const body = '{}';
    const response = await call(body, signatureFor(body));
    expect(response.status).toBe(401);
    expect(ErrorEnvelope.parse(await response.json()).error.code).toBe('unauthorized');
  });

  it('refuses for good a body that is not empty', async () => {
    const body = JSON.stringify({ entityId: 2 });
    const response = await call(body, sign(body));
    expect(response.status).toBe(400);
    expect(response.headers.get('upstash-nonretryable-error')).toBe('true');
  });

  it('closes the months due of every live company for a signed call, and is done', async () => {
    const before = await onTheBooks();
    try {
      const response = await call('{}', sign('{}'));
      expect(response.status).toBe(200);
      const result = IncentiveCloseWorkerResponse.parse(await response.json());
      expect(result.done).toBe(true);
      expect(result.companies).toBeGreaterThan(0);
    } finally {
      await removeSince(before);
    }
  }, 120_000);
});

describe('the incentive close run', () => {
  it('stops starting months when its time is spent, leaving the rest to the next day', async () => {
    expect(await runIncentiveClose({ budgetMs: 0 })).toEqual({
      companies: 0,
      months: 0,
      accruals: 0,
      failed: 0,
      done: false,
    });
  });

  it("goes on past a month whose close fails, to the company's next month and the next company", async () => {
    const asked: { entityId: number; month: string }[] = [];
    const result = await runIncentiveClose({
      // Two months due in every live company; company 1's closes fail.
      monthsDue: () => Promise.resolve(['2001-01', '2001-02']),
      closeMonth: (_principal, _scope, input) => {
        asked.push(input);
        if (input.entityId === 1) return Promise.reject(new Error('the close of company 1 failed'));
        return Promise.resolve({ ...input, closed: false, accruals: 0, released: 0 });
      },
    });
    expect(result.done).toBe(true);
    expect(result.failed).toBe(2);
    // Company 1's second month was tried after its first failed.
    expect(asked.filter((a) => a.entityId === 1).map((a) => a.month)).toEqual([
      '2001-01',
      '2001-02',
    ]);
    // The companies after it were still asked to close theirs.
    expect(asked.filter((a) => a.entityId > 1)).toHaveLength((result.companies - 1) * 2);
    expect(result.companies).toBeGreaterThan(1);
  }, 120_000);
});
