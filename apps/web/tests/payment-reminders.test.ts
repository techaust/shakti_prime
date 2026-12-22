import {
  ErrorEnvelope,
  newId,
  PaymentRemindersWorkerBody,
  PaymentRemindersWorkerResponse,
  type Principal,
} from '@shakti/contracts';
import {
  executeCommand,
  istCalendarDate,
  memoryKeyValue,
  sendPaymentReminder,
} from '@shakti/domain';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  dueMilestone,
  paymentDueTemplate,
  reminderCustomer,
} from '@shakti/db/testing';
import { createHash, createHmac } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TemplateMessage, WhatsAppClient } from '../src/integrations/whatsapp/client';
import { memoryAlertSink } from '../src/observability/alerts';
import { systemWorkersPrincipal } from '../src/workers/events/system-principal';
import { sendQueuedMessage } from '../src/workers/messaging/send';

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

const { GET: qrImage } = await import('../src/app/api/v1/pay/qr/[token]/route');
const { POST } = await import('../src/app/api/v1/workers/finance/reminders/route');
const { paymentRemindersRunId, reminderValues, runPaymentReminders } =
  await import('../src/workers/payment-reminders');

// The daily payment reminders outside a Next.js request (FN3, docs/03-roadmap-appendix/phase5.md
// §7.2): the signature check, the commands and the database are real. Which milestones are
// reminded, once a step and a day and inside the WhatsApp rules, is proved in packages/domain
// (collections.test.ts). Company 1 holds this file's rows, with a plain `payment_due` template;
// the run's clock is set to a day of 2097, so only this file's milestones fall on it.

const E = 1;
const CLOCK = Date.parse('2097-03-10T04:00:00Z');

let exec: Principal;

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  await paymentDueTemplate(E, exec, { withQr: false });
});

afterAll(async () => {
  await asMigrator(
    (m) => m`update whatsapp_milestones set is_active = false
                              where entity_id = ${E} and milestone = 'payment_due'`,
  );
  await closeOutboxDb();
  await closeDb();
});

// Low-entropy phrases, so the secret scan never mistakes them for real keys (CLAUDE.md).
const CURRENT_KEY = 'payment-reminders-test-current-signing-key';
const ROUTE_URL = 'http://localhost:3000/api/v1/workers/finance/reminders';
const QSTASH_ENV = ['QSTASH_TOKEN', 'QSTASH_CURRENT_SIGNING_KEY', 'QSTASH_NEXT_SIGNING_KEY'];

const saved = new Map<string, string | undefined>();
beforeEach(() => {
  for (const name of [...QSTASH_ENV, 'BETTER_AUTH_URL']) saved.set(name, process.env[name]);
  process.env.QSTASH_TOKEN = 'payment-reminders-test-token';
  process.env.QSTASH_CURRENT_SIGNING_KEY = CURRENT_KEY;
  process.env.QSTASH_NEXT_SIGNING_KEY = 'payment-reminders-test-next-signing-key';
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

describe('POST /api/v1/workers/finance/reminders', () => {
  it.each([
    ['no signature', () => undefined],
    ['a signature made with another key', (body: string) => sign(body, 'some-other-signing-key')],
    [
      'a signature for another route',
      (body: string) =>
        sign(body, CURRENT_KEY, 'http://localhost:3000/api/v1/workers/reservations/scan'),
    ],
  ])('refuses a call with %s', async (_label, signatureFor) => {
    const body = '{}';
    const response = await call(body, signatureFor(body));
    expect(response.status).toBe(401);
    expect(ErrorEnvelope.parse(await response.json()).error.code).toBe('unauthorized');
  });

  it('refuses for good a body that does not parse', async () => {
    // A milestone to start after with no company.
    const body = JSON.stringify({ afterId: newId() });
    const response = await call(body, sign(body));
    expect(response.status).toBe(400);
    expect(response.headers.get('upstash-nonretryable-error')).toBe('true');
  });

  it('runs every live company in turn for a signed call, and is done', async () => {
    const response = await call('{}', sign('{}'));
    expect(response.status).toBe(200);
    expect(PaymentRemindersWorkerResponse.parse(await response.json()).done).toBe(true);
    expect(queue.published).toEqual([]);
  }, 120_000);
});

describe('the reminder run', () => {
  it('queues one reminder for a milestone due on its day, and none when run again', async () => {
    const today = istCalendarDate(new Date(CLOCK));
    const customer = await reminderCustomer(E);
    const { milestoneId } = await dueMilestone(customer, { dueOn: today, amount: '18500.00' });
    const first = await runPaymentReminders({}, { now: () => CLOCK });
    expect(first.done).toBe(true);
    expect(first.queued).toBeGreaterThanOrEqual(1);
    const again = await runPaymentReminders({}, { now: () => CLOCK });
    expect(again.queued).toBe(0);
    const rows = await asMigrator(
      (m) => m<{ reminded_on: string; template_params: unknown }[]>`
        select r.reminded_on::text, wm.template_params
          from payment_reminders r join whatsapp_messages wm on wm.id = r.message_id
         where r.payment_milestone_id = ${milestoneId}`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.reminded_on).toBe(today);
    expect((rows[0]?.template_params as string[])[2]).toBe('₹18,500.00');
  }, 120_000);

  it('sends a reminder with the QR code of the company’s UPI link as its picture', async () => {
    const [entity] = await asMigrator(
      (m) => m<{ upi_id: string | null }[]>`select upi_id from entities where id = ${E}`,
    );
    const secret = 'payment-reminders-test-button-secret';
    process.env.WHATSAPP_BUTTON_SECRET = secret;
    await asMigrator((m) => m`update entities set upi_id = 'fn3.web@okaxis' where id = ${E}`);
    await paymentDueTemplate(E, exec, { withQr: true });
    try {
      const customer = await reminderCustomer(E);
      const day = '2097-04-01';
      const { milestoneId } = await dueMilestone(customer, { dueOn: day, amount: '5000.00' });
      const principal = systemWorkersPrincipal(E);
      const queued = await executeCommand(
        principal,
        { entityIds: [E], requestId: newId() },
        sendPaymentReminder,
        {
          entityId: E,
          milestoneId,
          remindedOn: day,
          values: ['SO 1', 'Advance', '₹5,000.00', '01-04-2097'],
        },
      );
      expect(queued.outcome).toBe('queued');
      const sent: TemplateMessage[] = [];
      const client: WhatsAppClient = {
        sendTemplate: (message) => {
          sent.push(message);
          return Promise.resolve({ messageId: `wamid.${newId()}`, waId: undefined });
        },
        sendText: () => Promise.reject(new Error('no text is sent')),
      };
      const result = await sendQueuedMessage(
        { eventId: newId(), entityId: E, messageId: queued.messageId ?? '' },
        {
          principal,
          keyValue: memoryKeyValue(),
          requestId: newId(),
          now: () => new Date(),
          client: () => client,
          hosted: false,
          buttonSecret: secret,
          store: undefined,
          siteUrl: 'http://localhost:3000',
        },
      );
      expect(result).toMatchObject({ outcome: 'done', status: 'sent' });
      const link = sent[0]?.bodyParameters.at(-1) ?? '';
      expect(link).toMatch(/^upi:\/\/pay\?pa=fn3\.web@okaxis&pn=.+&am=5000\.00&tn=/);
      const picture = sent[0]?.headerImage?.link ?? '';
      expect(picture).toMatch(/^http:\/\/localhost:3000\/api\/v1\/pay\/qr\//);
      const token = new URL(picture).pathname.split('/').at(-1) ?? '';
      const png = await qrImage(new Request(picture), { params: Promise.resolve({ token }) });
      expect(png.status).toBe(200);
      expect(png.headers.get('content-type')).toBe('image/png');
      const altered = await qrImage(new Request(picture), {
        params: Promise.resolve({ token: `${token.slice(0, -2)}xx` }),
      });
      expect(altered.status).toBe(404);
    } finally {
      Reflect.deleteProperty(process.env, 'WHATSAPP_BUTTON_SECRET');
      await asMigrator(
        (m) => m`update entities set upi_id = ${entity?.upi_id ?? null} where id = ${E}`,
      );
      await paymentDueTemplate(E, exec, { withQr: false });
    }
  }, 120_000);

  it('hands the rest to a fresh call the same day when its time is spent, once per place', async () => {
    // 22:00 UTC is already the next day in India: the hand-over carries India's day.
    const late = Date.parse('2097-03-10T22:00:00Z');
    expect(await runPaymentReminders({ entityId: 2 }, { budgetMs: 0, now: () => late })).toEqual({
      queued: 0,
      notSent: 0,
      done: false,
    });
    expect(queue.published).toEqual([
      expect.objectContaining({
        url: ROUTE_URL,
        body: { runDate: '2097-03-11', entityId: 2 },
        deduplicationId: 'payment-reminders-2097-03-11-2-start',
      }),
    ]);
    const after = newId();
    expect(paymentRemindersRunId({ runDate: '2097-03-11', entityId: 3, afterId: after })).toBe(
      `payment-reminders-2097-03-11-3-${after}`,
    );
  });

  it('queues the day the hand-over names, from where it stopped', async () => {
    const day = '2097-05-20';
    const customer = await reminderCustomer(E);
    const { milestoneId } = await dueMilestone(customer, { dueOn: day });
    // Received the next morning, the hand-over still reminds on its own day.
    const result = await runPaymentReminders(
      { runDate: day, entityId: E },
      { now: () => Date.parse('2097-05-21T05:00:00Z') },
    );
    expect(result.done).toBe(true);
    const [row] = await asMigrator(
      (m) => m<{ reminded_on: string }[]>`
        select reminded_on::text from payment_reminders where payment_milestone_id = ${milestoneId}`,
    );
    expect(row?.reminded_on).toBe(day);
  }, 120_000);

  it('hands over from the last milestone done when its time runs out inside a page (N2)', async () => {
    const day = '2097-07-07';
    await dueMilestone(await reminderCustomer(E), { dueOn: day });
    await dueMilestone(await reminderCustomer(E), { dueOn: day });
    let clock = Date.parse('2097-07-07T04:00:00Z');
    const sent: string[] = [];
    const result = await runPaymentReminders(
      { runDate: day, entityId: E },
      {
        budgetMs: 40_000,
        now: () => clock,
        // Each send takes the run's whole budget; nothing is queued for real.
        send: (_principal, _scope, input) => {
          sent.push(input.milestoneId);
          clock += 40_000;
          return Promise.resolve({
            outcome: 'queued',
            messageId: null,
            threadId: null,
            daysAfterDue: 0,
          });
        },
      },
    );
    expect(result).toEqual({ queued: 1, notSent: 0, done: false });
    expect(sent).toHaveLength(1);
    expect(queue.published).toEqual([
      expect.objectContaining({
        url: ROUTE_URL,
        body: { runDate: day, entityId: E, afterId: sent[0] },
        deduplicationId: `payment-reminders-${day}-${String(E)}-${sent[0] ?? ''}`,
      }),
    ]);
  }, 120_000);

  it('logs a milestone whose reminder fails and goes on with the next', async () => {
    const day = '2097-06-15';
    const failing = await dueMilestone(await reminderCustomer(E), { dueOn: day });
    const next = await dueMilestone(await reminderCustomer(E), { dueOn: day });
    const result = await runPaymentReminders(
      { runDate: day, entityId: E },
      {
        send: (principal, scope, input) => {
          if (input.milestoneId === failing.milestoneId) {
            return Promise.reject(new Error('the database refused the reminder'));
          }
          return executeCommand(principal, scope, sendPaymentReminder, input);
        },
      },
    );
    expect(result.done).toBe(true);
    expect(result.notSent).toBeGreaterThanOrEqual(1);
    expect(result.queued).toBeGreaterThanOrEqual(1);
    const rows = await asMigrator(
      (m) => m<{ payment_milestone_id: string }[]>`
        select payment_milestone_id from payment_reminders
         where payment_milestone_id in (${failing.milestoneId}, ${next.milestoneId})`,
    );
    expect(rows.map((r) => r.payment_milestone_id)).toEqual([next.milestoneId]);
  }, 120_000);

  it('tells finance.reminders.failing once for a run that hands over, with a failure in each part (G5)', async () => {
    const day = '2097-08-18';
    await dueMilestone(await reminderCustomer(E), { dueOn: day });
    await dueMilestone(await reminderCustomer(E), { dueOn: day });
    const alerts = memoryAlertSink();
    const keyValue = memoryKeyValue();
    let clock = Date.parse('2097-08-18T04:00:00Z');
    const failed: string[] = [];
    // Each reminder fails and takes the run's whole budget, so every part fails one and hands over.
    const options = {
      budgetMs: 40_000,
      now: () => clock,
      alerts,
      keyValue,
      send: (_principal: Principal, _scope: unknown, input: { milestoneId: string }) => {
        failed.push(input.milestoneId);
        clock += 40_000;
        return Promise.reject(new Error('the database refused the reminder'));
      },
    };
    const first = await runPaymentReminders({ runDate: day, entityId: E }, options);
    expect(first).toMatchObject({ queued: 0, notSent: 1, done: false });
    const handOver = PaymentRemindersWorkerBody.parse(
      (queue.published.at(-1) as { body: unknown }).body,
    );
    expect(handOver).toMatchObject({ runDate: day, entityId: E, afterId: failed[0] });
    const second = await runPaymentReminders(handOver, options);
    expect(second).toMatchObject({ queued: 0, notSent: 1 });
    expect(failed).toHaveLength(2);
    expect(alerts.alerts).toEqual([
      {
        name: 'finance.reminders.failing',
        fields: expect.objectContaining({ failed: 1 }) as unknown,
      },
    ]);
  }, 120_000);

  it('writes the template values as the printed documents show them', () => {
    expect(
      reminderValues({
        milestoneId: newId(),
        orderId: newId(),
        orderNo: 'SS/SO/2026-27/0042',
        label: 'Balance',
        amountDue: '125000.50',
        dueOn: '2026-11-27',
        daysAfterDue: 3,
      }),
    ).toEqual(['SS/SO/2026-27/0042', 'Balance', '₹1,25,000.50', '27-11-2026']);
  });
});
