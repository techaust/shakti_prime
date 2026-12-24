import {
  DATABASE_JOBS,
  INTEGRATION_HEALTH_STORE_PARTS,
  SCHEDULED_JOB_STATES,
  WEBHOOK_PROVIDERS,
  type IntegrationHealthResponse,
  type WebhookProvider,
} from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { connectionsVerdict, type Connection, type ConnectionTask } from './connections';

type Health = IntegrationHealthResponse;

const NOW = '2026-12-24T06:00:00.000Z';
const minutesAgo = (n: number) => new Date(Date.parse(NOW) - n * 60_000).toISOString();
const COMPUTER = '0197a000-0000-7000-8000-000000000001';

/** Everything set up, heard from today and in order. */
const HEALTHY: Health = {
  generatedAt: NOW,
  unread: [],
  outbox: {
    byType: [],
    lastPublisherRun: {
      at: minutesAgo(1),
      claimed: 0,
      published: 0,
      skipped: 0,
      failed: 0,
      deadLettered: 0,
    },
  },
  deliveryCheck: null,
  webhooks: {
    providers: WEBHOOK_PROVIDERS.map((provider) => ({
      provider,
      received24h: 5,
      processed24h: 5,
      failed24h: 0,
      refused24h: 1,
      waiting: 0,
      oldestWaitingAt: null,
    })),
    failed: { total: 0, items: [] },
  },
  deadLetters: { total: 0, items: [], nextCursor: null },
  connectors: [
    {
      connectorId: COMPUTER,
      name: 'Accounts computer',
      entityId: 1,
      company: 'Shakti Supreme',
      connectorVersion: '1.2.0',
      latestVersion: '1.2.0',
      updateAvailable: false,
      updateFailed: null,
      lastHeartbeatAt: minutesAgo(3),
      lastBatchAt: minutesAgo(60),
      queueDepth: 0,
      heldRows: 0,
      health: 'ok',
      silent: false,
      reachable: true,
      lag: 0,
      problem: null,
    },
  ],
  whatsapp: [
    {
      entityId: 1,
      channelId: '0197a000-0000-7000-8000-000000000002',
      quality: 'green',
      messagingTier: 'tier_1k',
      templatesPending: 0,
      templatesRejected: 0,
      updatedAt: null,
    },
  ],
  whatsappBudget: { limit: 1_000, limitReported: true, used: 10, refusals: [], failed: 0 },
  jobs: DATABASE_JOBS.map((job, i) => ({
    job,
    state: 'ok' as const,
    lastRunAt: minutesAgo(600 + i),
    lastFinishedAt: minutesAgo(600 + i),
    everyHours: 24,
  })),
  aiSpend: {
    today: '0.00',
    monthToDate: '0.00',
    byAgent: [],
    voice: { today: '0.00', monthToDate: '0.00', talksToday: 0, talksMonthToDate: 0 },
  },
};

const computer = (change: Partial<Health['connectors'][number]>): Partial<Health> => ({
  connectors: HEALTHY.connectors.map((c) => ({ ...c, ...change })),
});
const provider = (
  name: WebhookProvider,
  change: Partial<Health['webhooks']['providers'][number]>,
): Partial<Health> => ({
  webhooks: {
    ...HEALTHY.webhooks,
    providers: HEALTHY.webhooks.providers.map((p) =>
      p.provider === name ? { ...p, ...change } : p,
    ),
  },
});
const failed = (
  name: WebhookProvider,
  errorCode: string,
  canProcessAgain = true,
): Partial<Health> => ({
  webhooks: {
    providers: HEALTHY.webhooks.providers,
    failed: {
      total: 1,
      items: [
        {
          inboxId: '0197a000-0000-7000-8000-000000000003',
          provider: name,
          errorCode,
          attempts: 1,
          receivedAt: minutesAgo(50),
          failedAt: minutesAgo(40),
          canProcessAgain,
        },
      ],
    },
  },
});
const job = (state: (typeof SCHEDULED_JOB_STATES)[number]): Partial<Health> => ({
  jobs: HEALTHY.jobs.map((j, i) => (i === 0 ? { ...j, state } : j)),
});
const budget = (change: Partial<Health['whatsappBudget']>): Partial<Health> => ({
  whatsappBudget: { ...HEALTHY.whatsappBudget, ...change },
});
const verdict = (change: Partial<Health> = {}) => connectionsVerdict({ ...HEALTHY, ...change });
const stateOf = (v: ReturnType<typeof verdict>, connection: Connection) =>
  v.rows.find((r) => r.connection === connection)?.state;

describe('connectionsVerdict', () => {
  it('says yes when every connection works, with the time it was checked', () => {
    const v = verdict();
    expect(v).toMatchObject({
      answer: 'yes',
      checkedAt: NOW,
      needPerson: 0,
      unread: 0,
      total: 8,
      tasks: [],
    });
    expect(v.rows.map((r) => r.state)).toEqual(Array(8).fill('working'));
  });

  // Each state that needs a person: the connection, its problem, and what the row carries.
  const BROKEN: [string, Partial<Health>, Partial<ConnectionTask>][] = [
    [
      'a silent Tally computer',
      computer({ health: 'silent', silent: true }),
      {
        connection: 'tally',
        problem: 'computer_silent',
        computer: { id: COMPUTER, name: 'Accounts computer' },
      },
    ],
    [
      'a Tally computer never heard from',
      computer({ health: 'never_seen', lastHeartbeatAt: null }),
      { connection: 'tally', problem: 'computer_never_heard' },
    ],
    [
      'a company Tally does not read as it should',
      computer({ problem: 'tally_behind_bos' }),
      { connection: 'tally', problem: 'company_problem', entityId: 1 },
    ],
    [
      'a Tally computer that could not take its new version',
      computer({
        updateFailed: { version: '1.3.0', problem: 'download_failed', reportedAt: NOW },
      }),
      { connection: 'tally', problem: 'update_failed' },
    ],
    [
      'a Tally computer with as much waiting as the alert allows',
      computer({ queueDepth: 100 }),
      { connection: 'tally', problem: 'computer_backlog', count: 100 },
    ],
    ...(
      ['form_unmapped', 'form_map_incomplete', 'page_token_missing', 'page_token_refused'] as const
    ).map((code): [string, Partial<Health>, Partial<ConnectionTask>] => [
      `a Facebook form set aside for ${code}`,
      failed('meta_leadgen', code),
      { connection: 'facebook_forms', problem: 'source_unfinished', count: null },
    ]),
    [
      'a Google form nobody connected',
      failed('google_leadform', 'form_unmapped'),
      { connection: 'google_forms', problem: 'source_unfinished' },
    ],
    [
      'a failed message this request may process again',
      failed('exotel_incoming', 'handler_failed'),
      { connection: 'calls', problem: 'deliveries_failed', count: 1, canAct: true },
    ],
    [
      'a failed message of another company',
      failed('meta_whatsapp', 'handler_failed', false),
      { connection: 'whatsapp', problem: 'deliveries_failed', count: 1, canAct: false },
    ],
    [
      'messages that failed today past the end of the list',
      provider('livekit', { failed24h: 7 }),
      { connection: 'voice', problem: 'deliveries_failed', count: 7, canAct: false },
    ],
    [
      'messages that waited half an hour',
      provider('exotel_status', { waiting: 4, oldestWaitingAt: minutesAgo(30) }),
      { connection: 'calls', problem: 'deliveries_stuck', count: 4 },
    ],
    [
      'a number Meta rates Low',
      { whatsapp: HEALTHY.whatsapp.map((n) => ({ ...n, quality: 'red' as const })) },
      { connection: 'whatsapp', problem: 'number_quality_low', entityId: 1 },
    ],
    [
      'the day’s conversations used up',
      budget({ used: 1_000 }),
      { connection: 'whatsapp', problem: 'budget_nearly_full' },
    ],
    [
      'WhatsApp messages that did not go out',
      budget({ failed: 3 }),
      { connection: 'whatsapp', problem: 'messages_failed', count: 3 },
    ],
    [
      'updates held back',
      { deadLetters: { total: 2, items: [], nextCursor: null } },
      { connection: 'updates', problem: 'updates_held', count: 2 },
    ],
    ...(['missing', 'paused', 'failed', 'stuck', 'late'] as const).map(
      (state): [string, Partial<Health>, Partial<ConnectionTask>] => [
        `a scheduled task that is ${state}`,
        job(state),
        { connection: 'upkeep', problem: 'task_not_run', count: 1 },
      ],
    ),
  ];
  it.each(BROKEN)('says no for %s, with one thing to do', (_name, change, task) => {
    const v = verdict(change);
    expect(v.tasks).toEqual([expect.objectContaining(task)]);
    expect(v).toMatchObject({ answer: 'no', needPerson: 1, unread: 0, total: 8 });
    expect(stateOf(v, task.connection as Connection)).toBe('needs_person');
    expect(v.rows.filter((r) => r.state !== 'working')).toHaveLength(1);
  });

  const FINE: [string, Partial<Health>][] = [
    ['a Tally computer one or two signs late', computer({ health: 'late' })],
    ['a little waiting on the Tally computer', computer({ queueDepth: 99 })],
    [
      'messages waiting under half an hour',
      provider('meta_leadgen', { waiting: 9, oldestWaitingAt: minutesAgo(29) }),
    ],
    [
      'a number Meta rates Medium',
      { whatsapp: HEALTHY.whatsapp.map((n) => ({ ...n, quality: 'yellow' as const })) },
    ],
    ['a limit nobody has reported and nobody has used', budget({ limit: 0, used: 0 })],
    ['a task running now', job('running')],
    ['a task not due yet', job('waiting')],
  ];
  it.each(FINE)('stays at yes for %s', (_name, change) => {
    expect(verdict(change)).toMatchObject({ answer: 'yes', tasks: [] });
  });

  it('counts connections, not problems, and says a computer’s silence once for its companies', () => {
    const [one] = HEALTHY.connectors;
    if (one === undefined) throw new Error('no computer');
    const v = verdict({
      connectors: [1, 2, 3].map((entityId) => ({ ...one, entityId, health: 'silent' as const })),
      ...budget({ failed: 1, used: 1_000 }),
    });
    expect(v).toMatchObject({ answer: 'no', needPerson: 2, total: 8 });
    expect(v.tasks.map((t) => t.problem)).toEqual([
      'computer_silent',
      'budget_nearly_full',
      'messages_failed',
    ]);
  });

  it('is never a yes when a read failed: the part’s connections could not be checked', () => {
    const states: Record<(typeof INTEGRATION_HEALTH_STORE_PARTS)[number], Connection[]> = {
      messaging: ['whatsapp'],
      refused: ['whatsapp', 'facebook_forms', 'google_forms', 'calls', 'voice'],
      publisher_run: ['updates'],
      delivery_check: ['updates'],
    };
    for (const part of INTEGRATION_HEALTH_STORE_PARTS) {
      const v = verdict({ unread: [part] });
      expect(v).toMatchObject({ answer: 'unread', needPerson: 0, tasks: [] });
      expect(v.rows.filter((r) => r.state === 'unread').map((r) => r.connection)).toEqual(
        states[part],
      );
      expect(v.unread).toBe(states[part].length);
    }
    expect(verdict({ unread: ['refused'] }).rows[0]?.last24h).toEqual({
      received: 5,
      failed: 0,
      refused: null,
    });
  });

  it('is not checked at all when the whole read failed', () => {
    const v = connectionsVerdict(null);
    expect(v).toMatchObject({ answer: 'unread', checkedAt: null, unread: 8, total: 8, tasks: [] });
  });

  it('keeps a known problem in sight beside a read that failed', () => {
    const v = verdict({ unread: ['messaging'], ...computer({ health: 'silent' }) });
    expect(v).toMatchObject({ answer: 'no', needPerson: 1, unread: 1 });
    // Failed messages come from the database, so WhatsApp still needs a person without the store.
    const both = verdict({ unread: ['messaging'], ...budget({ failed: 1 }) });
    expect(both).toMatchObject({ answer: 'no', needPerson: 1, unread: 0 });
  });

  it('leaves out of the count what is not set up, and calls a silent day quiet, not wrong', () => {
    const v = verdict({
      connectors: [],
      whatsapp: [],
      ...provider('livekit', { received24h: 0 }),
    });
    expect(v).toMatchObject({ answer: 'yes', total: 6 });
    expect(stateOf(v, 'tally')).toBe('not_set_up');
    expect(stateOf(v, 'whatsapp')).toBe('not_set_up');
    expect(stateOf(v, 'voice')).toBe('quiet');
  });

  it('shows the last 24 hours and when each was last heard from, where that is recorded', () => {
    const rows = Object.fromEntries(verdict().rows.map((r) => [r.connection, r]));
    // The two call systems are one connection.
    expect(rows.calls?.last24h).toEqual({ received: 10, failed: 0, refused: 2 });
    expect(rows.tally).toMatchObject({ last24h: null, lastAt: minutesAgo(3) });
    expect(rows.updates?.lastAt).toBe(minutesAgo(1));
    expect(rows.upkeep?.lastAt).toBe(minutesAgo(600));
    expect(rows.whatsapp?.lastAt).toBeNull();
  });
});
