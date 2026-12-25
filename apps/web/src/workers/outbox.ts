import {
  DomainError,
  PublisherRun,
  type DeliveredEvent,
  type OutboxPublishResponse,
} from '@shakti/contracts';
import {
  runOutboxPublisher,
  type EventPublisher,
  type KeyValue,
  type PublishResult,
} from '@shakti/domain';
import { checkOutboxReady as checkOutboxLag, claimOutbox } from '@shakti/db/outbox';
import { defaultAuthDeps, hostedRuntime } from '../auth/deps';
import { logger } from '../log';
import { sentryAlertSink, type AlertSink } from '../observability/alerts';
import { deliverEvent } from './events/deliver';
import { nudgeViaQStash, qstashConfig, qstashEventPublisher } from './qstash';

/** A due event waiting longer than this means no publisher is running. */
const OUTBOX_MAX_DUE_SECONDS = 300;

/**
 * How long one call of the publisher route keeps claiming while each claim comes back full. A
 * claim calls the queue once (5 seconds at most) and records in two short transactions, so the
 * last one started inside this budget ends well within the route's 60 seconds and the rows'
 * two-minute lease.
 */
export const OUTBOX_RUN_BUDGET_MS = 30_000;

/**
 * How long a nudge keeps claiming where no queue is configured (local development, CI and the
 * journeys), where no minute schedule follows it, so a nudge is the only thing that drains the
 * outbox. On a developer's machine the dev server shares its database with the suites, which
 * leave thousands of events pending; without the loop each later change's events would wait one
 * nudge per hundred ahead of them, and an event a worker writes would wait for the next change.
 * Long enough to work through such a backlog, short enough that the action waiting on it answers
 * promptly; a claim that finds nothing ends it at once.
 */
export const LOCAL_NUDGE_BUDGET_MS = 10_000;

/** Runs in a row that deliver nothing before the owner is told (docs/03-roadmap-appendix/phase1.md §5.2). */
export const FAILING_RUNS_ALERT = 3;
/** Ids an alert names at most; the count gives the rest. */
export const ALERT_IDS = 20;

const LAST_RUN_KEY = 'outbox:last_run';
const FAILING_RUNS_KEY = 'outbox:failing_runs';
const DAY_SECONDS = 24 * 60 * 60;

/**
 * Readiness of the outbox: down only when a due event has waited more than five minutes since it
 * became due, which means the publisher is not running. Events waiting out their backoff and dead
 * letters are logged with their counts instead; a queue outage alone never marks the app unready.
 */
export function checkOutboxReady(): Promise<'ok' | 'down'> {
  return checkOutboxLag(OUTBOX_MAX_DUE_SECONDS, 3_000, (lag) => {
    if (lag.retrying === 0 && lag.deadLettered === 0) return;
    logger.log(lag.deadLettered > 0 ? 'warn' : 'info', 'outbox.backlog', {
      retrying: lag.retrying,
      deadLettered: lag.deadLettered,
      inFlight: lag.inFlight,
      oldestPendingSeconds: lag.oldestPendingSeconds,
    });
  });
}

/** When an in-process publisher stops starting workers: a moment on `now`'s clock, in ms. */
export interface InProcessDeadline {
  at: number;
  now?: () => number;
}

/**
 * Used where no queue is configured (local development and CI): each subscribed event goes to its
 * worker in this process, through the same checks and handler as the worker route
 * (`deliverEvent`). A worker's failure is the event's failure, retried after its backoff and
 * dead-lettered after its last attempt, as a refusal by the queue would be.
 *
 * With a `deadline`, the events of a claim still waiting once it has passed are answered
 * `notTried` and go back unchanged for the next run, so a nudge never holds the request that
 * caused it much past its budget, however slow the claim's workers are. The first event of each
 * call is always delivered, so every run moves the outbox on.
 */
export function inProcessEventPublisher(
  keyValue: KeyValue,
  requestId?: string,
  deadline?: InProcessDeadline,
): EventPublisher {
  const clock = deadline?.now ?? Date.now;
  return {
    async publish(events: readonly DeliveredEvent[]) {
      const results: PublishResult[] = [];
      for (const event of events) {
        if (deadline !== undefined && results.length > 0 && clock() >= deadline.at) {
          results.push({ id: event.id, ok: false, notTried: true });
          continue;
        }
        try {
          await deliverEvent(event, { keyValue, requestId: requestId ?? event.id });
          results.push({ id: event.id, ok: true });
        } catch (error) {
          const code = error instanceof DomainError ? error.code : 'internal';
          logger.log('warn', 'outbox.worker_failed', {
            requestId,
            eventId: event.id,
            type: event.type,
            errorCode: code,
            error,
          });
          results.push({ id: event.id, ok: false, error: code });
        }
      }
      return results;
    },
  };
}

export interface PublishOutboxOptions {
  publisher?: EventPublisher;
  requestId?: string;
  /** Claim again while claims come back full, for this long (`OUTBOX_RUN_BUDGET_MS`); once if left out. */
  budgetMs?: number;
  /** Where the counters and the last run are kept; the app's shared store by default. */
  keyValue?: KeyValue;
  /** Where the outbox alerts go; Sentry by default. */
  alerts?: AlertSink;
  now?: () => Date;
}

/**
 * One publisher run against QStash when configured, and its counts in the log; the events the
 * claim dead-lettered because their runs kept dying get a warning line of their own, by id.
 *
 * The run's counts are kept for Integration Health (`outbox:last_run`, a day). The owner is told
 * through Sentry, with counts and ids only, when a run dead-letters any event
 * (`outbox.dead_lettered`) and when a third run in a row fails to deliver anything it tried
 * (`outbox.publisher_failing`); a run that delivers resets that count, and a run with nothing to
 * send leaves it as it was.
 */
export async function publishOutbox(
  options: PublishOutboxOptions = {},
): Promise<OutboxPublishResponse> {
  const { requestId } = options;
  const keyValue = options.keyValue ?? defaultAuthDeps().keyValue;
  const alerts = options.alerts ?? sentryAlertSink;
  const now = options.now ?? (() => new Date());
  const publisher =
    options.publisher ??
    defaultPublisher(
      keyValue,
      requestId,
      options.budgetMs === undefined ? undefined : Date.now() + options.budgetMs,
    );
  const deadIds: string[] = [];
  // Awaited, so the alert is sent before the route answers and the function may be frozen.
  const reportDead = async () => {
    if (deadIds.length === 0) return;
    await alerts.report('outbox.dead_lettered', {
      count: deadIds.length,
      ids: deadIds.slice(0, ALERT_IDS),
    });
  };
  let counts: OutboxPublishResponse;
  try {
    counts = await runOutboxPublisher({
      claim: claimOutbox,
      publisher,
      logger,
      requestId,
      ...(options.budgetMs === undefined ? {} : { budgetMs: options.budgetMs }),
      onDeadLettered: (ids) => {
        deadIds.push(...ids);
      },
    });
  } catch (error) {
    // The events the claim dead-lettered stay dead-lettered whatever failed afterwards.
    await reportDead();
    await countFailingRun(keyValue, alerts, { requestId, failed: 0 });
    throw error;
  }
  if (counts.claimed > 0 || counts.deadLettered > 0) {
    logger.log('info', 'outbox.publish', { requestId, ...counts });
  }
  await reportDead();
  await keep('outbox.last_run_not_kept', requestId, () =>
    keyValue.set(
      LAST_RUN_KEY,
      JSON.stringify(PublisherRun.parse({ at: now().toISOString(), ...counts })),
      DAY_SECONDS,
    ),
  );
  if (counts.published > 0) {
    await keep('outbox.failing_runs_not_kept', requestId, () => keyValue.del(FAILING_RUNS_KEY));
  } else if (counts.failed > 0) {
    await countFailingRun(keyValue, alerts, { requestId, failed: counts.failed });
  }
  return counts;
}

/** A store failure never fails the run: its outcomes are recorded in the database already. */
async function keep(
  event: string,
  requestId: string | undefined,
  work: () => Promise<unknown>,
): Promise<void> {
  try {
    await work();
  } catch (error) {
    logger.log('warn', event, { requestId, error });
  }
}

async function countFailingRun(
  keyValue: KeyValue,
  alerts: AlertSink,
  run: { requestId: string | undefined; failed: number },
): Promise<void> {
  let runs = 0;
  await keep('outbox.failing_runs_not_kept', run.requestId, async () => {
    runs = await keyValue.incr(FAILING_RUNS_KEY, DAY_SECONDS);
  });
  // Once per streak: the count keeps rising until a run delivers, and only the third run reports.
  if (runs === FAILING_RUNS_ALERT) {
    await alerts.report('outbox.publisher_failing', { runs, failed: run.failed });
  }
}

/** The last publisher run's counts, for Integration Health; undefined when none is kept. */
export async function lastPublisherRun(keyValue: KeyValue): Promise<PublisherRun | undefined> {
  const text = await keyValue.get(LAST_RUN_KEY);
  if (text === null) return undefined;
  try {
    const parsed = PublisherRun.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/**
 * QStash when configured; otherwise this process, which stops starting workers at `deadline` (the
 * run's budget), since here the workers' time is the run's time.
 */
function defaultPublisher(
  keyValue: KeyValue,
  requestId: string | undefined,
  deadline: number | undefined,
): EventPublisher {
  const config = qstashConfig();
  if (config !== undefined) return qstashEventPublisher(config);
  return inProcessEventPublisher(
    keyValue,
    requestId,
    deadline === undefined ? undefined : { at: deadline },
  );
}

/**
 * After a command commits with events (`executeCommand`'s `onCommitted`): hosted, QStash is
 * asked to run the publisher at once; locally, with no queue, the runs happen in this process
 * and deliver subscribed events to their workers here. No schedule follows them, so they go on
 * until a claim finds nothing: an event a worker writes goes out too, as the minute schedule would
 * send it. They stop, inside a claim if need be, once `LOCAL_NUDGE_BUDGET_MS` is spent, so no
 * request carries more than that budget of delivery (one worker's run past it at most), whatever
 * the workers write or fail. Hosted, the minute schedule
 * catches anything a lost nudge leaves behind.
 */
export async function nudgeOutbox(): Promise<void> {
  const config = qstashConfig();
  if (config !== undefined) {
    await nudgeViaQStash(config);
    return;
  }
  if (hostedRuntime()) return;
  const end = Date.now() + LOCAL_NUDGE_BUDGET_MS;
  for (let left = LOCAL_NUDGE_BUDGET_MS; left > 0; left = end - Date.now()) {
    const { claimed } = await publishOutbox({ budgetMs: left });
    if (claimed === 0) return;
  }
}
