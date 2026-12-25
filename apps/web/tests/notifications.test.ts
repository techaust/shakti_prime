import {
  ErrorEnvelope,
  newId,
  NotificationScanWorkerResponse,
  NotifyResult,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type DeliveredEvent,
  type Principal,
} from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  closeDb,
  createTestTeam,
  createTestUser,
  principalFor,
  testPhone,
  testTag,
} from '@shakti/db/testing';
import {
  executeCommand,
  memoryKeyValue,
  istMinuteOfDay,
  logCall,
  notifyEvent,
  scanNotices,
  setNotificationSettings,
  subscribePush as subscribeCommand,
} from '@shakti/domain';
import { createHash, createHmac } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../messages/en.json';

// The notify worker, its scan and the forms' routed enquiries outside a Next.js request
// (docs/03-roadmap-appendix/phase1.md §8.1): the queue client, the request headers and the signed-in caller
// are stand-ins, and pushes go to a stand-in sender; the signature checks, the commands and the
// database are real.
const queue = vi.hoisted(() => ({ published: [] as unknown[] }));
const request = vi.hoisted(() => ({
  principal: undefined as Principal | undefined,
  headers: new Headers(),
}));

vi.mock('@upstash/qstash', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  Client: class {
    publishJSON(message: unknown) {
      queue.published.push(message);
      return Promise.resolve({ messageId: 'test-message' });
    }
  },
}));
vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(request.headers),
  cookies: () => Promise.resolve({ get: () => undefined, set: () => undefined }),
}));
vi.mock('../src/auth/current-principal', () => ({
  currentPrincipal: () => Promise.resolve(request.principal),
  currentPrincipalQuietly: () => Promise.resolve(request.principal),
  currentSession: () => Promise.resolve(undefined),
  forgetPrincipal: () => Promise.resolve(),
}));

const { POST: notifyRoute } = await import('../src/app/api/v1/workers/notify/route');
const { POST: scanRoute } = await import('../src/app/api/v1/workers/notifications/scan/route');
const { runNotificationScan, notificationScanRunId } = await import('../src/workers/notify/scan');
const { deliverNoticeBatch, pushMessageOf } = await import('../src/workers/notify/deliver-notices');
const { deliverEvent } = await import('../src/workers/events/deliver');
const { workerFor } = await import('../src/workers/events/registry');
const { fakePushSender } = await import('../src/notifications/push');
const { createLead, takeEnquiry } = await import('../src/actions/crm');
const {
  listNotices,
  markAllNoticesRead,
  noticeCount,
  notificationSettings,
  pushBrowser,
  saveNotificationSettings,
  subscribePush,
  unsubscribePush,
} = await import('../src/actions/notifications');

afterAll(async () => {
  await closeAuthDb();
  await closeOutboxDb();
  await closeDb();
});

// Low-entropy phrases, so the secret scan never mistakes them for real keys (CLAUDE.md).
const CURRENT_KEY = 'notify-route-test-current-signing-key';
const ORIGIN = 'http://localhost:3000';
const QSTASH_ENV = ['QSTASH_TOKEN', 'QSTASH_CURRENT_SIGNING_KEY', 'QSTASH_NEXT_SIGNING_KEY'];
const saved = new Map<string, string | undefined>();

function withQueue() {
  for (const name of [...QSTASH_ENV, 'BETTER_AUTH_URL']) saved.set(name, process.env[name]);
  process.env.QSTASH_TOKEN = 'notify-route-test-token';
  process.env.QSTASH_CURRENT_SIGNING_KEY = CURRENT_KEY;
  process.env.QSTASH_NEXT_SIGNING_KEY = 'notify-route-test-next-signing-key';
  process.env.BETTER_AUTH_URL = ORIGIN;
}
function restore() {
  for (const [name, value] of saved) {
    if (value === undefined) Reflect.deleteProperty(process.env, name);
    else process.env[name] = value;
  }
  saved.clear();
}

const base64url = (value: string | Buffer) => Buffer.from(value).toString('base64url');

/** A signature as QStash makes it: an HS256 token naming the route and the body's hash. */
function sign(url: string, body: string, key = CURRENT_KEY): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const claims = base64url(
    JSON.stringify({
      iss: 'Upstash',
      sub: url,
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

function post(
  handler: (request: Request) => Promise<Response>,
  url: string,
  body: string,
  signature?: string,
): Promise<Response> {
  const headers = new Headers({ 'content-type': 'application/json' });
  if (signature !== undefined) headers.set('upstash-signature', signature);
  return handler(new Request(url, { method: 'POST', headers, body }));
}

const RUN = testTag(6);
function phone(): string {
  return testPhone();
}

let owner: Principal;
let colleague: Principal;
let teamLead: Principal;

beforeAll(async () => {
  const team = await createTestTeam(1, 'notify worker team');
  const o = await createTestUser([{ entityId: 1, roleKey: 'tele_caller_cc', teamId: team }], {
    name: 'Neha Owner',
  });
  const c = await createTestUser([{ entityId: 1, roleKey: 'tele_caller_lc', teamId: team }]);
  const t = await createTestUser([{ entityId: 1, roleKey: 'sales_team_lead', teamId: team }]);
  owner = principalFor('tele_caller_cc', [1], { id: o.id, teamId: team });
  colleague = principalFor('tele_caller_lc', [1], { id: c.id, teamId: team });
  teamLead = principalFor('sales_team_lead', [1], { id: t.id, teamId: team });
});
beforeEach(() => {
  queue.published.length = 0;
  request.principal = undefined;
  request.headers = new Headers();
});
afterEach(restore);

function ok<T>(result: { ok: true; data: T } | { ok: false; error: string }): T {
  if (!result.ok) throw new Error(`expected success, got ${result.error}`);
  return result.data;
}

/** A lead of company 1 owned by `principal`, through the action the forms use. */
async function lead(principal: Principal, number = phone()) {
  request.principal = principal;
  const made = ok(
    await createLead({
      entityId: 1,
      pipelineKey: 'farmer_pumps',
      contact: { name: `Notify customer ${RUN}`, phone: number },
      account: { type: 'farm' },
      site: { type: 'borewell', village: 'Notify village' },
    }),
  );
  return made;
}

function assignedEvent(opportunityId: string, ownerId: string, by: string): DeliveredEvent {
  return {
    id: newId(),
    sequence: '1',
    type: 'crm.opportunity.assigned',
    entityId: 1,
    aggregateType: 'opportunity',
    aggregateId: opportunityId,
    payload: { ownerId, teamId: null, lockHours: 48, assignedById: by, v: 1 },
  };
}

async function noticesAbout(subjectId: string) {
  return asMigrator(
    (m) => m<{ user_id: string; type: string; channel_sent_json: Record<string, unknown> }[]>`
      select user_id, type, channel_sent_json from notifications where subject_id = ${subjectId}`,
  );
}

const NOTIFY_URL = `${ORIGIN}/api/v1/workers/notify`;

describe('POST /api/v1/workers/notify', () => {
  it('answers 503 where the queue is not configured, and refuses a call QStash did not sign', async () => {
    const body = JSON.stringify(assignedEvent(newId(), newId(), newId()));
    expect((await post(notifyRoute, NOTIFY_URL, body)).status).toBe(503);
    withQueue();
    const unsigned = await post(notifyRoute, NOTIFY_URL, body);
    expect(unsigned.status).toBe(401);
    expect(ErrorEnvelope.parse(await unsigned.json()).error.code).toBe('unauthorized');
    const otherKey = await post(notifyRoute, NOTIFY_URL, body, sign(NOTIFY_URL, body, 'other-key'));
    expect(otherKey.status).toBe(401);
  });

  it('refuses for good an event that does not notify, or a payload that is not its type’s', async () => {
    withQueue();
    for (const event of [
      { ...assignedEvent(newId(), newId(), newId()), type: 'crm.lead.created' },
      {
        ...assignedEvent(newId(), newId(), newId()),
        payload: { ownerId: newId(), name: 'Ramesh', v: 1 },
      },
    ]) {
      const body = JSON.stringify(event);
      const response = await post(notifyRoute, NOTIFY_URL, body, sign(NOTIFY_URL, body));
      expect(response.status).toBe(400);
      expect(response.headers.get('upstash-nonretryable-error')).toBe('true');
    }
  });

  it('writes the assignment notice for the new owner once, and answers a repeat as a duplicate', async () => {
    withQueue();
    const made = await lead(owner);
    await asMigrator(
      (m) => m`update opportunities set owner_id = ${colleague.id} where id = ${made.id}`,
    );
    const body = JSON.stringify(assignedEvent(made.id, colleague.id, teamLead.id));
    const first = NotifyResult.parse(
      await (await post(notifyRoute, NOTIFY_URL, body, sign(NOTIFY_URL, body))).json(),
    );
    expect(first).toMatchObject({ outcome: 'done', created: 1, pushed: 0, heldForQuietHours: 0 });
    const again = NotifyResult.parse(
      await (await post(notifyRoute, NOTIFY_URL, body, sign(NOTIFY_URL, body))).json(),
    );
    expect(again.outcome).toBe('duplicate');
    expect((await noticesAbout(made.id)).map((n) => [n.user_id, n.type])).toEqual([
      [colleague.id, 'lead_assigned'],
    ]);
  });
});

describe('the notify worker without a queue (in process)', () => {
  it('handles a notifying event through its registered worker', async () => {
    const made = await lead(owner);
    await asMigrator(
      (m) => m`update opportunities set owner_id = ${colleague.id} where id = ${made.id}`,
    );
    const worker = workerFor('crm.opportunity.assigned');
    expect(worker).toBeDefined();
    const result = await deliverEvent(assignedEvent(made.id, colleague.id, teamLead.id), {
      keyValue: memoryKeyValue(),
      requestId: 'notify-in-process',
    });
    expect(result.outcome).toBe('done');
    expect((await noticesAbout(made.id)).map((n) => n.user_id)).toEqual([colleague.id]);
  });
});

/** A lead given to somebody comes as an alert only when they ask for it. */
const askForAlerts = (person: Principal) =>
  executeCommand(person, {}, setNotificationSettings, {
    types: [{ type: 'lead_assigned', inApp: true, push: true }],
    quietFrom: null,
    quietTo: null,
  });

describe('pushes (docs/03-roadmap-appendix/phase1.md §8.1)', () => {
  const workers = principalFor('system:workers', [1], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
  const keys = { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) };

  it('sends to the person’s browsers, records it, and removes a browser the service says is gone', async () => {
    const live = `https://fcm.googleapis.com/fcm/send/${newId()}`;
    const gone = `https://updates.push.services.mozilla.com/wpush/v2/${newId()}`;
    for (const endpoint of [live, gone]) {
      await executeCommand(colleague, {}, subscribeCommand, { endpoint, keys });
    }
    await askForAlerts(colleague);
    const made = await lead(owner);
    await asMigrator(
      (m) => m`update opportunities set owner_id = ${colleague.id} where id = ${made.id}`,
    );
    const batch = await executeCommand(workers, { entityIds: [1] }, notifyEvent, {
      event: 'crm.opportunity.assigned',
      entityId: 1,
      eventId: newId(),
      opportunityId: made.id,
      ownerId: colleague.id,
      assignedById: teamLead.id,
    });
    const notice = batch.notices[0];
    if (notice === undefined) throw new Error('expected a notice');
    expect(notice.push).toBe('send');
    const sender = fakePushSender({ [gone]: 'gone' });
    const counts = await deliverNoticeBatch(workers, batch, { requestId: 'push-test', sender });
    expect(counts).toEqual({ created: 1, pushed: 1, heldForQuietHours: 0 });
    expect(sender.sent.map((s) => s.endpoint).sort()).toEqual([gone, live].sort());
    // The alert carries the kind's sentence and the screen, never the customer's name.
    const message = sender.sent[0]?.message;
    expect(message?.url).toBe(`/customers/${made.account.id}?company=1`);
    expect(JSON.stringify(message)).not.toContain('Notify customer');
    expect(message).toEqual(pushMessageOf(notice));
    const browsers = await asMigrator(
      (m) => m<{ endpoint: string; last_ok_at: Date | null }[]>`
        select endpoint, last_ok_at from push_subscriptions where endpoint in (${live}, ${gone})`,
    );
    expect(browsers.map((b) => b.endpoint)).toEqual([live]);
    expect(browsers[0]?.last_ok_at).not.toBeNull();
    expect((await noticesAbout(made.id))[0]?.channel_sent_json).toEqual({
      inApp: true,
      push: 'sent',
    });
  });
});

describe('pushes a cut-off run left pending', () => {
  const workers = principalFor('system:workers', [1], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
  const keys = { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) };

  it('sends them on the next scan run, once each, and leaves a settled one alone', async () => {
    const endpoint = `https://fcm.googleapis.com/fcm/send/${newId()}`;
    await executeCommand(colleague, {}, subscribeCommand, { endpoint, keys });
    await askForAlerts(colleague);
    const made = await lead(owner);
    await asMigrator(
      (m) => m`update opportunities set owner_id = ${colleague.id} where id = ${made.id}`,
    );
    const batch = await executeCommand(workers, { entityIds: [1] }, notifyEvent, {
      event: 'crm.opportunity.assigned',
      entityId: 1,
      eventId: newId(),
      opportunityId: made.id,
      ownerId: colleague.id,
      assignedById: teamLead.id,
    });
    expect(batch.notices[0]?.push).toBe('send');
    // The run's time was already spent: no push is started, so nothing is recorded.
    const cut = fakePushSender();
    await deliverNoticeBatch(workers, batch, { requestId: 'cut-off', sender: cut, deadlineAt: 0 });
    expect(cut.sent).toEqual([]);
    expect((await noticesAbout(made.id))[0]?.channel_sent_json).toMatchObject({ push: 'pending' });
    // A newer pending push is a running batch's own and is left alone.
    const early = fakePushSender();
    await runNotificationScan({}, { sender: early });
    expect(early.sent.filter((s) => s.endpoint === endpoint)).toEqual([]);
    await asMigrator(
      (m) => m`update notifications set created_at = now() - interval '10 minutes'
                where subject_id = ${made.id}`,
    );
    const next = fakePushSender();
    await runNotificationScan({}, { sender: next });
    expect(next.sent.filter((s) => s.endpoint === endpoint)).toHaveLength(1);
    expect((await noticesAbout(made.id))[0]?.channel_sent_json).toMatchObject({ push: 'sent' });
    const after = fakePushSender();
    await runNotificationScan({}, { sender: after });
    expect(after.sent.filter((s) => s.endpoint === endpoint)).toEqual([]);
  }, 120_000);

  /** A pending push, a few minutes old, for a new person of company 1 with one browser. */
  async function pendingFor(settings?: { quietNow?: boolean; pushOff?: boolean }) {
    const t = await createTestUser([{ entityId: 1, roleKey: 'tele_caller_lc' }]);
    const person = principalFor('tele_caller_lc', [1], { id: t.id });
    const endpoint = `https://fcm.googleapis.com/fcm/send/${newId()}`;
    await executeCommand(person, {}, subscribeCommand, { endpoint, keys });
    await askForAlerts(person);
    const made = await lead(owner);
    await asMigrator((m) => m`update opportunities set owner_id = ${t.id} where id = ${made.id}`);
    const batch = await executeCommand(workers, { entityIds: [1] }, notifyEvent, {
      event: 'crm.opportunity.assigned',
      entityId: 1,
      eventId: newId(),
      opportunityId: made.id,
      ownerId: t.id,
      assignedById: teamLead.id,
    });
    expect(batch.notices[0]?.push).toBe('send');
    await deliverNoticeBatch(workers, batch, {
      requestId: 'cut-off',
      sender: fakePushSender(),
      deadlineAt: 0,
    });
    if (settings !== undefined) {
      const minute = istMinuteOfDay(new Date());
      const at = (m: number) => {
        const v = (m + 1440) % 1440;
        return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
      };
      await executeCommand(person, {}, setNotificationSettings, {
        types: settings.pushOff ? [{ type: 'lead_assigned', inApp: true, push: false }] : [],
        quietFrom: settings.quietNow ? at(minute - 60) : null,
        quietTo: settings.quietNow ? at(minute + 60) : null,
      });
    }
    await asMigrator(
      (m) => m`update notifications set created_at = now() - interval '10 minutes'
                where subject_id = ${made.id}`,
    );
    return { id: made.id, userId: t.id, endpoint };
  }

  it('records a pending push held, not sent, when the person is in quiet hours at the resend', async () => {
    const pending = await pendingFor({ quietNow: true });
    const sender = fakePushSender();
    await runNotificationScan({}, { sender });
    expect(sender.sent.filter((s) => s.endpoint === pending.endpoint)).toEqual([]);
    expect((await noticesAbout(pending.id))[0]?.channel_sent_json).toMatchObject({ push: 'held' });
    const again = fakePushSender();
    await runNotificationScan({}, { sender: again });
    expect(again.sent.filter((s) => s.endpoint === pending.endpoint)).toEqual([]);
  }, 120_000);

  it('records a pending push off when the person has switched pushes off since', async () => {
    const pending = await pendingFor({ pushOff: true });
    const sender = fakePushSender();
    await runNotificationScan({}, { sender });
    expect(sender.sent.filter((s) => s.endpoint === pending.endpoint)).toEqual([]);
    expect((await noticesAbout(pending.id))[0]?.channel_sent_json).toMatchObject({ push: 'off' });
  }, 120_000);

  it('audits a scan whose only work was settling a pending push (review L2)', async () => {
    const pending = await pendingFor({ pushOff: true });
    const requestId = newId();
    await executeCommand(workers, { entityIds: [1], requestId }, scanNotices, { entityId: 1 });
    expect((await noticesAbout(pending.id))[0]?.channel_sent_json).toMatchObject({ push: 'off' });
    const rows = await asMigrator(
      (m) => m<{ aggregate_type: string; after_json: { recorded?: number } }[]>`
        select aggregate_type, after_json from audit_logs
         where request_id = ${requestId} and command = 'notifications.due.scan'`,
    );
    const settled = rows.find((r) => r.aggregate_type === 'push_batch');
    expect(settled?.after_json.recorded).toBeGreaterThanOrEqual(1);
  }, 120_000);

  it('does not send a pending push to a person who was deactivated, and settles it', async () => {
    const pending = await pendingFor();
    await asMigrator((m) => m`update users set status = 'suspended' where id = ${pending.userId}`);
    const sender = fakePushSender();
    await runNotificationScan({}, { sender });
    expect(sender.sent.filter((s) => s.endpoint === pending.endpoint)).toEqual([]);
    expect((await noticesAbout(pending.id))[0]?.channel_sent_json).toMatchObject({ push: 'none' });
  }, 120_000);

  it('pushes several notices at a time, eight at most', async () => {
    let running = 0;
    let peak = 0;
    const slow = {
      async send() {
        running += 1;
        peak = Math.max(peak, running);
        await new Promise((resolve) => setTimeout(resolve, 20));
        running -= 1;
        return 'ok' as const;
      },
    };
    const target = { endpoint: `https://fcm.googleapis.com/fcm/send/${newId()}`, ...keys };
    const notices = Array.from({ length: 20 }, () => ({
      id: newId(),
      userId: colleague.id,
      type: 'call_due' as const,
      entityId: 1,
      payload: {},
      subjectId: newId(),
      push: 'send' as const,
      targets: [target],
    }));
    // Each stands on a bell and waits to be pushed: one that does not is not sent.
    await asMigrator(async (m) => {
      for (const n of notices) {
        await m`insert into notifications (id, user_id, entity_id, type, subject_type, subject_id, dedupe_key, channel_sent_json)
          values (${n.id}, ${n.userId}, 1, ${n.type}, 'task', ${n.subjectId}, ${`push:${n.id}`}, '{"inApp": true, "push": "pending"}')`;
      }
    });
    const counts = await deliverNoticeBatch(
      workers,
      { entityId: 1, notices, resend: [], more: false },
      { requestId: 'concurrency', sender: slow },
    );
    expect(counts.pushed).toBe(20);
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(8);
  });
});

describe('a push whose notice ends before it leaves', () => {
  const workers = principalFor('system:workers', [1], { id: SYSTEM_WORKERS_PRINCIPAL_ID });

  it('is not sent: the lead was called while the batch was on its way', async () => {
    const t = await createTestUser([{ entityId: 1, roleKey: 'tele_caller_lc' }]);
    const person = principalFor('tele_caller_lc', [1], { id: t.id });
    const endpoint = `https://fcm.googleapis.com/fcm/send/${newId()}`;
    await executeCommand(person, {}, subscribeCommand, {
      endpoint,
      keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) },
    });
    await askForAlerts(person);
    const told = async () => {
      const made = await lead(owner);
      await asMigrator((m) => m`update opportunities set owner_id = ${t.id} where id = ${made.id}`);
      const batch = await executeCommand(workers, { entityIds: [1] }, notifyEvent, {
        event: 'crm.opportunity.assigned',
        entityId: 1,
        eventId: newId(),
        opportunityId: made.id,
        ownerId: t.id,
        assignedById: teamLead.id,
      });
      expect(batch.notices[0]?.push).toBe('send');
      return { id: made.id, batch };
    };
    const [called, waiting] = [await told(), await told()];
    const [outcome] = await asMigrator(
      (m) => m<{ id: string }[]>`select id from call_dispositions
        where entity_id is null and next_action = 'retry' and archived_at is null limit 1`,
    );
    // At noon in India today: a call is logged for a start in calling hours only.
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    await executeCommand(
      person,
      { entityIds: [1] },
      logCall,
      { entityId: 1, opportunityId: called.id, dispositionId: outcome?.id },
      { now: new Date(`${day}T12:00:00+05:30`) },
    );
    const sender = fakePushSender();
    for (const { batch } of [called, waiting]) {
      await deliverNoticeBatch(workers, batch, { requestId: 'ended', sender });
    }
    expect(sender.sent).toHaveLength(1);
    expect((await noticesAbout(called.id))[0]?.channel_sent_json).toMatchObject({ push: 'over' });
    expect((await noticesAbout(waiting.id))[0]?.channel_sent_json).toMatchObject({ push: 'sent' });
  });

  it('for many leads says so without a number or a name, and opens their list', () => {
    const message = pushMessageOf({
      id: newId(),
      userId: colleague.id,
      type: 'lead_assigned',
      entityId: 1,
      payload: { count: 38 },
      subjectId: colleague.id,
      push: 'send',
      targets: [],
    });
    expect(message).toMatchObject({
      title: en.pushAlerts.leads_given.title,
      url: '/home?list=leads_handed_over&company=1',
    });
  });
});

describe('POST /api/v1/workers/notifications/scan', () => {
  const SCAN_URL = `${ORIGIN}/api/v1/workers/notifications/scan`;

  it('refuses an unsigned call, and a body that names work without its company', async () => {
    withQueue();
    expect((await post(scanRoute, SCAN_URL, '{}')).status).toBe(401);
    const body = JSON.stringify({ afterId: 'more' });
    const response = await post(scanRoute, SCAN_URL, body, sign(SCAN_URL, body));
    expect(response.status).toBe(400);
    expect(response.headers.get('upstash-nonretryable-error')).toBe('true');
  });

  it('scans every live company in turn for a signed call, and tells a person of their call due', async () => {
    withQueue();
    const made = await lead(owner);
    const task = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, kind, due_at, created_by)
        values (${task}, 1, ${made.id}, ${made.account.id}, ${owner.id}, 'callback', now() - interval '1 minute', ${owner.id})`,
    );
    const response = await post(scanRoute, SCAN_URL, '{}', sign(SCAN_URL, '{}'));
    expect(response.status).toBe(200);
    const result = NotificationScanWorkerResponse.parse(await response.json());
    expect(result.batches).toBeGreaterThanOrEqual(4);
    expect(result.done).toBe(true);
    expect((await noticesAbout(task)).map((n) => [n.user_id, n.type])).toEqual([
      [owner.id, 'call_due'],
    ]);
  }, 120_000);

  it('hands the rest to a fresh call when its time is spent, named by the run’s minute', async () => {
    withQueue();
    const at = Date.parse('2031-03-04T10:05:30Z');
    const result = await runNotificationScan({ entityId: 2 }, { budgetMs: 0, now: () => at });
    expect(result).toEqual({ batches: 0, created: 0, done: false });
    expect(queue.published).toEqual([
      expect.objectContaining({
        url: SCAN_URL,
        body: { runDate: '2031-03-04T10:05', entityId: 2 },
        deduplicationId: 'notification-scan-2031-03-04T10:05-2-start',
      }),
    ]);
    expect(
      notificationScanRunId({ runDate: '2031-03-04T10:05', entityId: 3, afterId: 'more' }),
    ).toBe('notification-scan-2031-03-04T10:05-3-more');
  });
});

describe('the forms’ save, the bell and the settings (server actions)', () => {
  it('passes an enquiry for a colleague’s customer to them, by name, and tells them', async () => {
    const number = phone();
    await lead(owner, number);
    request.principal = colleague;
    const routed = ok(
      await takeEnquiry({
        entityId: 1,
        pipelineKey: 'farmer_pumps',
        contact: { name: `Notify customer ${RUN}`, phone: number },
        account: { type: 'farm' },
      }),
    );
    expect(routed).toMatchObject({ outcome: 'routed', colleagueName: 'Neha Owner' });
    if (routed.outcome !== 'routed') throw new Error('expected a routed enquiry');
    // Without a queue the publisher runs in this process after the commit, so the notice follows.
    let told: { user_id: string; type: string }[] = [];
    for (let i = 0; i < 40 && told.length === 0; i += 1) {
      told = await noticesAbout(routed.itemId);
      if (told.length === 0) await new Promise((resolve) => setTimeout(resolve, 250));
    }
    expect(told.map((n) => [n.user_id, n.type])).toEqual([[owner.id, 'enquiry_routed']]);
    // The plain createLead action still refuses it, as an import row is refused.
    expect(
      await createLead({
        entityId: 1,
        pipelineKey: 'farmer_pumps',
        contact: { name: `Notify customer ${RUN}`, phone: number },
        account: { type: 'farm' },
      }),
    ).toMatchObject({ ok: false, error: 'customer_held_by_colleague' });
  });

  it('replays a retried save of the same form: routed both times, one item and one notice', async () => {
    const number = phone();
    await lead(owner, number);
    request.principal = colleague;
    const key = newId();
    const form = {
      entityId: 1,
      pipelineKey: 'farmer_pumps',
      contact: { name: `Notify customer ${RUN}`, phone: number },
      account: { type: 'farm' as const },
    };
    const first = ok(await takeEnquiry(form, key));
    const second = ok(await takeEnquiry(form, key));
    expect(first).toMatchObject({ outcome: 'routed', colleagueName: 'Neha Owner' });
    expect(second).toEqual(first);
    if (first.outcome !== 'routed') throw new Error('expected a routed enquiry');
    let told: { user_id: string; type: string }[] = [];
    for (let i = 0; i < 40 && told.length === 0; i += 1) {
      told = await noticesAbout(first.itemId);
      if (told.length === 0) await new Promise((resolve) => setTimeout(resolve, 250));
    }
    expect(told.map((n) => [n.user_id, n.type])).toEqual([[owner.id, 'enquiry_routed']]);
    const items = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from inbox_items
                                where assignee_id = ${owner.id} and id = ${first.itemId}`,
    );
    expect(items[0]?.n).toBe(1);
  });

  it('counts, lists and clears a person’s notices, and saves their settings', async () => {
    request.principal = owner;
    // AU1: an agent's demotion is listed naming the agent, its kind of action and the company.
    const demoted = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into notifications (id, user_id, entity_id, type, subject_type, subject_id, payload_json, dedupe_key)
               values (${demoted}, ${owner.id}, 1, 'agent_demoted', 'agent_config', ${newId()},
                       ${JSON.stringify({ agent: 'agent:copilot', actionType: 'crm.lead.qualification.set' })}::text::jsonb,
                       ${`agent_demoted:${demoted}`})`,
    );
    const page = ok(await listNotices({ limit: 10 }));
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.items.find((n) => n.id === demoted)?.agentLine).toBe(
      'Call notes: Record details the customer gave, in Shakti Supreme',
    );
    expect(ok(await noticeCount()).unread).toBeGreaterThanOrEqual(0);
    ok(await markAllNoticesRead(newId()));
    expect(ok(await noticeCount())).toEqual({ unread: 0 });
    const settings = ok(
      await saveNotificationSettings(
        {
          types: [{ type: 'call_due', inApp: true, push: false }],
          quietFrom: '22:00',
          quietTo: '07:00',
        },
        newId(),
      ),
    );
    expect(settings).toMatchObject({ quietFrom: '22:00', quietTo: '07:00' });
    expect(ok(await notificationSettings()).types).toContainEqual({
      type: 'call_due',
      inApp: true,
      push: false,
    });
    expect(
      await saveNotificationSettings({ types: [], quietFrom: '22:00', quietTo: null }, newId()),
    ).toMatchObject({ ok: false, error: 'quiet_hours_incomplete', field: 'quietTo' });
  });

  it('says alerts are on for a browser only when it is the person’s own (#168 review L4)', async () => {
    request.principal = owner;
    const browser = `https://fcm.googleapis.com/fcm/send/${newId()}`;
    expect(ok(await pushBrowser({ endpoint: browser }))).toEqual({ subscribed: false });
    ok(
      await subscribePush(
        { endpoint: browser, keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) } },
        newId(),
      ),
    );
    expect(ok(await pushBrowser({ endpoint: browser }))).toEqual({ subscribed: true });
    ok(await unsubscribePush({ endpoint: browser }, newId()));
    expect(ok(await pushBrowser({ endpoint: browser }))).toEqual({ subscribed: false });
  });
});
