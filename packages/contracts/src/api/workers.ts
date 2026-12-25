import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../ids';
import { LeadRetentionCursorSchema } from '../commands/crm/retention';
import { ImportJobStateSchema } from '../imports/enums';

const Count = z.number().int().min(0);

/**
 * `POST /api/v1/workers/outbox/publish`: what one publisher run did (docs/03-roadmap-appendix/backend-weeks-3-5.md
 * §4.2). `skipped` counts events no worker listens to yet, marked delivered without sending.
 */
export const OutboxPublishResponse = z
  .object({
    claimed: Count,
    published: Count,
    skipped: Count,
    failed: Count,
    deadLettered: Count,
  })
  .strict();
export type OutboxPublishResponse = z.infer<typeof OutboxPublishResponse>;

/**
 * `POST /api/v1/workers/imports/commit`: the job to commit and whose job it is. Only the app
 * sends it, through QStash, after `imports.job.commit`; the worker acts as that person.
 * `entityIds` are the companies the job's request acts for, when more than the job's own: a
 * customers file whose rows name other companies, or the PIN code master, which needs every one.
 */
export const ImportCommitWorkerBody = z
  .object({
    jobId: IdSchema,
    entityId: EntityIdSchema,
    userId: IdSchema,
    entityIds: z.array(EntityIdSchema).min(1).max(20).optional(),
  })
  .strict();
export type ImportCommitWorkerBody = z.infer<typeof ImportCommitWorkerBody>;

/** What one worker run did: the batches it committed and where the job stands afterwards. */
export const ImportCommitWorkerResponse = z
  .object({
    jobId: IdSchema,
    state: ImportJobStateSchema,
    batches: Count,
    committedRows: Count,
  })
  .strict();
export type ImportCommitWorkerResponse = z.infer<typeof ImportCommitWorkerResponse>;

/**
 * `POST /api/v1/workers/crm/rescore`: the nightly rescoring of open and nurture leads (CRM-06).
 * The schedule sends `{}`, every company from its first lead; a run that ran out of time hands the
 * rest to the next run with the company and the last lead it reached, and the night's date
 * (`runDate`, the UTC date the night's first call started), which names the night in the
 * hand-over's deduplication id.
 */
export const LeadRescoreWorkerBody = z
  .object({
    entityId: EntityIdSchema.optional(),
    afterId: IdSchema.optional(),
    runDate: z.iso.date().optional(),
  })
  .strict()
  .refine((b) => b.afterId === undefined || b.entityId !== undefined, {
    error: 'a lead to start after belongs to a company',
    path: ['afterId'],
  });
export type LeadRescoreWorkerBody = z.infer<typeof LeadRescoreWorkerBody>;

/** What one rescoring run did: the batches it ran, the leads that changed, and whether it is done. */
export const LeadRescoreWorkerResponse = z
  .object({ batches: Count, rescored: Count, done: z.boolean() })
  .strict();
export type LeadRescoreWorkerResponse = z.infer<typeof LeadRescoreWorkerResponse>;

/**
 * `POST /api/v1/workers/crm/duplicates`: the nightly search for duplicate customers and leads
 * (CRM-03). The schedule sends `{}`, every company from its first customer; a run that ran out of
 * time hands the rest to the next run with the company and the last customer it reached, and the
 * night's date (`runDate`), which names the night in the hand-over's deduplication id.
 */
export const DuplicateScanWorkerBody = z
  .object({
    entityId: EntityIdSchema.optional(),
    afterId: IdSchema.optional(),
    runDate: z.iso.date().optional(),
  })
  .strict()
  .refine((b) => b.afterId === undefined || b.entityId !== undefined, {
    error: 'a customer to start after belongs to a company',
    path: ['afterId'],
  });
export type DuplicateScanWorkerBody = z.infer<typeof DuplicateScanWorkerBody>;

/** What one search run did: the batches it ran, the candidates it found, and whether it is done. */
export const DuplicateScanWorkerResponse = z
  .object({ batches: Count, found: Count, done: z.boolean() })
  .strict();
export type DuplicateScanWorkerResponse = z.infer<typeof DuplicateScanWorkerResponse>;

/**
 * The daily quote expiry (`sales.quote.expire`, docs/03-roadmap-appendix/phase1.md §7.3), called by the QStash
 * schedule `quote-expire-<environment>` with an empty body: every company in turn, each batch in
 * its own transaction as `system:workers`. A quote a run leaves for want of time is expired the
 * next day, and every read already shows it as expired.
 */
export const QuoteExpireWorkerBody = z.object({}).strict();
export type QuoteExpireWorkerBody = z.infer<typeof QuoteExpireWorkerBody>;

/** What one expiry run did: the batches it ran, the quotes it expired, and whether it finished. */
export const QuoteExpireWorkerResponse = z
  .object({ batches: Count, expired: Count, skipped: Count, done: z.boolean() })
  .strict();
export type QuoteExpireWorkerResponse = z.infer<typeof QuoteExpireWorkerResponse>;

/**
 * U2: the daily reorder check (`procurement.reorder.draft`, docs/03-roadmap-appendix/phase3.md
 * §7.2), called by the QStash schedule `procurement-reorder-<environment>` with an empty body: every
 * company in turn, as `system:workers`.
 */
export const ReorderWorkerBody = z.object({}).strict();
export type ReorderWorkerBody = z.infer<typeof ReorderWorkerBody>;

/** What one reorder run did: the companies it checked and the orders it drafted. */
export const ReorderWorkerResponse = z
  .object({ companies: Count, drafted: Count, itemsWithoutVendor: Count, done: z.boolean() })
  .strict();
export type ReorderWorkerResponse = z.infer<typeof ReorderWorkerResponse>;

// --- AU1: the nightly demotion check (docs/03-roadmap-appendix/phase6.md §5) --------------------
/**
 * The nightly demotion check (`agents.autonomy.demote_check`, AU1), called by the QStash schedule
 * `agent-demotion-<environment>` with an empty body: every company in turn, as `system:workers`,
 * each Automatic action type whose last seven days fall under the rule back to Needs approval.
 */
export const AgentDemotionWorkerBody = z.object({}).strict();
export type AgentDemotionWorkerBody = z.infer<typeof AgentDemotionWorkerBody>;

/** What one run did: the companies and Automatic action types checked, those demoted. */
export const AgentDemotionWorkerResponse = z
  .object({ companies: Count, checked: Count, demoted: Count, done: z.boolean() })
  .strict();
export type AgentDemotionWorkerResponse = z.infer<typeof AgentDemotionWorkerResponse>;
// --- End of AU1 ---------------------------------------------------------------------------------

// --- AG3: the morning briefing (docs/runs/phase6/ag3-chief-of-staff.md point 8) ----------------
/**
 * `POST /api/v1/workers/agents/briefing`: the Chief of Staff's 08:00 run, called by the QStash
 * schedule `chief-briefing-<environment>` with an empty body: every company in turn, one briefing
 * each for the day in India. A run out of time hands the rest to the next call with the company it
 * reached and the day (`runDate`, the day in India the briefings are for).
 */
export const ChiefBriefingWorkerBody = z
  .object({
    entityId: EntityIdSchema.optional(),
    runDate: z.iso.date().optional(),
  })
  .strict();
export type ChiefBriefingWorkerBody = z.infer<typeof ChiefBriefingWorkerBody>;

/** What one run did: the companies it reached, the briefings recorded, and whether it is done. */
export const ChiefBriefingWorkerResponse = z
  .object({ companies: Count, recorded: Count, done: z.boolean() })
  .strict();
export type ChiefBriefingWorkerResponse = z.infer<typeof ChiefBriefingWorkerResponse>;
// --- End of AG3 ---------------------------------------------------------------------------------

// --- AG2: the Project Orchestrator's daily scan (docs/03-roadmap-appendix/phase6.md §5) ---------
/** Where a scan stops in one company: the last project run, by its last change and id. */
export const OrchestratorScanCursor = z
  .object({
    /** The project's `updated_at` as Postgres writes it, so no microsecond is lost. */
    updatedAt: z
      .string()
      .max(40)
      .regex(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/),
    id: IdSchema,
  })
  .strict();
export type OrchestratorScanCursor = z.infer<typeof OrchestratorScanCursor>;

/**
 * The Orchestrator's daily scan. The QStash schedule `orchestrator-scan-<environment>` sends `{}`:
 * every live company from the first, its projects in progress run as the agent, the longest
 * unchanged first. A call out of time hands on the rest through QStash: the company, the project
 * it stopped after, how many of that company's projects the day has run, and the day in India the
 * run belongs to, so its steps keep that day's keys.
 */
export const OrchestratorScanWorkerBody = z
  .object({
    entityId: EntityIdSchema.optional(),
    after: OrchestratorScanCursor.optional(),
    scanned: Count.optional(),
    day: z.iso.date().optional(),
  })
  .strict()
  .refine((b) => (b.after === undefined && b.scanned === undefined) || b.entityId !== undefined, {
    error: 'a project to start after belongs to a company',
    path: ['after'],
  });
export type OrchestratorScanWorkerBody = z.infer<typeof OrchestratorScanWorkerBody>;

/** What one call did: the companies and projects looked at, the steps recorded. */
export const OrchestratorScanWorkerResponse = z
  .object({ companies: Count, projects: Count, runs: Count, done: z.boolean() })
  .strict();
export type OrchestratorScanWorkerResponse = z.infer<typeof OrchestratorScanWorkerResponse>;
// --- End of AG2 ---------------------------------------------------------------------------------

/**
 * D2: the hourly e-way bill watch (`inventory.eway.watch`, docs/03-roadmap-appendix/phase3.md
 * §8.1), called by the QStash schedule `eway-watch-<environment>` with an empty body: every company
 * in turn, as `system:workers`, its dispatches on the road whose e-way bill lapses within the
 * warning hours or has lapsed told to their makers and Inventory Managers, once a stage.
 */
export const EwayWatchWorkerBody = z.object({}).strict();
export type EwayWatchWorkerBody = z.infer<typeof EwayWatchWorkerBody>;

/** What one watch run did: the alerts it raised, and whether it finished. */
export const EwayWatchWorkerResponse = z.object({ alerted: Count, done: z.boolean() }).strict();
export type EwayWatchWorkerResponse = z.infer<typeof EwayWatchWorkerResponse>;

/**
 * The daily reservation scan (`inventory.reservation.scan` and `.fill`, H2,
 * docs/03-roadmap-appendix/phase3.md §7.1), called by the QStash schedule
 * `reservation-scan-<environment>` with an empty body: every company in turn, its holds past their
 * date lapsed, those ending within the reminder days told, then a fill of every item its open
 * orders wait for, each batch in its own transaction as `system:workers`.
 */
export const ReservationScanWorkerBody = z.object({}).strict();
export type ReservationScanWorkerBody = z.infer<typeof ReservationScanWorkerBody>;

/** What one scan run did: holds lapsed and reminded, backorders filled, and whether it finished. */
export const ReservationScanWorkerResponse = z
  .object({ lapsed: Count, reminded: Count, filled: Count, done: z.boolean() })
  .strict();
export type ReservationScanWorkerResponse = z.infer<typeof ReservationScanWorkerResponse>;

/**
 * J9: the daily visit reminders (`projects.visit.remind`, docs/03-roadmap-appendix/phase4.md
 * §8.2), called by the QStash schedule `project-reminders-<environment>` with an empty body: every
 * company in turn, its confirmed visits starting the next day in India reminded once each, each
 * batch in its own transaction as `system:workers`.
 */
export const ProjectRemindersWorkerBody = z.object({}).strict();
export type ProjectRemindersWorkerBody = z.infer<typeof ProjectRemindersWorkerBody>;

/** What one reminder run did, and whether it reached every company. */
export const ProjectRemindersWorkerResponse = z
  .object({ queued: Count, held: Count, notSent: Count, done: z.boolean() })
  .strict();
export type ProjectRemindersWorkerResponse = z.infer<typeof ProjectRemindersWorkerResponse>;

/**
 * The morning look for payments whose day has come (`finance.order.follow`,
 * docs/runs/phase7/fu-goods-and-money.md), called by the QStash schedule
 * `payments-due-<environment>` with an empty body an hour before the reminders: every company in
 * turn, each order something may have come due on followed in its own transaction as
 * `system:workers`. A run out of time hands the rest to a fresh call the same day with the company
 * and the order it reached (`afterId`) and the day it belongs to (`runDate`).
 */
export const PaymentsDueWorkerBody = z
  .object({
    entityId: EntityIdSchema.optional(),
    afterId: IdSchema.optional(),
    runDate: z.iso.date().optional(),
  })
  .strict()
  .refine((b) => b.afterId === undefined || b.entityId !== undefined, {
    error: 'an order to start after belongs to a company',
    path: ['afterId'],
  });
export type PaymentsDueWorkerBody = z.infer<typeof PaymentsDueWorkerBody>;

/** What one look did: orders it changed, payments that fell due, orders it could not follow. */
export const PaymentsDueWorkerResponse = z
  .object({ changed: Count, fellDue: Count, failed: Count, done: z.boolean() })
  .strict();
export type PaymentsDueWorkerResponse = z.infer<typeof PaymentsDueWorkerResponse>;

/**
 * FN3: the daily payment reminders (docs/03-roadmap-appendix/phase5.md §7.2), called by the
 * QStash schedule `payment-reminders-<environment>` with an empty body: every company in turn,
 * each milestone due a reminder queued in its own transaction as `system:workers`. A run out of
 * time hands the rest to a fresh call the same day with the company and the milestone it reached
 * (`afterId`) and the day (IST) the reminders belong to (`runDate`).
 */
export const PaymentRemindersWorkerBody = z
  .object({
    entityId: EntityIdSchema.optional(),
    afterId: IdSchema.optional(),
    runDate: z.iso.date().optional(),
  })
  .strict()
  .refine((b) => b.afterId === undefined || b.entityId !== undefined, {
    error: 'a milestone to start after belongs to a company',
    path: ['afterId'],
  });
export type PaymentRemindersWorkerBody = z.infer<typeof PaymentRemindersWorkerBody>;

/**
 * What one reminder run did: reminders queued, milestones it could not remind today (the
 * WhatsApp rules, the customer already reminded, a template waiting, or a failure, logged), and
 * whether it finished or handed the rest on.
 */
export const PaymentRemindersWorkerResponse = z
  .object({ queued: Count, notSent: Count, done: z.boolean() })
  .strict();
export type PaymentRemindersWorkerResponse = z.infer<typeof PaymentRemindersWorkerResponse>;

/**
 * The nightly anonymisation of unqualified leads idle for the retention period
 * (`crm.lead.anonymise`, BLUEPRINT §7.9), called by the QStash schedule
 * `lead-anonymise-<environment>` with an empty body: every company in turn, each batch in its own
 * transaction as `system:workers`. A run out of time hands the rest to the next call with the
 * company and the place it reached (`after`) and the night it belongs to (`runDate`), so every
 * company is reached each night. `dryRun` counts the leads it would anonymise and changes
 * nothing (the cutover rehearsal).
 */
export const LeadAnonymiseWorkerBody = z
  .object({
    dryRun: z.boolean().optional(),
    entityId: EntityIdSchema.optional(),
    after: LeadRetentionCursorSchema.optional(),
    runDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
  })
  .strict()
  .refine((b) => b.after === undefined || b.entityId !== undefined, {
    error: 'work left over belongs to a company',
    path: ['after'],
  });
export type LeadAnonymiseWorkerBody = z.infer<typeof LeadAnonymiseWorkerBody>;

/**
 * W2: what the WhatsApp media retention job did in the same night's call, once the leads were
 * done (docs/03-roadmap-appendix/phase2.md §11): media messages looked at, files removed (or, in
 * a dry run, that would be), kept as in use or in another store, refused by the store, keys no
 * file names removed or refused, and whether every company was reached (when not, the next night
 * carries on, since a removed file leaves the job's window).
 */
export const WhatsAppMediaRetentionResponse = z
  .object({
    dryRun: z.boolean(),
    companies: Count,
    batches: Count,
    examined: Count,
    removed: Count,
    inUse: Count,
    otherStore: Count,
    failed: Count,
    orphansRemoved: Count,
    orphansFailed: Count,
    done: z.boolean(),
  })
  .strict();
export type WhatsAppMediaRetentionResponse = z.infer<typeof WhatsAppMediaRetentionResponse>;

/**
 * What one run did: the batches it ran, the leads it looked at, those it anonymised (or, in a dry
 * run, would anonymise), the customers joined into theirs that went with them (a dry run counts
 * leads alone, so none), those found kept for good, the customers that failed and were recorded,
 * the chats matched to no customer it emptied (or would) and those that failed, and whether it finished (when not, the rest went to the next call).
 */
export const LeadAnonymiseWorkerResponse = z
  .object({
    dryRun: z.boolean(),
    batches: Count,
    examined: Count,
    anonymised: Count,
    joinedCustomers: Count,
    kept: Count,
    failedCustomers: Count,
    chats: Count,
    failedChats: Count,
    done: z.boolean(),
    // W2: present only when the media retention job ran in this call.
    media: WhatsAppMediaRetentionResponse.optional(),
  })
  .strict();
export type LeadAnonymiseWorkerResponse = z.infer<typeof LeadAnonymiseWorkerResponse>;

/**
 * The notification scan (`notifications.due.scan`, docs/03-roadmap-appendix/phase1.md §8.1), called by the QStash
 * schedule `notification-scan-<environment>` every five minutes with an empty body: every company
 * in turn, each batch in its own transaction as `system:workers`. A run out of time hands the rest
 * to the next call with the company it reached, `afterId` `more` when that company still had
 * work, and the run's minute (`runDate`), which names the run in the hand-over's deduplication id.
 */
export const NotificationScanWorkerBody = z
  .object({
    entityId: EntityIdSchema.optional(),
    afterId: z.literal('more').optional(),
    runDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
      .optional(),
  })
  .strict()
  .refine((b) => b.afterId === undefined || b.entityId !== undefined, {
    error: 'work left over belongs to a company',
    path: ['afterId'],
  });
export type NotificationScanWorkerBody = z.infer<typeof NotificationScanWorkerBody>;

/** What one scan run did: the batches it ran, the notices it wrote, and whether it is done. */
export const NotificationScanWorkerResponse = z
  .object({ batches: Count, created: Count, done: z.boolean() })
  .strict();
export type NotificationScanWorkerResponse = z.infer<typeof NotificationScanWorkerResponse>;

/**
 * The hourly check of the database's scheduled jobs (`platform.jobs.check`, audit 2026-10
 * DATA-3), called by the QStash schedule `jobs-check-<environment>` with an empty body: it reads
 * each job's last run as `system:workers` and tells the owner of a job that failed, is late, is
 * paused or is missing (`job.problem`), once per job, problem and run.
 */
export const JobsCheckWorkerBody = z.object({}).strict();
export type JobsCheckWorkerBody = z.infer<typeof JobsCheckWorkerBody>;

/** What one check found: the jobs it read and those with a problem, and the alerts it raised. */
export const JobsCheckWorkerResponse = z
  .object({ jobs: Count, problems: Count, alerted: Count })
  .strict();
export type JobsCheckWorkerResponse = z.infer<typeof JobsCheckWorkerResponse>;
