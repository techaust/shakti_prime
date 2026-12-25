import { after } from 'next/server';
import { logger } from '../log';
import { publishWebhookJobs, qstashConfig, type QStashConfig } from '../workers/qstash';
import { processWebhook } from '../workers/webhooks/process';

export interface ReadWaitingDeps {
  qstash: () => QStashConfig | undefined;
  publish: typeof publishWebhookJobs;
  later: (task: () => Promise<unknown>) => void;
  process: typeof processWebhook;
  now: () => number;
}

function afterTheAnswer(task: () => Promise<unknown>): void {
  try {
    after(task);
  } catch {
    void task();
  }
}

const DEFAULTS: ReadWaitingDeps = {
  qstash: () => qstashConfig(),
  publish: publishWebhookJobs,
  later: afterTheAnswer,
  process: processWebhook,
  now: () => Date.now(),
};

/** How long the person who connected a form waits for its leads, and how many are read at a time. */
export const READ_WAITING_BUDGET_MS = 8_000;
const AT_A_TIME = 5;
const PUBLISH_TIMEOUT_MS = 3_000;

/**
 * Reads the messages `crm.source.set` put back for a form, while the person waits, so the page can
 * say how many came in: a few at a time, oldest first, until all are read or the time is up. Each is
 * leased by `processWebhook()`, so a second press, a repeated one and the sweep never read one twice.
 * What the time did not reach goes to the queue, or, with none, is read in this process after the
 * answer; and a message whose reading or publishing fails here still waits, and the sweep takes it.
 */
export async function readWaiting(
  inboxIds: readonly string[],
  requestId: string,
  deps: Partial<ReadWaitingDeps> = {},
): Promise<void> {
  const d: ReadWaitingDeps = { ...DEFAULTS, ...deps };
  const deadline = d.now() + READ_WAITING_BUDGET_MS;
  const left = [...inboxIds];
  const read = async (inboxId: string) => {
    try {
      await d.process(inboxId, { requestId });
    } catch (error) {
      logger.log('error', 'webhooks.process_failed', { requestId, inboxId, error });
    }
  };
  const readers = Array.from({ length: AT_A_TIME }, async () => {
    while (d.now() < deadline) {
      const next = left.shift();
      if (next === undefined) return;
      await read(next);
    }
  });
  let timer: NodeJS.Timeout | undefined;
  const all = Promise.all(readers);
  await Promise.race([
    all,
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, READ_WAITING_BUDGET_MS);
    }),
  ]);
  clearTimeout(timer);
  const rest = left.splice(0);
  // What is being read as the time runs out is read to its end.
  d.later(() => all);
  if (rest.length === 0) return;
  const config = d.qstash();
  if (config === undefined) {
    d.later(async () => {
      for (const inboxId of rest) await read(inboxId);
    });
    return;
  }
  try {
    await d.publish(
      config,
      rest.map((inboxId) => ({ inboxId, deduplicationId: `${inboxId}:w:${requestId}` })),
      PUBLISH_TIMEOUT_MS,
    );
  } catch (error) {
    logger.log('warn', 'webhooks.publish_failed', { requestId, waiting: rest.length, error });
  }
}
