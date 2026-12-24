import { z } from 'zod';
import { DeliveredEvent, EventTypeSchema, parseEventPayload } from '../events/catalogue';
import { isNoticeEvent } from '../notifications';
import { LABEL_SHEET_MAX, LabelKindSchema, LabelSizeSchema } from '../inventory/labels';
import { PdfDocumentTypeSchema } from './print-documents';
import { EntityIdSchema, IdSchema } from '../ids';
import { KnowledgeSensitivitySchema } from '../knowledge';
import { SCRIPT_LANGUAGES } from '../templates/index';
import { MessagingRefusalSchema, MessagingRetryableSchema } from './messaging';

/**
 * Bodies and answers of the QStash workers under `/api/v1/workers/*` (docs/06-api.md §3.6,
 * docs/03-roadmap-appendix/backend-weeks-3-5.md §4.4). Every call carries `Upstash-Signature`, checked with the
 * current and next signing keys before the body is read. The worker then checks `eventId` in Redis
 * (`evt:{id}`, kept 7 days): an id it has already handled answers `duplicate` and runs nothing;
 * otherwise it runs the command as its principal (a named agent principal or `system:workers`,
 * never with a cost permission), records the id and answers `done`. A failure it can recover from
 * answers a 5xx, and QStash delivers the same body again.
 *
 * Bodies carry ids, codes and counts only, like the outbox events they come from: a worker reads
 * names, phones and text from the records themselves, under its own principal.
 * `/workers/outbox/publish` is in `workers.ts`.
 */

const Count = z.number().int().min(0);

/** `done`: the worker acted. `duplicate`: the event id was already recorded and nothing ran. */
export const WorkerOutcomeSchema = z.enum(['done', 'duplicate']);
export type WorkerOutcome = z.infer<typeof WorkerOutcomeSchema>;

/** The answer to a redelivered body: the id, and nothing else ran. */
const Duplicate = z.object({ eventId: IdSchema, outcome: z.literal('duplicate') }).strict();

/** A worker's answer: `duplicate`, or `done` with what that worker reports. */
function workerResult<T extends z.ZodRawShape>(done: T) {
  return z.union([
    Duplicate,
    z.object({ eventId: IdSchema, outcome: z.literal('done'), ...done }).strict(),
  ]);
}

/** The plain answer of a worker with nothing more to report. */
export const WorkerAck = z.object({ eventId: IdSchema, outcome: WorkerOutcomeSchema }).strict();
export type WorkerAck = z.infer<typeof WorkerAck>;

// --- /workers/outbox/:type -------------------------------------------------------------------

/**
 * `POST /workers/outbox/:type`: one event from the outbox, as the publisher sends it to the queue
 * group `evt-<type>` (`DeliveredEvent`); `:type` equals the body's `type`. The event's `id` is the
 * id the worker records.
 */
export const OutboxEventParams = z.object({ type: EventTypeSchema }).strict();
export type OutboxEventParams = z.infer<typeof OutboxEventParams>;

export const OutboxEventDelivery = DeliveredEvent;
export type OutboxEventDelivery = z.infer<typeof OutboxEventDelivery>;

/** `eventId` is the delivered event's `id`. */
export const OutboxEventResult = WorkerAck;
export type OutboxEventResult = z.infer<typeof OutboxEventResult>;

/**
 * `POST /workers/outbox/failed`: QStash's failure callback for an event whose worker failed after
 * its last retry, or refused it for good. Only what the route reads is named; QStash sends more
 * (headers, ids, times), which is ignored. `status` is the worker's last answer (0 when none came)
 * and `sourceBody` the event as it was sent, in base64.
 */
export const OutboxFailureCallback = z.looseObject({
  status: z.number().int().min(0).max(999),
  sourceBody: z.string().min(1).max(16_384),
});
export type OutboxFailureCallback = z.infer<typeof OutboxFailureCallback>;

/** Why an event came back from its worker: a final refusal, or a failure after every retry. */
export const OutboxWorkerErrorSchema = z.enum(['worker_refused', 'worker_failed']);
export type OutboxWorkerError = z.infer<typeof OutboxWorkerErrorSchema>;

/**
 * The event is held back as a dead letter (`held`) with `lastError`, or was already held back or
 * is no longer in the outbox (`unchanged`).
 */
export const OutboxFailureResult = z
  .object({
    eventId: IdSchema,
    outcome: z.enum(['held', 'unchanged']),
    lastError: OutboxWorkerErrorSchema,
  })
  .strict();
export type OutboxFailureResult = z.infer<typeof OutboxFailureResult>;

// --- /workers/messaging/send -----------------------------------------------------------------

/**
 * `POST /workers/messaging/send`: one `messaging.message.requested` (docs/06-api.md §6) to check and
 * send. `eventId` is the event's id; `messageId` the queued message, which the worker reads with
 * its masked body or template values as the platform.
 */
export const MessagingSendJob = z
  .object({
    eventId: IdSchema,
    entityId: EntityIdSchema,
    messageId: IdSchema,
  })
  .strict();
export type MessagingSendJob = z.infer<typeof MessagingSendJob>;

/**
 * What the worker did: `sent` with Meta's id; `refused` with the check that refused it; `failed`
 * when Meta refused it or did not answer in time (it is never sent again); `held` for a marketing
 * template over the hold share of the budget or of a company whose number is rated Low (`held` says
 * which), which stays queued; `skipped` for a message no
 * longer queued (already taken, sent or refused). A thread over its rate limit answers a 5xx
 * (`rate_limited`) instead, so the queue delivers the message again later.
 */
export const MessagingSendResult = z.union([
  Duplicate,
  z
    .object({
      eventId: IdSchema,
      outcome: z.literal('done'),
      status: z.literal('sent'),
      /** Meta's message id (`wamid.…`), stored as `whatsapp_messages.provider_message_id`. */
      providerMessageId: z.string().min(1).max(256),
    })
    .strict(),
  z
    .object({
      eventId: IdSchema,
      outcome: z.literal('done'),
      status: z.literal('refused'),
      refusal: MessagingRefusalSchema,
    })
    .strict(),
  z
    .object({
      eventId: IdSchema,
      outcome: z.literal('done'),
      status: z.literal('held'),
      held: MessagingRetryableSchema.exclude(['rate_limited']),
    })
    .strict(),
  z
    .object({
      eventId: IdSchema,
      outcome: z.literal('done'),
      status: z.enum(['failed', 'skipped']),
    })
    .strict(),
]);
export type MessagingSendResult = z.infer<typeof MessagingSendResult>;

// --- /workers/pdf/render ---------------------------------------------------------------------

export { PDF_DOCUMENT_TYPES, PdfDocumentTypeSchema, type PdfDocumentType } from './print-documents';

/**
 * `POST /workers/pdf/render`: one document at a given version, one sheet of labels, or a purchase
 * order's PDF to print and mail (U2). The template reads the document's DTO; money and tax arrive
 * computed and are only formatted. `eventId` is the event the job comes from
 * (`print.document.requested`, `print.labels.requested` or `procurement.po.sent`) and its
 * idempotency key: a job already
 * rendered answers `duplicate`, and a job QStash gives up on comes back as that event's dead
 * letter on Integration Health. `entityId` is the selling company, whose details alone it prints.
 */
export const PdfRenderJob = z
  .object({
    eventId: IdSchema,
    entityId: EntityIdSchema,
    target: z.discriminatedUnion('kind', [
      z
        .object({
          kind: z.literal('document'),
          documentType: PdfDocumentTypeSchema,
          documentId: IdSchema,
          version: z.number().int().min(1),
        })
        .strict(),
      z
        .object({
          kind: z.literal('labels'),
          /** The sheet's id, which its PDF is stored under (`inventory.label.print`). */
          sheetId: IdSchema,
          labelKind: LabelKindSchema,
          size: LabelSizeSchema,
          ids: z.array(IdSchema).min(1).max(LABEL_SHEET_MAX),
        })
        .strict(),
      z
        .object({
          /**
           * U2: a purchase order sent by email (`procurement.po.sent`): its PDF as approved is
           * printed (or found, when stored already) and mailed to the vendor's person named, the
           * sender's address to reply to.
           */
          kind: z.literal('purchase_order_mail'),
          purchaseOrderId: IdSchema,
          vendorContactId: IdSchema,
          sentBy: IdSchema,
        })
        .strict(),
    ]),
  })
  .strict();
export type PdfRenderJob = z.infer<typeof PdfRenderJob>;

/** `pages` and `bytes` are 0 when a job done printed nothing: a guide another release asked for. */
export const PdfRenderResult = workerResult({
  fileId: IdSchema,
  pages: Count,
  bytes: Count,
});
export type PdfRenderResult = z.infer<typeof PdfRenderResult>;

// --- /workers/agents/:agent ------------------------------------------------------------------

/**
 * The six agents (docs/01-blueprint.md §9.3), named as their principals' roles without `agent:`;
 * `worker-jobs.test.ts` holds the two lists together.
 */
export const AGENT_NAMES = [
  'triage',
  'concierge',
  'copilot',
  'sizing',
  'orchestrator',
  'chief',
] as const;
export const AgentNameSchema = z.enum(AGENT_NAMES);
export type AgentName = z.infer<typeof AgentNameSchema>;

/**
 * `POST /workers/agents/:agent`: the event that wakes an agent, as the outbox delivers it. The run
 * uses the agent's own principal and its autonomy level per action type.
 */
export const AgentRunParams = z.object({ agent: AgentNameSchema }).strict();
export type AgentRunParams = z.infer<typeof AgentRunParams>;

export const AgentRunJob = DeliveredEvent;
export type AgentRunJob = z.infer<typeof AgentRunJob>;

/**
 * `suggested` actions wait in the Agent Inbox, `awaiting_approval` ones for one tap, `applied`
 * ones ran as commands. `stopped` names the switch that ended the run early, if any.
 */
export const AgentRunResult = workerResult({
  runId: IdSchema,
  suggested: Count,
  awaitingApproval: Count,
  applied: Count,
  stopped: z.enum(['kill_switch', 'spend_cap']).nullable(),
});
export type AgentRunResult = z.infer<typeof AgentRunResult>;

// --- /workers/stt/transcribe -----------------------------------------------------------------

/** `POST /workers/stt/transcribe`: a call recording or a voice session's audio to transcribe. */
export const SttTranscribeJob = z
  .object({
    eventId: IdSchema,
    entityId: EntityIdSchema,
    source: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('call'), callId: IdSchema }).strict(),
      z.object({ kind: z.literal('voice_session'), voiceSessionId: IdSchema }).strict(),
    ]),
    audioFileId: IdSchema,
    /** The customer's language for calls (`contacts.preferred_language`). */
    languageHint: z.enum(SCRIPT_LANGUAGES),
  })
  .strict();
export type SttTranscribeJob = z.infer<typeof SttTranscribeJob>;

export const SttTranscribeResult = workerResult({
  transcriptFileId: IdSchema,
  audioSeconds: Count,
});
export type SttTranscribeResult = z.infer<typeof SttTranscribeResult>;

// --- /workers/embeddings/index ---------------------------------------------------------------

/**
 * `POST /workers/embeddings/index`: read, chunk and embed one vault file. The chunks take the vault
 * file's company (`entityId`, null for the whole group) and sensitivity, which the retrieval
 * policies filter on; `fileEntityId` is the company the uploaded file is stored in, where the job
 * acts as `system:workers`.
 */
export const EmbeddingsIndexJob = z
  .object({
    eventId: IdSchema,
    knowledgeFileId: IdSchema,
    entityId: EntityIdSchema.nullable(),
    fileEntityId: EntityIdSchema,
    sensitivity: KnowledgeSensitivitySchema,
  })
  .strict();
export type EmbeddingsIndexJob = z.infer<typeof EmbeddingsIndexJob>;

/** `replaced` counts the file's earlier chunks removed by this run. */
export const EmbeddingsIndexResult = workerResult({
  knowledgeFileId: IdSchema,
  chunks: Count,
  replaced: Count,
});
export type EmbeddingsIndexResult = z.infer<typeof EmbeddingsIndexResult>;

// --- /workers/notify -------------------------------------------------------------------------

/**
 * `POST /workers/notify`: one outbox event that notifies (`NOTICE_EVENT_TYPES`), as the publisher
 * sends it (`EVENT_JOB_ROUTES`). The worker finds the people it is for from the records when it
 * runs (the owner may have changed since), writes their notices to `notifications` and pushes them
 * by browser push under each person's choices and quiet hours (BLUEPRINT §8.11); FCM joins with
 * the field app (Phase 4). The event's id makes a repeated delivery one notice per person. The
 * body carries ids and codes only, its payload as strict as the event catalogue's; the words come
 * from the message catalogue by the notice's kind.
 */
export const NotifyJob = DeliveredEvent.superRefine((event, ctx) => {
  if (!isNoticeEvent(event.type)) {
    ctx.addIssue({ code: 'custom', message: 'not an event that notifies', path: ['type'] });
    return;
  }
  if (!IdSchema.safeParse(event.aggregateId).success) {
    ctx.addIssue({ code: 'custom', message: 'not a record id', path: ['aggregateId'] });
  }
  const payload = Object.fromEntries(Object.entries(event.payload).filter(([key]) => key !== 'v'));
  if (!parseEventPayload(event.type, payload).ok) {
    ctx.addIssue({ code: 'custom', message: 'not the payload of its type', path: ['payload'] });
  }
});
export type NotifyJob = z.infer<typeof NotifyJob>;

/**
 * `heldForQuietHours` counts pushes not sent because they fell in the person's quiet hours; they
 * are not sent later, and the notice waits in the centre.
 */
export const NotifyResult = workerResult({
  created: Count,
  pushed: Count,
  heldForQuietHours: Count,
});
export type NotifyResult = z.infer<typeof NotifyResult>;

// --- /workers/webhooks/process ---------------------------------------------------------------

/**
 * `POST /workers/webhooks/process` (docs/03-roadmap-appendix/phase2.md §5.1): one stored delivery
 * of `webhook_inbox`, by its row id, published by the webhook route (deduplicated by that id), by
 * the sweep for a row left waiting, or by Process again. The worker reads the payload itself.
 */
export const WebhookProcessJob = z.object({ inboxId: IdSchema }).strict();
export type WebhookProcessJob = z.infer<typeof WebhookProcessJob>;

/**
 * - `processed`: the row is processed now; `handled` is false when no handler is registered for
 *   its provider yet (the row keeps the code `no_handler`).
 * - `duplicate`: the row was already processed or failed, or another call holds its lease;
 *   nothing ran.
 * - `retrying`: the handler failed; the row waits a backoff that grows with its tries, and the
 *   sweep sends it again (QStash does not retry it);
 * - `failed`: the row failed for good with its code (`payload_unreadable`, or `too_many_attempts`
 *   after ten tries); it is not retried.
 */
export const WebhookProcessResult = z.discriminatedUnion('outcome', [
  z.object({ inboxId: IdSchema, outcome: z.literal('processed'), handled: z.boolean() }).strict(),
  z.object({ inboxId: IdSchema, outcome: z.literal('duplicate') }).strict(),
  z.object({ inboxId: IdSchema, outcome: z.literal('retrying') }).strict(),
  z
    .object({
      inboxId: IdSchema,
      outcome: z.literal('failed'),
      errorCode: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/),
    })
    .strict(),
]);
export type WebhookProcessResult = z.infer<typeof WebhookProcessResult>;

/**
 * `POST /workers/webhooks/failed`: QStash's failure callback for a webhook job it gave up on
 * (`OutboxFailureCallback`'s shape). The row is failed with `handler_failed` (`failed`), or was
 * already processed or failed, or is held by a live lease, and the sweep takes it up (`unchanged`).
 */
export const WebhookFailureResult = z
  .object({ inboxId: IdSchema, outcome: z.enum(['failed', 'unchanged']) })
  .strict();
export type WebhookFailureResult = z.infer<typeof WebhookFailureResult>;

/** `POST /workers/webhooks/sweep`: the minute schedule `webhook-sweep-<environment>`, with `{}`. */
export const WebhookSweepWorkerBody = z.object({}).strict();
export type WebhookSweepWorkerBody = z.infer<typeof WebhookSweepWorkerBody>;

/** One sweep: what the retention removed, and the waiting rows published again or not. */
export const WebhookSweepWorkerResponse = z
  .object({
    payloadsRemoved: Count,
    rowsRemoved: Count,
    republished: Count,
    notRepublished: Count,
  })
  .strict();
export type WebhookSweepWorkerResponse = z.infer<typeof WebhookSweepWorkerResponse>;
