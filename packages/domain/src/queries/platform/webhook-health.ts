import {
  FAILED_WEBHOOKS_SHOWN,
  FailedWebhook,
  ReachedNobodyWebhook,
  WebhookFailures,
  WebhookProviderSchema,
  type FailedWebhook as Failed,
  type WebhookProviderHealth,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { z } from 'zod';

const Instant = z.string().transform((value) => new Date(value).toISOString());

/** What `app.webhook_health()` answers; its times are Postgres JSON, read back as ISO 8601. */
const Answer = z.object({
  providers: z.array(
    z.object({
      provider: WebhookProviderSchema,
      received24h: z.number(),
      processed24h: z.number(),
      failed24h: z.number(),
      waiting: z.number(),
      oldestWaitingAt: Instant.nullable(),
      lastReceivedAt: Instant.nullable(),
      lastProcessedAt: Instant.nullable(),
      forms: z.number().nullable(),
      failures: z.array(
        z
          .object({
            cause: z.string(),
            count: z.number(),
            oldestAt: Instant,
            again: z.array(z.string()),
          })
          .transform((f) => WebhookFailures.parse(f)),
      ),
    }),
  ),
  failed: z.object({
    total: z.number(),
    items: z.array(
      z.object({
        inboxId: z.string(),
        provider: WebhookProviderSchema,
        errorCode: z.string(),
        attempts: z.number(),
        receivedAt: Instant,
        failedAt: Instant,
        canProcessAgain: z.boolean(),
      }),
    ),
  }),
  reachedNobody: z.object({
    total: z.number(),
    items: z.array(
      z.object({
        inboxId: z.string(),
        provider: WebhookProviderSchema,
        cause: z.string(),
        receivedAt: Instant,
        messages: z.number(),
      }),
    ),
  }),
});

/** The stored part of Integration Health › Webhooks: all but what the server and the store know. */
export interface StoredWebhookHealth {
  providers: Omit<
    WebhookProviderHealth,
    'refused24h' | 'turnedAwayLately' | 'refusedAt' | 'configured'
  >[];
  failed: { total: number; items: Failed[] };
  reachedNobody: { total: number; items: ReachedNobodyWebhook[] };
}

/**
 * Integration Health › Webhooks (docs/03-roadmap-appendix/phase2.md §5.1): per provider the last
 * day's deliveries received, processed and failed, those waiting and the oldest, when one last
 * arrived and was last handled, the lead forms connected, every failure by its cause, the failed
 * rows newest first, and the messages and calls that reached nobody here. No request role reads `webhook_inbox`, so this goes through the definer
 * `app.webhook_health()`, which checks `admin.integrations.write:all` itself and answers ids,
 * times, attempts, codes and whether this request may process the row again, never a payload. The deliveries refused at their check were never
 * stored; the web app adds their counts from the key-value store.
 */
export async function readWebhookHealth(context: RequestContext): Promise<StoredWebhookHealth> {
  const rows = (await context.tx.execute(
    sql`select app.webhook_health(${FAILED_WEBHOOKS_SHOWN}::integer) as health`,
  )) as unknown as { health: unknown }[];
  const answer = Answer.parse(rows[0]?.health);
  return {
    providers: answer.providers,
    failed: {
      total: answer.failed.total,
      items: answer.failed.items.map((item) => FailedWebhook.parse(item)),
    },
    reachedNobody: {
      total: answer.reachedNobody.total,
      items: answer.reachedNobody.items.map((item) => ReachedNobodyWebhook.parse(item)),
    },
  };
}
