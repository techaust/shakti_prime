import {
  DomainError,
  hasGrant,
  IntegrationHealthResponse,
  type IntegrationHealthStorePart,
  WEBHOOK_PROVIDERS,
  type DeliveryCheck,
  type Principal,
} from '@shakti/contracts';
import {
  executeCommand,
  executeQuery,
  readAgentSpend,
  messagingHealth,
  qualityRating,
  readWhatsAppCounts,
  readOutboxHealth,
  readScheduledJobs,
  readTallyConnectorHealth,
  readUnlinkedTallyConnectors,
  readVoiceStoppedAt,
  readWebhookHealth,
  runDeliveryProbe,
  type ExecuteOptions,
  type KeyValue,
} from '@shakti/domain';
import { logger } from '../log';
import { readDeliveryCheck, rememberProbe } from '../workers/events/probe';
import { takesWebhooks } from '../webhooks/providers';
import { lastRefusals, refusedLastDay } from '../webhooks/refusals';
import { lastPublisherRun } from '../workers/outbox';

/**
 * The page's own permission (docs/06-api.md §3.7). The outbox part is checked again in the database
 * by `app.outbox_health()`; the store's parts (the last run, the delivery check) have no database
 * guard, so they are refused here to anyone else.
 */
export function assertIntegrationHealth(principal: Principal): void {
  if (!hasGrant(principal.permissions, 'admin.integrations.write', 'all')) {
    throw new DomainError('forbidden', 'admin.integrations.write:all is required');
  }
}

/**
 * A store that did not answer leaves its part of the page empty rather than failing the page; the
 * answer names the part in `unread`, so the empty part is never read as nothing wrong.
 */
function storeReader(requestId: string) {
  const unread = new Set<IntegrationHealthStorePart>();
  const read = async <T>(
    part: IntegrationHealthStorePart,
    from: () => Promise<T>,
  ): Promise<T | undefined> => {
    try {
      return await from();
    } catch (error) {
      logger.log('warn', 'integrations.store_unavailable', { requestId, part, error });
      unread.add(part);
      return undefined;
    }
  };
  return { read, unread };
}

/**
 * Integration Health (`GET /api/v1/admin/integrations` and the page): the outbox by type and the
 * dead letters from the database, the AI spend per agent and company from the agents' runs (A1),
 * the database's scheduled jobs with their last run (`app.scheduled_jobs()`),
 * the last publisher run and the delivery check from the store, and the webhooks per provider from
 * `app.webhook_health()` with the deliveries refused at their check counted in the store
 * (docs/03-roadmap-appendix/phase2.md §5.1), and each company's WhatsApp number with its quality,
 * templates and the portfolio's budget (§6.1: the quality, limit and budget from the store, the
 * templates, refusals and failures from the database), and each Tally connector's companies with
 * its last heartbeat, lag and held rows (TC2, `readTallyConnectorHealth`).
 */
export async function readIntegrationHealth(
  principal: Principal,
  requestId: string,
  query: unknown,
  keyValue: KeyValue,
  now: Date = new Date(),
): Promise<IntegrationHealthResponse> {
  assertIntegrationHealth(principal);
  const outbox = await executeQuery(
    principal,
    { requestId },
    (context) => readOutboxHealth(context, query),
    { name: 'readIntegrationHealth' },
  );
  const connectors = await executeQuery(
    principal,
    { requestId },
    async (context) => ({
      linked: await readTallyConnectorHealth(context, now),
      unlinked: await readUnlinkedTallyConnectors(context, now),
      voiceStoppedAt: await readVoiceStoppedAt(context),
    }),
    { name: 'readTallyConnectorHealth' },
  );
  const aiSpend = await executeQuery(
    principal,
    { requestId },
    (context) => readAgentSpend(context, now),
    { name: 'readAgentSpend' },
  );
  const jobs = await executeQuery(
    principal,
    { requestId },
    (context) => readScheduledJobs(context, now),
    { name: 'readScheduledJobs' },
  );
  const stored = await executeQuery(principal, { requestId }, readWebhookHealth, {
    name: 'readWebhookHealth',
  });
  const whatsapp = await executeQuery(principal, { requestId }, readWhatsAppCounts, {
    name: 'readWhatsAppCounts',
  });
  const store = storeReader(requestId);
  const messaging = await store.read('messaging', () =>
    messagingHealth(keyValue, whatsapp.numbers, now),
  );
  const [lastRun, check, refused] = await Promise.all([
    store.read('publisher_run', () => lastPublisherRun(keyValue)),
    store.read('delivery_check', () => readDeliveryCheck(keyValue, now)),
    store.read('refused', () =>
      Promise.all(
        WEBHOOK_PROVIDERS.map(async (p) => ({
          lastDay: await refusedLastDay(keyValue, p, now),
          at: await lastRefusals(keyValue, p),
        })),
      ),
    ),
  ]);
  return IntegrationHealthResponse.parse({
    generatedAt: now.toISOString(),
    unread: [...store.unread],
    outbox: { byType: outbox.byType, lastPublisherRun: lastRun ?? null },
    deliveryCheck: check ?? null,
    webhooks: {
      providers: stored.providers.map((p) => {
        const turnedAway = refused?.[WEBHOOK_PROVIDERS.indexOf(p.provider)];
        return {
          ...p,
          configured: takesWebhooks(p.provider),
          refused24h: turnedAway?.lastDay.all ?? 0,
          refusedWrong24h: turnedAway?.lastDay.wrong ?? 0,
          refusedAt: turnedAway?.at ?? [],
        };
      }),
      failed: stored.failed,
      unknownNumber: stored.unknownNumber,
    },
    deadLetters: outbox.deadLetters,
    connectors: connectors.linked,
    unlinkedConnectors: connectors.unlinked,
    voiceStoppedAt: connectors.voiceStoppedAt,
    whatsapp: whatsapp.numbers.map((n) => {
      const quality = messaging?.quality.find((q) => q.entityId === n.entityId);
      return {
        entityId: n.entityId,
        channelId: n.channelId,
        quality: qualityRating(quality?.event ?? null),
        messagingTier: messaging?.limitReported === true ? tierName(messaging.limit) : 'unknown',
        templatesPending: n.pending,
        templatesRejected: n.rejected,
        updatedAt: quality?.at ?? null,
      };
    }),
    whatsappBudget: {
      limit: messaging?.limit ?? 0,
      limitReported: messaging?.limitReported ?? false,
      used: messaging?.used ?? 0,
      refusals: whatsapp.refusals,
      failed: whatsapp.failed,
    },
    jobs: jobs.map((j) => j.health),
    aiSpend,
  });
}

/**
 * The delivery check: runs `platform.probe.run`, remembers it for the page and answers where it
 * stands (usually `waiting`; locally, where the worker runs in this process, `arrived`).
 */
export async function startDeliveryCheck(
  principal: Principal,
  requestId: string,
  options: ExecuteOptions,
  keyValue: KeyValue,
): Promise<DeliveryCheck> {
  const probe = await executeCommand(principal, { requestId }, runDeliveryProbe, {}, options);
  await rememberProbe(keyValue, probe);
  const check = await readDeliveryCheck(keyValue, new Date(), probe);
  if (check === undefined) throw new DomainError('internal', 'the delivery check was not kept');
  return check;
}

/** Where one delivery check stands, for the page while it waits. */
export async function deliveryCheckStatus(
  principal: Principal,
  probe: { probeId: string; requestedAt: string },
  keyValue: KeyValue,
): Promise<DeliveryCheck> {
  assertIntegrationHealth(principal);
  const check = await readDeliveryCheck(keyValue, new Date(), probe);
  if (check === undefined) throw new DomainError('not_found', 'no such delivery check');
  return check;
}

/** The tier a limit is. */
function tierName(
  limit: number,
): 'tier_250' | 'tier_1k' | 'tier_10k' | 'tier_100k' | 'unlimited' | 'unknown' {
  if (limit >= 1_000_000_000) return 'unlimited';
  if (limit >= 100_000) return 'tier_100k';
  if (limit >= 10_000) return 'tier_10k';
  if (limit >= 1_000) return 'tier_1k';
  return limit >= 250 ? 'tier_250' : 'unknown';
}
