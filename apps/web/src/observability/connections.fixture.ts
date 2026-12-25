import {
  DATABASE_JOBS,
  WEBHOOK_PROVIDERS,
  type IntegrationHealthResponse,
} from '@shakti/contracts';

// What the tests of the connections start from: the health check's answer with nothing wrong.

export const NOW = '2026-12-24T06:00:00.000Z';
export const minutesAgo = (n: number) => new Date(Date.parse(NOW) - n * 60_000).toISOString();
export const COMPUTER = '0197a000-0000-7000-8000-000000000001';

/** Everything set up, heard from today and in order. */
export const HEALTHY: IntegrationHealthResponse = {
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
      turnedAwayLately: 1,
      waiting: 0,
      oldestWaitingAt: null,
      configured: true,
      lastReceivedAt: minutesAgo(20),
      lastProcessedAt: minutesAgo(19),
      refusedAt: [minutesAgo(200)],
      forms: provider === 'meta_leadgen' || provider === 'google_leadform' ? 1 : null,
      failures: [],
    })),
    failed: { total: 0, items: [] },
    reachedNobody: { total: 0, items: [] },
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
      unreachableSince: null,
      lag: 0,
      problem: null,
    },
  ],
  unlinkedConnectors: [],
  voiceStoppedAt: null,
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
