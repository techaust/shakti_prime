import { z } from 'zod';
import { MoneySchema } from '../catalogue/enums';
import { EntityIdSchema, IdSchema } from '../ids';
import { CursorSchema, PageLimitSchema, SemverSchema } from './common';
import {
  TallyCompanyProblemSchema,
  TallyCompanySchema,
  TallyUpdateProblemSchema,
} from './connector';
import { MessagingRefusalSchema } from './messaging';
import { VoiceSpend } from '../voice-spend';
import { AgentNameSchema } from './worker-jobs';

/**
 * The Integration Health page (docs/06-api.md §3.7; docs/01-blueprint.md §8.8, §10;
 * docs/03-roadmap-appendix/backend-weeks-3-5.md §4.4, docs/03-roadmap-appendix/phase1.md §5.2). Both routes need a session
 * holding `admin.integrations.write`. The page shows counts, times, ids and error codes; it never
 * shows a provider payload, a message body or an error that is not a code.
 */

const Count = z.number().int().min(0);
const Instant = z.iso.datetime();

/**
 * Providers whose deliveries land in `webhook_inbox` (docs/06-api.md §3.4,
 * docs/03-roadmap-appendix/phase2.md §5.1), one per webhook route: the two Exotel callbacks are
 * authenticated differently, so each is a provider of its own.
 */
export const WEBHOOK_PROVIDERS = [
  'meta_whatsapp',
  'meta_leadgen',
  'google_leadform',
  'exotel_status',
  'exotel_incoming',
  'livekit',
] as const;
export const WebhookProviderSchema = z.enum(WEBHOOK_PROVIDERS);
export type WebhookProvider = z.infer<typeof WebhookProviderSchema>;

/**
 * Why a stored delivery was not processed, or how it ended without a handler: `payload_unreadable`
 * (its contract refused it; never retried), `no_handler` (no slice has registered a handler for
 * its provider yet; the row counts as processed), `handler_failed` (the last retry failed), or a
 * handler's own code. One word of lower-case letters, digits and `_`, so no text reaches a page.
 */
export const WebhookErrorCodeSchema = z.string().regex(/^[a-z][a-z0-9_]{0,63}$/);
export type WebhookErrorCode = z.infer<typeof WebhookErrorCodeSchema>;

/** How long what was lost is told on the first page: a Saturday's loss is seen on Monday. */
export const LOST_FOR_DAYS = 3;

/**
 * Every code a handled delivery is noted with, and what "Is everything working?" makes of it
 * (`app.webhook_health()`): `reached` a company, so it shows that the connection works; `nothing`
 * is shown by it, neither that it works nor that anything was lost; or why nobody here saw it. A
 * handler names no other (`WebhookHandled`), and `webhooks.test.ts` tries each on the database.
 */
export const WEBHOOK_NOTES = {
  /** A provider's own trial of a lead form. */
  test_lead: 'reached',
  /** A call that another company of ours has recorded already. */
  call_of_other_company: 'reached',
  /** The caller hid the number, so nobody can call back: listed, and asks nothing of anybody. */
  caller_number_unreadable: 'caller_hidden',
  whatsapp_number_unknown: 'number_unknown',
  call_number_unknown: 'number_unknown',
  call_number_shared: 'number_shared',
  call_unreadable: 'call_unreadable',
  no_handler: 'nothing',
  /** How a call went, of a call that is not one of ours. */
  call_report_unmatched: 'nothing',
  /** How a talk went, of a talk that is not one of ours. */
  voice_session_unknown: 'nothing',
} as const satisfies Record<string, 'reached' | 'nothing' | ReachedNobodyCause>;
export type WebhookNote = keyof typeof WEBHOOK_NOTES;

/** Why messages or calls that came in reached nobody here. */
export const REACHED_NOBODY_CAUSES = [
  'number_unknown',
  'number_shared',
  'call_unreadable',
  'caller_hidden',
] as const;
export const ReachedNobodyCauseSchema = z.enum(REACHED_NOBODY_CAUSES);
export type ReachedNobodyCause = z.infer<typeof ReachedNobodyCauseSchema>;

/**
 * What holds a failed delivery up, from its code: `form_not_connected` (no company has connected its
 * lead form), `form_not_matched` (its questions are not matched), `page_access` (Facebook turned the
 * page's access down, or none is kept), or `other`, which Process again may mend by itself. Three
 * are of messages and calls that did not fail and still reached nobody, in the last `LOST_FOR_DAYS`
 * days, and that nothing brings back: to a number no company has here (`number_unknown`), to one
 * that two companies have (`number_shared`), and calls that do not say what was called
 * (`call_unreadable`).
 */
export const WEBHOOK_FAILURE_CAUSES = [
  'form_not_connected',
  'form_not_matched',
  'page_access',
  'number_unknown',
  'number_shared',
  'call_unreadable',
  'other',
] as const;
export const WebhookFailureCauseSchema = z.enum(WEBHOOK_FAILURE_CAUSES);
export type WebhookFailureCause = z.infer<typeof WebhookFailureCauseSchema>;

/**
 * The codes a delivery is set aside with for good, and the cause each counts under. Any other code
 * counts as `other`, so a delivery set aside always asks for a person.
 */
export const WEBHOOK_SET_ASIDE = {
  payload_unreadable: 'other',
  handler_failed: 'other',
  too_many_attempts: 'other',
  form_unmapped: 'form_not_connected',
  form_map_incomplete: 'form_not_matched',
  page_token_missing: 'page_access',
  page_token_refused: 'page_access',
  lead_unreadable: 'other',
  lead_fetch_refused: 'other',
} as const satisfies Record<string, WebhookFailureCause>;
export type WebhookSetAside = keyof typeof WEBHOOK_SET_ASIDE;

/** How many of a cause's failed rows an answer names for Process again, newest first. */
export const FAILED_WEBHOOKS_AGAIN = 50;

/** Every failed delivery of one provider and one cause, whatever its age; what reached nobody, of the last days. */
export const WebhookFailures = z
  .object({
    cause: WebhookFailureCauseSchema,
    /** The leads in them for a lead form's own causes, the messages for the others. */
    count: Count,
    oldestAt: Instant,
    /** The newest that this request may put back (`FailedWebhook.canProcessAgain`'s rule). */
    again: z.array(IdSchema).max(FAILED_WEBHOOKS_AGAIN),
  })
  .strict();
export type WebhookFailures = z.infer<typeof WebhookFailures>;

/** How many of a provider's last refusals are kept with their times. */
export const REFUSALS_KEPT = 3;

/**
 * One provider's deliveries over the last 24 hours (`app.webhook_health()` and, for `refused24h` and
 * `turnedAwayLately`, the key-value store's hourly counts of deliveries that failed their check and were never
 * stored), and what still waits: `waiting` rows are neither processed nor failed. With what shows
 * whether it works at all: whether this server holds what its check needs, when a delivery last
 * arrived and was last handled, when the last ones were refused, and every failure by its cause.
 */
export const WebhookProviderHealth = z
  .object({
    provider: WebhookProviderSchema,
    received24h: Count,
    processed24h: Count,
    failed24h: Count,
    refused24h: Count,
    waiting: Count,
    oldestWaitingAt: Instant.nullable(),
    /** The server holds this provider's secrets; without them its route turns everything away. */
    configured: z.boolean(),
    lastReceivedAt: Instant.nullable(),
    /** The last one a handler took; one that no handler or no company wanted is not one. */
    lastProcessedAt: Instant.nullable(),
    /**
     * Those turned away in the last `LOST_FOR_DAYS` days that may be missing here: they carried a
     * secret or signature that is not ours, or came from a system that sends once and could not be
     * kept. One that carried no secret, as any stranger's post to a public address does, is not
     * counted here.
     */
    turnedAwayLately: Count,
    /** The last refusals over a wrong secret in the past 30 days, newest first (from the store). */
    refusedAt: z.array(Instant).max(REFUSALS_KEPT),
    /** How many lead forms are connected; null for a provider that has none. */
    forms: Count.nullable(),
    failures: z.array(WebhookFailures).max(WEBHOOK_FAILURE_CAUSES.length),
  })
  .strict();
export type WebhookProviderHealth = z.infer<typeof WebhookProviderHealth>;

/**
 * A stored delivery that failed, for Process again; ids, times and its code only, and whether this
 * request may put it back: it acts for every active company, or for the one the delivery is filed
 * under (ADR 0016).
 */
export const FailedWebhook = z
  .object({
    inboxId: IdSchema,
    provider: WebhookProviderSchema,
    errorCode: WebhookErrorCodeSchema,
    attempts: Count,
    receivedAt: Instant,
    failedAt: Instant,
    canProcessAgain: z.boolean(),
  })
  .strict();
export type FailedWebhook = z.infer<typeof FailedWebhook>;

/** How many failed rows the page lists, newest first. */
export const FAILED_WEBHOOKS_SHOWN = 50;

/**
 * A delivery whose messages, or whose call, reached nobody here: from which system, why, when it
 * came and how many it holds. Listed while its payload is kept, 30 days.
 */
export const ReachedNobodyWebhook = z
  .object({
    inboxId: IdSchema,
    provider: WebhookProviderSchema,
    cause: ReachedNobodyCauseSchema,
    receivedAt: Instant,
    messages: Count,
  })
  .strict();
export type ReachedNobodyWebhook = z.infer<typeof ReachedNobodyWebhook>;

/** Integration Health › Webhooks: every provider, then the failed rows newest first. */
export const WebhookHealth = z
  .object({
    providers: z.array(WebhookProviderHealth),
    failed: z
      .object({
        total: Count,
        items: z.array(FailedWebhook).max(FAILED_WEBHOOKS_SHOWN),
      })
      .strict(),
    /** The messages and calls that reached nobody: how many, and the newest deliveries of them. */
    reachedNobody: z
      .object({
        total: Count,
        items: z.array(ReachedNobodyWebhook).max(FAILED_WEBHOOKS_SHOWN),
      })
      .strict(),
  })
  .strict();
export type WebhookHealth = z.infer<typeof WebhookHealth>;

/**
 * Why the last attempt of an outbox event failed, as the publisher records it: a short code such
 * as `queue_refused`, `no_outcome`, `not_in_catalogue`, `TimeoutError` or a worker's error code.
 * A stored error that is not one word of letters, digits, `_` and `.` answers `other`, so no text
 * reaches the page.
 */
export const OutboxErrorCodeSchema = z.string().regex(/^[A-Za-z][A-Za-z0-9_.]{0,63}$/);
export type OutboxErrorCode = z.infer<typeof OutboxErrorCodeSchema>;

/**
 * An outbox event the publisher gave up on after ten attempts (`outbox_events.dead_lettered_at`).
 * `type` is a plain string, because a row that no longer fits the event catalogue is dead-lettered
 * as well.
 */
export const DeadLetteredEvent = z
  .object({
    eventId: IdSchema,
    type: z.string().min(1).max(120),
    entityId: EntityIdSchema,
    aggregateType: z.string().min(1).max(64),
    aggregateId: z.string().min(1).max(64),
    attempts: Count,
    errorCode: OutboxErrorCodeSchema.nullable(),
    createdAt: Instant,
    deadLetteredAt: Instant,
  })
  .strict();
export type DeadLetteredEvent = z.infer<typeof DeadLetteredEvent>;

/**
 * One Tally company a connector serves, with the connector's last heartbeat (TC2,
 * docs/03-roadmap-appendix/phase5.md §6.3): `health` from `connectorHealth()` (`late` after two
 * missed heartbeats, `silent` after 30 minutes, BLUEPRINT §8.8), the lag between Tally's own last
 * AlterID and the BOS's cursor, and the outbox rows the connector set aside.
 */
export const ConnectorHealth = z
  .object({
    connectorId: z.uuid(),
    name: z.string(),
    entityId: EntityIdSchema,
    company: TallyCompanySchema,
    connectorVersion: z.string().nullable(),
    /** TC4: the latest release published, null before the first. */
    latestVersion: SemverSchema.nullable(),
    /** TC4: the connector runs a version older than the latest release. */
    updateAvailable: z.boolean(),
    /** TC4: the connector's last self-update that failed, as its heartbeat reports it. */
    updateFailed: z
      .object({ version: SemverSchema, problem: TallyUpdateProblemSchema, reportedAt: Instant })
      .strict()
      .nullable(),
    lastHeartbeatAt: Instant.nullable(),
    /** When the company's cursor last moved: its last batch. */
    lastBatchAt: Instant.nullable(),
    queueDepth: Count,
    heldRows: Count,
    health: z.enum(['ok', 'late', 'silent', 'never_seen']),
    silent: z.boolean(),
    reachable: z.boolean().nullable(),
    /** Since when Tally is closed on the computer, while `reachable` is false. */
    unreachableSince: Instant.nullable(),
    /** Tally's last AlterID less the BOS's cursor; null until the heartbeat reports Tally's. */
    lag: Count.nullable(),
    problem: TallyCompanyProblemSchema.nullable(),
  })
  .strict();
export type ConnectorHealth = z.infer<typeof ConnectorHealth>;

/**
 * A live connector that is linked to no company yet, so it reads nothing. Named only to a request
 * for every company: a narrower one does not see what a connector is linked to elsewhere.
 */
export const UnlinkedConnector = ConnectorHealth.pick({
  connectorId: true,
  name: true,
  lastHeartbeatAt: true,
  health: true,
}).strict();
export type UnlinkedConnector = z.infer<typeof UnlinkedConnector>;

/** Meta's quality rating and messaging limit for one company's WhatsApp number. */
export const WhatsAppNumberHealth = z
  .object({
    entityId: EntityIdSchema,
    channelId: IdSchema,
    quality: z.enum(['green', 'yellow', 'red', 'unknown']),
    messagingTier: z.enum(['tier_250', 'tier_1k', 'tier_10k', 'tier_100k', 'unlimited', 'unknown']),
    templatesPending: Count,
    templatesRejected: Count,
    updatedAt: Instant.nullable(),
  })
  .strict();
export type WhatsAppNumberHealth = z.infer<typeof WhatsAppNumberHealth>;

/**
 * The portfolio's WhatsApp messaging (docs/03-roadmap-appendix/phase2.md §6.1): the limit Meta
 * reports (or the starting tier until it does), the business-initiated conversations to distinct
 * customers in the rolling 24 hours, and the messages of the last `LOST_FOR_DAYS` days refused, by the
 * check that refused them, and failed.
 */
export const WhatsAppBudgetHealth = z
  .object({
    limit: Count,
    limitReported: z.boolean(),
    used: Count,
    refusals: z.array(z.object({ refusal: MessagingRefusalSchema, count: Count }).strict()),
    failed: Count,
  })
  .strict();
export type WhatsAppBudgetHealth = z.infer<typeof WhatsAppBudgetHealth>;

/**
 * One agent's model spend in one company, in rupees, from its runs (`agent_runs`): today's and the
 * month's so far (IST), with the runs, beside the caps that apply there (`agent_configs`): the
 * company's and the group's, null for none. `stoppedByCap` when a run was stopped by a cap today.
 */
export const AgentSpend = z
  .object({
    agent: AgentNameSchema,
    entityId: EntityIdSchema,
    today: MoneySchema,
    monthToDate: MoneySchema,
    runsToday: Count,
    runsMonthToDate: Count,
    dailyCap: MoneySchema.nullable(),
    groupDailyCap: MoneySchema.nullable(),
    stoppedByCap: z.boolean(),
  })
  .strict();
export type AgentSpend = z.infer<typeof AgentSpend>;

/**
 * The database's scheduled jobs (pg_cron, docs/05-database.md §7), by their job names. The check and
 * the page expect each of them; a job the database no longer schedules is `missing`.
 */
export const DATABASE_JOBS = [
  'activities-partitions',
  // AU1: the agents' run traces, kept 30 days.
  'agent-run-traces-purge',
  'ask-conversations-purge',
  'audit-logs-detach',
  'audit-logs-partitions',
  // AG3: the Chief of Staff's briefings, kept 90 days.
  'chief-briefings-purge',
  'idempotency-keys-purge',
  'outbox-events-purge',
  'whatsapp-messages-partitions',
] as const;
export const DatabaseJobSchema = z.enum(DATABASE_JOBS);
export type DatabaseJob = z.infer<typeof DatabaseJobSchema>;

/**
 * How often each job is meant to run, in hours, shown for a job the database no longer schedules
 * (a scheduled job's period is read from its own schedule): the partition makers and the purges
 * daily, the audit archive monthly (31 days), and the activity and WhatsApp message partitions on
 * the 25th.
 */
export const DATABASE_JOB_EVERY_HOURS: Readonly<Record<DatabaseJob, number>> = {
  'activities-partitions': 31 * 24,
  'agent-run-traces-purge': 24,
  'ask-conversations-purge': 24,
  'audit-logs-detach': 31 * 24,
  'audit-logs-partitions': 24,
  'chief-briefings-purge': 24,
  'idempotency-keys-purge': 24,
  'outbox-events-purge': 24,
  'whatsapp-messages-partitions': 31 * 24,
};

/**
 * Where a scheduled job stands, worst first:
 * - `missing`: the database no longer schedules it;
 * - `paused`: it is scheduled but switched off;
 * - `failed`: its last run failed, as pg_cron recorded it or as the job recorded it itself;
 * - `stuck`: its last run has gone on longer than its time limit, and pg_cron starts no other
 *   run of the job while it lasts;
 * - `running`: its last run has not finished, within its time limit;
 * - `late`: it has not run for longer than its period and a margin;
 * - `waiting`: it has never run, and its first run is not yet due;
 * - `ok`: its last run finished without an error.
 */
export const SCHEDULED_JOB_STATES = [
  'missing',
  'paused',
  'failed',
  'stuck',
  'running',
  'late',
  'waiting',
  'ok',
] as const;
export const ScheduledJobStateSchema = z.enum(SCHEDULED_JOB_STATES);
export type ScheduledJobState = z.infer<typeof ScheduledJobStateSchema>;

/** One scheduled job on Integration Health: its state, its last run and how often it runs. */
export const ScheduledJobHealth = z
  .object({
    job: DatabaseJobSchema,
    state: ScheduledJobStateSchema,
    lastRunAt: Instant.nullable(),
    lastFinishedAt: Instant.nullable(),
    everyHours: z.number().int().min(1),
  })
  .strict();
export type ScheduledJobHealth = z.infer<typeof ScheduledJobHealth>;

/** `GET /admin/integrations?cursor=&limit=`: the cursor pages the dead letters, newest first. */
export const IntegrationHealthQuery = z
  .object({
    cursor: CursorSchema.optional(),
    limit: PageLimitSchema,
  })
  .strict();
export type IntegrationHealthQuery = z.infer<typeof IntegrationHealthQuery>;

/**
 * The outbox by event type (`app.outbox_health()`): `pending` waits to be delivered, `due` of those
 * may be sent now (past its backoff and not leased to a run), `deadLettered` waits for a replay.
 */
export const OutboxTypeHealth = z
  .object({
    type: z.string().min(1).max(120),
    pending: Count,
    due: Count,
    deadLettered: Count,
    oldestPendingAt: Instant.nullable(),
  })
  .strict();
export type OutboxTypeHealth = z.infer<typeof OutboxTypeHealth>;

/** The counts of the publisher's last run, kept for a day in the key-value store. */
export const PublisherRun = z
  .object({
    at: Instant,
    claimed: Count,
    published: Count,
    skipped: Count,
    failed: Count,
    deadLettered: Count,
  })
  .strict();
export type PublisherRun = z.infer<typeof PublisherRun>;

/**
 * The delivery check (`platform.probe.run`): `waiting` until the worker for
 * `platform.probe.requested` records its arrival, then `arrived` with the milliseconds from the
 * command to the worker. A check whose ten minutes have passed without an arrival is `lost`.
 */
export const DeliveryCheckStateSchema = z.enum(['waiting', 'arrived', 'lost']);
export type DeliveryCheckState = z.infer<typeof DeliveryCheckStateSchema>;

export const DeliveryCheck = z
  .object({
    probeId: IdSchema,
    state: DeliveryCheckStateSchema,
    requestedAt: Instant,
    arrivedAt: Instant.nullable(),
    milliseconds: Count.nullable(),
  })
  .strict();
export type DeliveryCheck = z.infer<typeof DeliveryCheck>;

/**
 * The parts of the answer kept in the key-value store, by what the page loses when the store does
 * not answer: `messaging` (WhatsApp's quality ratings, limit and use), `refused` (the deliveries
 * turned away at their check), `publisher_run` and `delivery_check`. A part of the database that
 * cannot be read fails the whole answer.
 */
export const INTEGRATION_HEALTH_STORE_PARTS = [
  'messaging',
  'refused',
  'publisher_run',
  'delivery_check',
] as const;
export const IntegrationHealthStorePartSchema = z.enum(INTEGRATION_HEALTH_STORE_PARTS);
export type IntegrationHealthStorePart = z.infer<typeof IntegrationHealthStorePartSchema>;

export const IntegrationHealthResponse = z
  .object({
    generatedAt: Instant,
    /**
     * The parts that could not be read, whose fields here are empty or zero: never to be taken as
     * nothing wrong.
     */
    unread: z.array(IntegrationHealthStorePartSchema),
    outbox: z
      .object({
        byType: z.array(OutboxTypeHealth),
        lastPublisherRun: PublisherRun.nullable(),
      })
      .strict(),
    deliveryCheck: DeliveryCheck.nullable(),
    webhooks: WebhookHealth,
    deadLetters: z
      .object({
        total: Count,
        items: z.array(DeadLetteredEvent).max(200),
        nextCursor: CursorSchema.nullable(),
      })
      .strict(),
    connectors: z.array(ConnectorHealth),
    unlinkedConnectors: z.array(UnlinkedConnector),
    /** Since when Talk to Shakti is stopped by a person, null while it may start. */
    voiceStoppedAt: Instant.nullable(),
    whatsapp: z.array(WhatsAppNumberHealth),
    whatsappBudget: WhatsAppBudgetHealth,
    /** The database's scheduled jobs, each with its state and last run (audit 2026-10, DATA-3). */
    jobs: z.array(ScheduledJobHealth),
    aiSpend: z
      .object({
        today: MoneySchema,
        monthToDate: MoneySchema,
        byAgent: z.array(AgentSpend),
        /** Talk to Shakti's own spend, beside the agents' runs and not in their totals. */
        voice: VoiceSpend,
      })
      .strict(),
  })
  .strict();
export type IntegrationHealthResponse = z.infer<typeof IntegrationHealthResponse>;

/**
 * `POST /admin/integrations/replay` (`integrations.dlq.replay`): puts one dead-lettered event back
 * in the queue with its attempts reset, audited with the caller. An event that is not dead-lettered
 * answers `conflict` with reason `not_dead_lettered`.
 */
export const IntegrationReplayRequest = z.object({ eventId: IdSchema }).strict();
export type IntegrationReplayRequest = z.infer<typeof IntegrationReplayRequest>;

export const IntegrationReplayResponse = z
  .object({
    eventId: IdSchema,
    requeued: z.literal(true),
    attempts: z.literal(0),
  })
  .strict();
export type IntegrationReplayResponse = z.infer<typeof IntegrationReplayResponse>;
