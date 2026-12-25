import {
  ErrorEnvelope,
  newId,
  PaymentsDueWorkerBody,
  PaymentsDueWorkerResponse,
} from '@shakti/contracts';
import { executeCommand, followOrder, istCalendarDate, memoryKeyValue } from '@shakti/domain';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  dueMilestone,
  reminderCustomer,
} from '@shakti/db/testing';
import { createHash, createHmac } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { JOB_SCHEDULES } from '../src/workers/schedules';

// The queue client is a stand-in, so a run out of time hands over without a network call.
const queue = vi.hoisted(() => ({ published: [] as unknown[] }));

vi.mock('@upstash/qstash', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  Client: class {
    publishJSON(message: unknown) {
      queue.published.push(message);
      return Promise.resolve({ messageId: 'test-message' });
    }
  },
}));

const { POST } = await import('../src/app/api/v1/workers/finance/payments-due/route');
const { deliverEvent } = await import('../src/workers/events/deliver');
const { paymentsDueRunId, runPaymentsDue } = await import('../src/workers/payments-due');

// The morning look for payments whose day has come, outside a Next.js request
// (docs/runs/phase7/fu-goods-and-money.md): the signature check, the commands and the database are
// real. What falls due when is proved in packages/domain (order-follow.test.ts). Company 1 holds
// this file's rows: payments on confirmation that a customer loan let go without the platform being
// told, which the look finds.

const E = 1;

beforeAll(async () => {
  await createTestPrincipal('executive');
});

afterAll(async () => {
  await closeOutboxDb();
  await closeDb();
});

// Low-entropy phrases, so the secret scan never mistakes them for real keys (CLAUDE.md).
const CURRENT_KEY = 'payments-due-test-current-signing-key';
const ROUTE_URL = 'http://localhost:3000/api/v1/workers/finance/payments-due';
const QSTASH_ENV = ['QSTASH_TOKEN', 'QSTASH_CURRENT_SIGNING_KEY', 'QSTASH_NEXT_SIGNING_KEY'];

const saved = new Map<string, string | undefined>();
beforeEach(() => {
  for (const name of [...QSTASH_ENV, 'BETTER_AUTH_URL']) saved.set(name, process.env[name]);
  process.env.QSTASH_TOKEN = 'payments-due-test-token';
  process.env.QSTASH_CURRENT_SIGNING_KEY = CURRENT_KEY;
  process.env.QSTASH_NEXT_SIGNING_KEY = 'payments-due-test-next-signing-key';
  process.env.BETTER_AUTH_URL = 'http://localhost:3000';
  queue.published.length = 0;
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

/** A payment on confirmation of a confirmed order that nobody brought due. */
async function forgotten(): Promise<{ milestoneId: string; orderId: string }> {
  const { milestoneId } = await dueMilestone(await reminderCustomer(E), {
    dueOn: istCalendarDate(new Date()),
  });
  const [row] = await asMigrator(
    (m) => m<{ id: string }[]>`
      with waiting as (
        update payment_milestones set state = 'pending', due_on = null, due_rule = 'on_confirmation',
                                      due_days = null
         where id = ${milestoneId} returning sales_order_id)
      update sales_orders set confirmed_at = coalesce(confirmed_at, now())
        from waiting where id = waiting.sales_order_id returning id`,
  );
  return { milestoneId, orderId: row?.id ?? '' };
}

const stateOf = async (milestoneId: string) =>
  (
    await asMigrator(
      (m) => m<{ state: string }[]>`
        select state from payment_milestones where id = ${milestoneId}`,
    )
  )[0]?.state;

describe('POST /api/v1/workers/finance/payments-due', () => {
  it.each([
    ['no signature', () => undefined],
    ['a signature made with another key', (body: string) => sign(body, 'some-other-signing-key')],
    [
      'a signature for another route',
      (body: string) =>
        sign(body, CURRENT_KEY, 'http://localhost:3000/api/v1/workers/finance/reminders'),
    ],
  ])('refuses a call with %s', async (_label, signatureFor) => {
    const response = await call('{}', signatureFor('{}'));
    expect(response.status).toBe(401);
    expect(ErrorEnvelope.parse(await response.json()).error.code).toBe('unauthorized');
  });

  it('refuses for good a body that does not parse', async () => {
    const body = JSON.stringify({ afterId: newId() });
    const response = await call(body, sign(body));
    expect(response.status).toBe(400);
    expect(response.headers.get('upstash-nonretryable-error')).toBe('true');
  });

  it('brings a forgotten payment due for a signed call, in every live company in turn', async () => {
    const { milestoneId } = await forgotten();
    const response = await call('{}', sign('{}'));
    expect(response.status).toBe(200);
    const did = PaymentsDueWorkerResponse.parse(await response.json());
    expect(did).toMatchObject({ done: true, failed: 0 });
    expect(did.fellDue).toBeGreaterThanOrEqual(1);
    expect(await stateOf(milestoneId)).toBe('due');
    expect(queue.published).toEqual([]);
  }, 120_000);

  it('runs before the reminders of the same morning', () => {
    const at = (cron: string) => Number(cron.split(' ')[1]) * 60 + Number(cron.split(' ')[0]);
    expect(at(JOB_SCHEDULES['payments-due'])).toBeLessThan(at(JOB_SCHEDULES['payment-reminders']));
  });
});

describe('a step of the goods or of the loan', () => {
  it.each([
    ['inventory.dispatch.readied', { dispatchId: newId() }],
    ['inventory.dispatch.delivered', { dispatchId: newId(), orderComplete: false }],
    ['crm.loan.sanctioned', { accountId: newId(), state: 'sanctioned' }],
    ['crm.loan.disbursed', { accountId: newId(), state: 'disbursed' }],
  ] as const)(
    '%s brings the order’s payment due, and a second delivery changes nothing',
    async (type, facts) => {
      const { milestoneId, orderId } = await forgotten();
      const deliver = async () => {
        const { outcome } = await deliverEvent(
          {
            id: newId(),
            sequence: '1',
            type,
            entityId: E,
            aggregateType: 'sales_order',
            aggregateId: orderId,
            payload: { ...facts, salesOrderId: orderId, v: 1 },
          },
          { keyValue: memoryKeyValue(), requestId: newId() },
        );
        expect(outcome).toBe('done');
        expect(await stateOf(milestoneId)).toBe('due');
      };
      await deliver();
      await deliver();
    },
  );
});

describe('the look', () => {
  it('hands over from the last order done when its time runs out, and the next call goes on from there', async () => {
    const [one, two] = [await forgotten(), await forgotten()].sort((a, b) =>
      a.orderId.localeCompare(b.orderId),
    );
    const day = istCalendarDate(new Date());
    let clock = Date.now();
    const followed: string[] = [];
    const options = {
      budgetMs: 40_000,
      now: () => clock,
      follow: (
        principal: Parameters<typeof executeCommand>[0],
        scope: { entityIds: number[] },
        input: { entityId: number; orderId: string },
      ) => {
        followed.push(input.orderId);
        clock += 40_000;
        return executeCommand(principal, scope, followOrder, input);
      },
    };
    const first = await runPaymentsDue({ runDate: day, entityId: E }, options);
    expect(first).toEqual({ changed: 1, fellDue: 1, failed: 0, done: false });
    expect(followed).toEqual([one?.orderId]);
    const handOver = PaymentsDueWorkerBody.parse(
      (queue.published.at(-1) as { body: unknown }).body,
    );
    expect(handOver).toEqual({ runDate: day, entityId: E, afterId: one?.orderId });
    expect(queue.published.at(-1)).toMatchObject({
      url: ROUTE_URL,
      deduplicationId: paymentsDueRunId({ runDate: day, entityId: E, afterId: one?.orderId }),
    });
    await runPaymentsDue(handOver, options);
    expect(followed).toEqual([one?.orderId, two?.orderId]);
    expect(await stateOf(two?.milestoneId ?? '')).toBe('due');
  }, 120_000);

  it('logs an order that cannot be followed and goes on with the next', async () => {
    const [bad, good] = [await forgotten(), await forgotten()];
    const did = await runPaymentsDue(
      { entityId: E },
      {
        follow: (principal, scope, input) =>
          input.orderId === bad.orderId
            ? Promise.reject(new Error('the database refused the order'))
            : executeCommand(principal, scope, followOrder, input),
      },
    );
    expect(did).toMatchObject({ failed: 1, done: true });
    expect(await stateOf(bad.milestoneId)).toBe('pending');
    expect(await stateOf(good.milestoneId)).toBe('due');
    // What was left is found again the next time.
    await runPaymentsDue({ entityId: E });
    expect(await stateOf(bad.milestoneId)).toBe('due');
  }, 120_000);
});
