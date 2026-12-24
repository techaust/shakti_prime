import { newId, type DeliveredEvent } from '@shakti/contracts';
import type { ClaimOutbox, OutboxRow, OutboxUpdate } from '@shakti/db';
import { memoryEventPublisher, memoryKeyValue, type EventPublisher } from '@shakti/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryAlertSink } from '../observability/alerts';
import type * as QStashModule from './qstash';

/** The rows the next claim hands out, and what the run recorded for them. */
const outbox = vi.hoisted(() => ({
  rows: [] as OutboxRow[],
  updates: [] as readonly OutboxUpdate[],
  fail: undefined as Error | undefined,
  spent: [] as string[],
  /** When set, what each claim in turn finds waiting, in place of `rows`: the nudge claims again. */
  waiting: undefined as (() => OutboxRow[]) | undefined,
  /** The rows each claim answered with, in order. */
  claims: [] as number[],
}));
/**
 * More claims than any case here makes (the longest makes 7). The stand-ins below never give the
 * event loop a turn, so a run that never ends would hang vitest, its own time limit with it: the
 * claim past this many throws, and the case fails by name.
 */
const MAX_CLAIMS = vi.hoisted(() => 50);
const queue = vi.hoisted(() => ({ nudges: 0 }));

vi.mock('./qstash', async (importOriginal) => ({
  ...(await importOriginal<typeof QStashModule>()),
  nudgeViaQStash: () => {
    queue.nudges += 1;
    return Promise.resolve();
  },
}));

vi.mock('@shakti/db/outbox', () => ({
  claimOutbox: (async (limit, deliver, _max, onDeadLettered) => {
    if (outbox.spent.length > 0) onDeadLettered?.(outbox.spent);
    if (outbox.fail !== undefined) throw outbox.fail;
    const claimed = (outbox.waiting?.() ?? outbox.rows).slice(0, limit);
    outbox.claims.push(claimed.length);
    if (outbox.claims.length > MAX_CLAIMS) {
      throw new Error(`the run never ends: it has claimed ${outbox.claims.length} times`);
    }
    outbox.updates = claimed.length === 0 ? [] : await deliver(claimed);
    return { claimed: claimed.length, deadLettered: outbox.spent };
  }) satisfies ClaimOutbox,
  checkOutboxReady: () => Promise.resolve('ok'),
}));

const {
  ALERT_IDS,
  FAILING_RUNS_ALERT,
  inProcessEventPublisher,
  lastPublisherRun,
  LOCAL_NUDGE_BUDGET_MS,
  nudgeOutbox,
  publishOutbox,
} = await import('./outbox');

let sequence = 0;
function row(overrides: Partial<OutboxRow> = {}): OutboxRow {
  sequence += 1;
  return {
    id: newId(),
    sequence: String(sequence),
    entityId: 1,
    type: 'platform.probe.requested',
    aggregateType: 'delivery_probe',
    aggregateId: newId(),
    payload: { v: 1, requestedAt: '2026-09-29T10:00:00.000Z' },
    attempts: 0,
    replays: 0,
    createdAt: new Date(),
    ...overrides,
  };
}

const refusing: EventPublisher = memoryEventPublisher(() => 'queue_refused');

beforeEach(() => {
  outbox.rows = [];
  outbox.updates = [];
  outbox.fail = undefined;
  outbox.spent = [];
  outbox.waiting = undefined;
  outbox.claims = [];
  queue.nudges = 0;
});

describe('publishOutbox and the outbox alerts (docs/03-roadmap-appendix/phase1.md §5.2)', () => {
  it('reports every event a run dead-lettered, with counts and ids only', async () => {
    const tired = Array.from({ length: 25 }, () => row({ attempts: 9 }));
    outbox.rows = tired;
    const alerts = memoryAlertSink();
    const counts = await publishOutbox({
      publisher: refusing,
      keyValue: memoryKeyValue(),
      alerts,
    });
    expect(counts.deadLettered).toBe(25);
    expect(alerts.alerts).toEqual([
      {
        name: 'outbox.dead_lettered',
        fields: { count: 25, ids: tired.slice(0, ALERT_IDS).map((r) => r.id) },
      },
    ]);
  });

  it('reports once when a third run in a row delivers nothing, and resets after a delivery', async () => {
    const keyValue = memoryKeyValue();
    const alerts = memoryAlertSink();
    const failingRun = async () => {
      outbox.rows = [row()];
      await publishOutbox({ publisher: refusing, keyValue, alerts });
    };
    await failingRun();
    await failingRun();
    expect(alerts.alerts).toEqual([]);
    await failingRun();
    expect(alerts.alerts).toEqual([
      { name: 'outbox.publisher_failing', fields: { runs: FAILING_RUNS_ALERT, failed: 1 } },
    ]);
    await failingRun();
    expect(alerts.alerts).toHaveLength(1);

    outbox.rows = [row()];
    await publishOutbox({ publisher: memoryEventPublisher(), keyValue, alerts });
    await failingRun();
    await failingRun();
    expect(alerts.alerts).toHaveLength(1);
    await failingRun();
    expect(alerts.alerts).toHaveLength(2);
  });

  it('counts a run that throws as failing, and a run with nothing to send as neither', async () => {
    const keyValue = memoryKeyValue();
    const alerts = memoryAlertSink();
    outbox.fail = new Error('the database is away');
    for (let i = 0; i < 2; i += 1) {
      await expect(publishOutbox({ publisher: refusing, keyValue, alerts })).rejects.toThrow();
    }
    outbox.fail = undefined;
    outbox.rows = [];
    await publishOutbox({ publisher: refusing, keyValue, alerts });
    expect(alerts.alerts).toEqual([]);
    outbox.rows = [row()];
    await publishOutbox({ publisher: refusing, keyValue, alerts });
    expect(alerts.alerts.map((a) => a.name)).toEqual(['outbox.publisher_failing']);
  });

  it('reports the events the lease dead-lettered even when the run fails afterwards', async () => {
    const spent = [newId(), newId()];
    outbox.spent = spent;
    outbox.fail = new Error('the record was lost');
    const alerts = memoryAlertSink();
    await expect(
      publishOutbox({ publisher: refusing, keyValue: memoryKeyValue(), alerts }),
    ).rejects.toThrow('the record was lost');
    expect(alerts.alerts).toEqual([
      { name: 'outbox.dead_lettered', fields: { count: 2, ids: spent } },
    ]);
  });

  it('keeps the last run’s counts for Integration Health', async () => {
    const keyValue = memoryKeyValue();
    outbox.rows = [row()];
    await publishOutbox({
      publisher: memoryEventPublisher(),
      keyValue,
      alerts: memoryAlertSink(),
      now: () => new Date('2026-09-29T10:00:00.000Z'),
    });
    expect(await lastPublisherRun(keyValue)).toEqual({
      at: '2026-09-29T10:00:00.000Z',
      claimed: 1,
      published: 1,
      skipped: 0,
      failed: 0,
      deadLettered: 0,
    });
  });

  it('runs even when the store is away, and says so only in the log', async () => {
    const down = {
      get: () => Promise.reject(new Error('down')),
      set: () => Promise.reject(new Error('down')),
      del: () => Promise.reject(new Error('down')),
      incr: () => Promise.reject(new Error('down')),
      incrBy: () => Promise.reject(new Error('down')),
      setIfAbsent: () => Promise.reject(new Error('down')),
      raiseTo: () => Promise.reject(new Error('down')),
      delIfValue: () => Promise.reject(new Error('down')),
    };
    outbox.rows = [row()];
    const alerts = memoryAlertSink();
    await expect(
      publishOutbox({ publisher: refusing, keyValue: down, alerts }),
    ).resolves.toMatchObject({ failed: 1 });
    expect(alerts.alerts).toEqual([]);
  });
});

describe('inProcessEventPublisher (no queue: local development and CI)', () => {
  it('delivers a subscribed event to its worker in this process', async () => {
    const keyValue = memoryKeyValue();
    const event = row();
    outbox.rows = [event];
    const counts = await publishOutbox({
      publisher: inProcessEventPublisher(keyValue),
      keyValue,
      alerts: memoryAlertSink(),
    });
    expect(counts).toMatchObject({ claimed: 1, published: 1, failed: 0 });
    expect(await keyValue.get(`evt:${event.id}`)).toBe('done');
    expect(await keyValue.get(`probe:${event.aggregateId}`)).toContain('arrivedAt');
  });

  it('fails an event whose worker failed, with the worker’s code, for a later retry', async () => {
    const keyValue = memoryKeyValue();
    const publisher = inProcessEventPublisher(keyValue);
    const broken: DeliveredEvent = {
      id: newId(),
      sequence: '7',
      type: 'platform.probe.requested',
      entityId: 1,
      aggregateType: 'delivery_probe',
      aggregateId: newId(),
      payload: { v: 1 },
    };
    expect(await publisher.publish([broken])).toEqual([
      { id: broken.id, ok: false, error: 'validation_failed' },
    ]);
  });
});

describe('inProcessEventPublisher and its deadline (a nudge carries no more than its budget)', () => {
  const event = (): DeliveredEvent => ({
    id: newId(),
    sequence: '1',
    type: 'platform.probe.requested',
    entityId: 1,
    aggregateType: 'delivery_probe',
    aggregateId: newId(),
    payload: { v: 1, requestedAt: '2026-09-29T10:00:00.000Z' },
  });

  it('stops starting workers inside a call once the deadline has passed', async () => {
    const keyValue = memoryKeyValue();
    const events = [event(), event(), event(), event()];
    // Each worker run takes 4 s on the fake clock: the checks before the second, third and fourth
    // events read 0, 4 and 8 s, and the deadline is 6 s after the start.
    let clock = 0;
    const publisher = inProcessEventPublisher(keyValue, undefined, {
      at: 6_000,
      now: () => {
        const at = clock;
        clock += 4_000;
        return at;
      },
    });
    const results = await publisher.publish(events);
    expect(results.map((r) => ('notTried' in r ? 'not tried' : r.ok))).toEqual([
      true,
      true,
      true,
      'not tried',
    ]);
    // The untried event's worker never ran: its id was not claimed.
    expect(await keyValue.get(`evt:${events[3]?.id ?? ''}`)).toBeNull();
  });

  it('delivers the first event of a call even when the deadline has already passed', async () => {
    const publisher = inProcessEventPublisher(memoryKeyValue(), undefined, {
      at: 0,
      now: () => 1,
    });
    const [a, b] = [event(), event()];
    const results = await publisher.publish([a, b]);
    expect(results).toEqual([
      { id: a.id, ok: true },
      { id: b.id, ok: false, notTried: true },
    ]);
  });

  it('goes on to the end of a call without a deadline', async () => {
    const results = await inProcessEventPublisher(memoryKeyValue()).publish([event(), event()]);
    expect(results.every((r) => r.ok)).toBe(true);
  });

  it('leaves the untried events of a claim unanswered, so the claim gives them back', async () => {
    outbox.rows = [row(), row(), row()];
    const counts = await publishOutbox({
      publisher: inProcessEventPublisher(memoryKeyValue(), undefined, { at: 0, now: () => 1 }),
      keyValue: memoryKeyValue(),
      alerts: memoryAlertSink(),
      budgetMs: 10_000,
    });
    expect(counts).toMatchObject({ claimed: 3, published: 1, failed: 0 });
    expect(outbox.updates).toEqual([{ id: outbox.rows[0]?.id, outcome: 'published' }]);
  });
});

describe('nudgeOutbox (after a change commits)', () => {
  const NO_QUEUE = {
    QSTASH_TOKEN: '',
    QSTASH_CURRENT_SIGNING_KEY: '',
    QSTASH_NEXT_SIGNING_KEY: '',
  };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    for (const [name, value] of Object.entries(NO_QUEUE)) vi.stubEnv(name, value);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  /** An event no worker can read, so its worker fails every time. */
  const broken = () => row({ payload: { v: 1 } });

  it('with no queue, delivers the event a worker wrote while the first was delivered', async () => {
    // The second is there only once the first claim has been made: its worker wrote it.
    const [first, written] = [row(), row()];
    const waiting = [[first], [written], []];
    outbox.waiting = () => waiting.shift() ?? [];
    await nudgeOutbox();
    expect(outbox.claims).toEqual([1, 1, 0]);
    expect(outbox.updates).toEqual([]);
    expect(queue.nudges).toBe(0);
  });

  it('claims once when nothing waits', async () => {
    outbox.waiting = () => [];
    await nudgeOutbox();
    expect(outbox.claims).toEqual([0]);
  });

  it('ends when a worker fails: the event waits out its backoff', async () => {
    const waiting = [[broken()]];
    outbox.waiting = () => waiting.shift() ?? [];
    await nudgeOutbox();
    expect(outbox.claims).toEqual([1, 0]);
  });

  it.each([
    ['always writes another event', () => row()],
    ['always leaves one that fails', broken],
  ])('stops at its budget when a worker %s', async (_what, next) => {
    // Each claim takes a second and a half on the clock.
    const started = Date.now();
    outbox.waiting = () => {
      vi.setSystemTime(Date.now() + 1_500);
      return [next()];
    };
    await nudgeOutbox();
    // The last claim starts inside the budget, and none starts after it.
    expect(outbox.claims).toHaveLength(Math.ceil(LOCAL_NUDGE_BUDGET_MS / 1_500));
    expect(Date.now() - started).toBeLessThan(LOCAL_NUDGE_BUDGET_MS + 1_500);
  });

  it('gives each pass only what is left of the budget', async () => {
    // The second claim finds two events and the budget spent: the first of a call always goes, and
    // the other is given back for the next run.
    const [a, b, c] = [row(), row(), row()];
    const waiting = [[a], [b, c]];
    outbox.waiting = () => {
      const found = waiting.shift() ?? [];
      vi.setSystemTime(Date.now() + LOCAL_NUDGE_BUDGET_MS / 2);
      return found;
    };
    await nudgeOutbox();
    expect(outbox.claims).toEqual([1, 2]);
    expect(outbox.updates).toEqual([{ id: b.id, outcome: 'published' }]);
  });

  it('with a queue, asks it once and delivers nothing itself', async () => {
    vi.stubEnv('QSTASH_TOKEN', 'outbox-test-token');
    vi.stubEnv('QSTASH_CURRENT_SIGNING_KEY', 'outbox-test-current-signing-key');
    vi.stubEnv('QSTASH_NEXT_SIGNING_KEY', 'outbox-test-next-signing-key');
    vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:3000');
    outbox.waiting = () => [row()];
    await nudgeOutbox();
    expect(queue.nudges).toBe(1);
    expect(outbox.claims).toEqual([]);
  });

  it('on a hosted site without a queue, delivers nothing: its schedule does', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PHASE', '');
    vi.stubEnv('BOS_ENVIRONMENT', 'production');
    outbox.waiting = () => [row()];
    await nudgeOutbox();
    expect(queue.nudges).toBe(0);
    expect(outbox.claims).toEqual([]);
  });
});
