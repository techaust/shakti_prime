import type { DeliveredEvent } from '@shakti/contracts';
import { deliveryDeduplicationId, type EventPublisher, type PublishResult } from '@shakti/domain';
import { Client, Receiver } from '@upstash/qstash';
import { logger } from '../log';
import { indexJobOf } from './knowledge/job';
import { sendJobOf } from './messaging/job';
import { labelsJobOf, purchaseOrderSentJobOf, renderJobOf } from './pdf/job';

/** Where QStash calls the publisher; the schedule and every nudge target it. */
export const OUTBOX_PUBLISH_PATH = '/api/v1/workers/outbox/publish';

/** Where QStash reports an event its worker refused for good or still failed after retrying. */
export const OUTBOX_FAILED_PATH = '/api/v1/workers/outbox/failed';

/** Where QStash calls the import worker, once per commit and again while a job has rows left. */
export const IMPORT_COMMIT_PATH = '/api/v1/workers/imports/commit';

/** Where the hourly schedule calls the sweep of abandoned uploads. */
export const FILES_SWEEP_PATH = '/api/v1/workers/files/sweep';

/** Where the nightly schedule calls the lead rescoring worker, and a run hands on the rest. */
export const LEAD_RESCORE_PATH = '/api/v1/workers/crm/rescore';

/** Where the nightly schedule calls the duplicate search, and a run hands on the rest. */
export const DUPLICATE_SCAN_PATH = '/api/v1/workers/crm/duplicates';
/** Where the daily schedule calls the quote expiry worker (docs/03-roadmap-appendix/phase1.md §7.3). */
export const QUOTE_EXPIRE_PATH = '/api/v1/workers/quotes/expire';
/** U2: the daily reorder check (`procurement.reorder.draft`). */
export const PROCUREMENT_REORDER_PATH = '/api/v1/workers/procurement/reorder';
/** Where the hourly schedule calls the e-way bill watch (D2, docs/03-roadmap-appendix/phase3.md §8.1). */
export const EWAY_WATCH_PATH = '/api/v1/workers/inventory/eway-watch';

/** Where the daily schedule calls the reservation scan (H2, docs/03-roadmap-appendix/phase3.md §7.1). */
export const RESERVATION_SCAN_PATH = '/api/v1/workers/reservations/scan';
/** Where the daily schedule calls the payment reminders (FN3, docs/03-roadmap-appendix/phase5.md §7.2). */
export const PAYMENT_REMINDERS_PATH = '/api/v1/workers/finance/reminders';

/** Where the schedule calls the morning look for payments whose day has come, before the reminders. */
export const PAYMENTS_DUE_PATH = '/api/v1/workers/finance/payments-due';

/** J9: where the daily schedule calls the visit reminders (docs/03-roadmap-appendix/phase4.md §8.2). */
export const PROJECT_REMINDERS_PATH = '/api/v1/workers/projects/reminders';

/** AU1: where the nightly schedule calls the demotion check (`agents.autonomy.demote_check`). */
export const AGENT_DEMOTION_PATH = '/api/v1/workers/agents/demotion';
/** AG2: where the daily schedule calls the Project Orchestrator's scan. */
export const ORCHESTRATOR_SCAN_PATH = '/api/v1/workers/agents/orchestrator';

/** AG3: where the morning schedule calls the Chief of Staff's briefing. */
export const CHIEF_BRIEFING_PATH = '/api/v1/workers/agents/briefing';

/** HR3: where the daily schedule calls the incentive close (docs/03-roadmap-appendix/phase5.md §8.3). */
export const INCENTIVE_CLOSE_PATH = '/api/v1/workers/hr/incentives/close';

/** Where the nightly schedule calls the anonymisation of old unqualified leads (BLUEPRINT §7.9). */
export const LEAD_ANONYMISE_PATH = '/api/v1/workers/crm/anonymise';

/** Where QStash calls the render worker with a `PdfRenderJob` (ADR 0009). */
export const PDF_RENDER_PATH = '/api/v1/workers/pdf/render';

/** Where QStash calls the Knowledge Vault's index worker with an `EmbeddingsIndexJob`. */
export const EMBEDDINGS_INDEX_PATH = '/api/v1/workers/embeddings/index';

/** Where QStash calls the messaging worker with a `MessagingSendJob` (docs/06-api.md §6). */
export const MESSAGING_SEND_PATH = '/api/v1/workers/messaging/send';
/** Where QStash calls the notify worker with a `NotifyJob` (docs/03-roadmap-appendix/phase1.md §8.1). */
export const NOTIFY_PATH = '/api/v1/workers/notify';

/** Where the five-minute schedule calls the notification scan, and a run hands on the rest. */
export const NOTIFICATION_SCAN_PATH = '/api/v1/workers/notifications/scan';

/** Where the hourly schedule calls the check of the database's scheduled jobs. */
export const JOBS_CHECK_PATH = '/api/v1/workers/jobs/check';

/** Where QStash calls the webhook worker with a `WebhookProcessJob` (phase 2 design §5.1). */
export const WEBHOOK_PROCESS_PATH = '/api/v1/workers/webhooks/process';

/** Where QStash reports a webhook job it gave up on after its last retry. */
export const WEBHOOK_FAILED_PATH = '/api/v1/workers/webhooks/failed';

/** Where the minute schedule calls the webhook sweep: retention, and waiting rows sent again. */
export const WEBHOOK_SWEEP_PATH = '/api/v1/workers/webhooks/sweep';

/**
 * Event types whose worker has a route and a body of its own (docs/06-api.md §3.6) instead of the
 * event worker route: the publisher sends each such event to its route as the job it stands for,
 * with the same deduplication id and failure callback, so a job QStash gives up on still comes
 * back as the event's dead letter.
 */
export const EVENT_JOB_ROUTES: Readonly<
  Partial<
    Record<DeliveredEvent['type'], { path: string; body: (event: DeliveredEvent) => unknown }>
  >
> = {
  'print.document.requested': {
    path: PDF_RENDER_PATH,
    body: renderJobOf,
  },
  // Q1: a sheet of QR labels, printed by the same render route.
  'print.labels.requested': {
    path: PDF_RENDER_PATH,
    body: labelsJobOf,
  },
  'knowledge.file.index_requested': {
    path: EMBEDDINGS_INDEX_PATH,
    body: indexJobOf,
  },
  'messaging.message.requested': {
    path: MESSAGING_SEND_PATH,
    body: sendJobOf,
  },
  // A notifying event goes to the notify route as itself (`NotifyJob`). `crm.opportunity.assigned`
  // does not: it also starts the Caller Co-pilot's brief, so it goes to its own event route, whose
  // worker sends the notices and then writes the brief.
  'crm.duplicate.found': { path: NOTIFY_PATH, body: (event) => event },
  'crm.enquiry.routed': { path: NOTIFY_PATH, body: (event) => event },
  'sales.order.credit_held': { path: NOTIFY_PATH, body: (event) => event },
  'sales.quote.accepted': { path: NOTIFY_PATH, body: (event) => event },
  'calls.missed.recorded': { path: NOTIFY_PATH, body: (event) => event },
  // p2-fixes (I1 re-check N2).
  'crm.lead.attached': { path: NOTIFY_PATH, body: (event) => event },
  // U2 reorder drafts.
  'procurement.po.drafted': { path: NOTIFY_PATH, body: (event) => event },
  // D2: an e-way bill on the road lapsing or lapsed.
  'inventory.eway.alert': { path: NOTIFY_PATH, body: (event) => event },
  // U2: a purchase order sent is printed by the render route (ADR 0009), and mailed when sent by
  // email, so no other route runs Chromium (review R2).
  'procurement.po.sent': { path: PDF_RENDER_PATH, body: purchaseOrderSentJobOf },
  // FN1: an order's payments the platform could not plan.
  'finance.milestones.plan_failed': { path: NOTIFY_PATH, body: (event) => event },
  // H2: an order's held stock released soon.
  'inventory.reservation.expiring': { path: NOTIFY_PATH, body: (event) => event },
  // J1: a project kept for its cancelled order.
  'projects.project.order_cancelled': { path: NOTIFY_PATH, body: (event) => event },
  // A check-in at a project whose site is not entered.
  'projects.project.site_missing': { path: NOTIFY_PATH, body: (event) => event },
  // J2 customer loans.
  'crm.loan.rejected': { path: NOTIFY_PATH, body: (event) => event },
  // HP1 help feedback.
  'help.feedback.submitted': { path: NOTIFY_PATH, body: (event) => event },
  // A person marked as left who can still sign in.
  'hr.employee.left': { path: NOTIFY_PATH, body: (event) => event },
  // AU1
  'agents.action.executed': { path: NOTIFY_PATH, body: (event) => event },
  // AG2: a late step's notice.
  'projects.sla.alerted': { path: NOTIFY_PATH, body: (event) => event },
  'agents.autonomy.demoted': { path: NOTIFY_PATH, body: (event) => event },
  // AG3
  'agents.briefing.recorded': { path: NOTIFY_PATH, body: (event) => event },
  // J11: a year of a CMC starts soon, or it ends.
  'projects.cmc.reminder_due': { path: NOTIFY_PATH, body: (event) => event },
  // F5: a quality check turned down. `projects.visit.booked`, `projects.visit.cancelled` and
  // `inventory.dispatch.departed` also notify, but each runs its customer's message too, so they
  // stay on their own event routes.
  'projects.qc.rejected': { path: NOTIFY_PATH, body: (event) => event },
  'projects.visit.people_changed': { path: NOTIFY_PATH, body: (event) => event },
  'projects.visit.person_away': { path: NOTIFY_PATH, body: (event) => event },
};

function jobRoute(type: string) {
  return Object.hasOwn(EVENT_JOB_ROUTES, type)
    ? EVENT_JOB_ROUTES[type as DeliveredEvent['type']]
    : undefined;
}

/** A queue call that takes longer than this counts as failed; the next run tries again. */
const QUEUE_TIMEOUT_MS = 5_000;
const NUDGE_TIMEOUT_MS = 1_000;

export interface QStashConfig {
  token: string;
  currentSigningKey: string;
  nextSigningKey: string;
  /** The regional QStash endpoint, when not the default. */
  baseUrl: string | undefined;
  /** The public address of the publisher route, which a signed call must name. */
  publishUrl: string;
}

/** QStash settings when every one of them is set, otherwise nothing (local development and CI). */
export function qstashConfig(env: NodeJS.ProcessEnv = process.env): QStashConfig | undefined {
  const token = env.QSTASH_TOKEN ?? '';
  const currentSigningKey = env.QSTASH_CURRENT_SIGNING_KEY ?? '';
  const nextSigningKey = env.QSTASH_NEXT_SIGNING_KEY ?? '';
  const appUrl = env.BETTER_AUTH_URL ?? '';
  if (token === '' || currentSigningKey === '' || nextSigningKey === '' || appUrl === '') {
    return undefined;
  }
  let publishUrl: string;
  try {
    publishUrl = new URL(OUTBOX_PUBLISH_PATH, appUrl).toString();
  } catch {
    return undefined;
  }
  const regional = env.QSTASH_URL?.trim() ?? '';
  const baseUrl = regional === '' ? undefined : regional;
  return { token, currentSigningKey, nextSigningKey, baseUrl, publishUrl };
}

/**
 * QStash's own address, the one its client defaults to. The client is always given an address:
 * given none, it reads `QSTASH_URL` itself and takes a blank one as its address (#236).
 */
export const QSTASH_DEFAULT_URL = 'https://qstash.upstash.io';

function client(config: QStashConfig): Client {
  // No local dev server and no telemetry; one quick retry, since the outbox retries anyway.
  return new Client({
    token: config.token,
    baseUrl: config.baseUrl ?? QSTASH_DEFAULT_URL,
    retry: { retries: 1, backoff: () => 200 },
    enableTelemetry: false,
    devMode: false,
  });
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(
        Object.assign(new Error(`no answer within ${String(ms)} ms`), { name: 'TimeoutError' }),
      );
    }, ms);
  });
  return Promise.race([work, timeout]).finally(() => {
    clearTimeout(timer);
  });
}

/** The address QStash calls for an event type: the endpoint of its URL group `evt-<type>`. */
export function eventWorkerPath(type: string): string {
  return `/api/v1/workers/outbox/${type}`;
}

/** The queue group that fans one event type out to its workers. */
export function urlGroupFor(type: string): string {
  return `evt-${type}`;
}

/** The queue groups this process has made sure of, each once (its worker endpoint upserted). */
const ensuredGroups = new Set<string>();

/** For tests: forget which queue groups this process has made sure of. */
export function forgetEnsuredUrlGroups(): void {
  ensuredGroups.clear();
}

/**
 * Makes sure the queue group of each type exists with its worker as its endpoint
 * (`<app>/api/v1/workers/outbox/<type>` in `evt-<type>`), before the first event of that type this
 * process sends, so no group is ever made by hand. Adding an endpoint creates the group or leaves
 * an existing one as it is, so a repeat is harmless; each group is asked once per process. A failed
 * call is logged and not remembered: the batch goes ahead, the queue refuses that type's events,
 * and they wait for the next run through the usual backoff, which asks again.
 */
async function ensureUrlGroups(
  qstash: Client,
  config: QStashConfig,
  types: readonly string[],
): Promise<void> {
  for (const type of new Set(types)) {
    const group = urlGroupFor(type);
    if (ensuredGroups.has(group)) continue;
    try {
      await withTimeout(
        qstash.urlGroups.addEndpoints({
          name: group,
          endpoints: [{ name: 'bos', url: workerUrl(config, eventWorkerPath(type)) }],
        }),
        QUEUE_TIMEOUT_MS,
      );
      ensuredGroups.add(group);
    } catch (error) {
      logger.log('warn', 'outbox.url_group_failed', { group, error });
    }
  }
}

/**
 * One answer of the batch call: an accepted message, or the queue's reason for refusing it. An
 * accepted message the queue already held under its deduplication id is `deduplicated`: nothing
 * was sent this time.
 */
function resultOf(id: string, answer: unknown): PublishResult {
  // A queue group answers one entry per endpoint; every entry must carry a message id.
  const parts: unknown[] = Array.isArray(answer) ? answer : [answer];
  const accepted =
    parts.length > 0 &&
    parts.every((p) => typeof p === 'object' && p !== null && 'messageId' in p && !('error' in p));
  if (!accepted) return { id, ok: false, error: 'queue_refused' };
  const deduplicated = parts.some(
    (p) => typeof p === 'object' && p !== null && 'deduplicated' in p && p.deduplicated === true,
  );
  return deduplicated ? { id, ok: true, deduplicated: true } : { id, ok: true };
}

/**
 * Sends a run's events in one batch call, each to its type's queue group (made sure of first), or
 * to its own route as a job (`EVENT_JOB_ROUTES`), with its delivery generation's deduplication id
 * (`deliveryDeduplicationId`: the event id, then `<id>:<n>` after the nth Send again) so a retried
 * run never delivers an event twice within QStash's window while a replay is delivered again, and
 * the failure callback, through which an event its worker refuses for good or still fails after
 * QStash's retries comes back as a dead letter (`OUTBOX_FAILED_PATH`).
 */
export function qstashEventPublisher(config: QStashConfig): EventPublisher {
  const qstash = client(config);
  return {
    async publish(events: readonly DeliveredEvent[], generations?: ReadonlyMap<string, number>) {
      if (events.length === 0) return [];
      await ensureUrlGroups(
        qstash,
        config,
        events.filter((e) => jobRoute(e.type) === undefined).map((e) => e.type),
      );
      const answers: unknown[] = await withTimeout(
        qstash.batchJSON(
          events.map((event) => {
            const route = jobRoute(event.type);
            return {
              ...(route === undefined
                ? { urlGroup: urlGroupFor(event.type), body: event }
                : { url: workerUrl(config, route.path), body: route.body(event) }),
              deduplicationId: deliveryDeduplicationId(event.id, generations?.get(event.id)),
              failureCallback: workerUrl(config, OUTBOX_FAILED_PATH),
            };
          }),
        ),
        QUEUE_TIMEOUT_MS,
      );
      return events.map((event, i) => resultOf(event.id, answers[i]));
    },
  };
}

/**
 * Whether QStash made this call for a schedule: it names the schedule in `Upstash-Schedule-Id`,
 * which a nudge and a run handing on the rest do not carry. Only such a call checks in to the
 * schedule's Sentry monitor, so a deleted schedule shows as missed runs however many nudges
 * still arrive (review L4).
 */
export function fromSchedule(headers: Headers): boolean {
  const id = headers.get('upstash-schedule-id');
  return id !== null && id !== '';
}

/** Asks QStash to run the publisher now instead of at the next scheduled minute. */
export async function nudgeViaQStash(config: QStashConfig): Promise<void> {
  await withTimeout(
    client(config).publishJSON({ url: config.publishUrl, body: {}, retries: 1 }),
    NUDGE_TIMEOUT_MS,
  );
}

/** The public address of another worker route, on the same host as the publisher. */
export function workerUrl(config: QStashConfig, path: string): string {
  return new URL(path, config.publishUrl).toString();
}

/**
 * How often QStash calls the import worker again after a failure. The call that carries
 * `Upstash-Retried` equal to this is the last: if it fails too, the job is failed rather than
 * left committing (`imports.job.fail`).
 */
export const IMPORT_COMMIT_RETRIES = 3;

/**
 * Asks QStash to call the import worker for a job; QStash retries it if the worker fails, and
 * sends a message with a `deduplicationId` it has already taken only once.
 */
export async function publishImportCommit(
  config: QStashConfig,
  body: unknown,
  deduplicationId: string,
): Promise<void> {
  await withTimeout(
    client(config).publishJSON({
      url: workerUrl(config, IMPORT_COMMIT_PATH),
      body,
      retries: IMPORT_COMMIT_RETRIES,
      deduplicationId,
    }),
    QUEUE_TIMEOUT_MS,
  );
}

/**
 * How often QStash calls the webhook worker again after a failure; the failure callback then
 * fails the row (`handler_failed`) so Integration Health lists it for Process again.
 */
export const WEBHOOK_PROCESS_RETRIES = 3;

/** A publish from a webhook route waits at most this long: the route answers within 2 seconds. */
const WEBHOOK_PUBLISH_TIMEOUT_MS = 800;

/**
 * Asks QStash to process one stored delivery (`WebhookProcessJob`), retried if the worker fails,
 * with the failure callback, and sent once for a `deduplicationId` already taken: the row's id
 * when the route publishes it, the id with the attempt it is on when the sweep or Process again
 * publishes it once more.
 */
export async function publishWebhookJob(
  config: QStashConfig,
  inboxId: string,
  deduplicationId: string,
  timeoutMs: number = WEBHOOK_PUBLISH_TIMEOUT_MS,
): Promise<void> {
  await withTimeout(
    client(config).publishJSON({
      url: workerUrl(config, WEBHOOK_PROCESS_PATH),
      body: { inboxId },
      retries: WEBHOOK_PROCESS_RETRIES,
      deduplicationId,
      failureCallback: workerUrl(config, WEBHOOK_FAILED_PATH),
    }),
    timeoutMs,
  );
}

/**
 * Publishes many webhook jobs in one batch call (the sweep), each as `publishWebhookJob` would,
 * within `timeoutMs`; answers, in order, whether QStash took each.
 */
export async function publishWebhookJobs(
  config: QStashConfig,
  jobs: readonly { inboxId: string; deduplicationId: string }[],
  timeoutMs: number,
): Promise<boolean[]> {
  if (jobs.length === 0) return [];
  const answers: unknown[] = await withTimeout(
    client(config).batchJSON(
      jobs.map((job) => ({
        url: workerUrl(config, WEBHOOK_PROCESS_PATH),
        body: { inboxId: job.inboxId },
        retries: WEBHOOK_PROCESS_RETRIES,
        deduplicationId: job.deduplicationId,
        failureCallback: workerUrl(config, WEBHOOK_FAILED_PATH),
      })),
    ),
    timeoutMs,
  );
  return jobs.map((job, i) => resultOf(job.inboxId, answers[i]).ok);
}

/**
 * Asks QStash to call a nightly worker (`path`: the lead rescoring, the duplicate search) with
 * the rest of a run; retried if the worker fails, and sent once for a `deduplicationId` already
 * taken.
 */
export async function publishWorkerRun(
  config: QStashConfig,
  path: string,
  body: unknown,
  deduplicationId: string,
): Promise<void> {
  await withTimeout(
    client(config).publishJSON({
      url: workerUrl(config, path),
      body,
      retries: 3,
      deduplicationId,
    }),
    QUEUE_TIMEOUT_MS,
  );
}

/**
 * True when the call carries a valid QStash signature, made with the current or the next signing
 * key, for this route (the publisher unless another is named) and this exact body.
 */
export async function verifyQStashSignature(
  config: QStashConfig,
  signature: string | null,
  body: string,
  url: string = config.publishUrl,
): Promise<boolean> {
  if (signature === null || signature === '') return false;
  const receiver = new Receiver({
    currentSigningKey: config.currentSigningKey,
    nextSigningKey: config.nextSigningKey,
    devMode: false,
  });
  try {
    return await receiver.verify({ signature, body, url, clockTolerance: 5 });
  } catch {
    return false;
  }
}
