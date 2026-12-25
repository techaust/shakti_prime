import {
  DeliverDocumentRequestInput,
  DOCUMENT_STEP_KEYS,
  DocumentRequestDelivered,
  DocumentRequestDto,
  DocumentRequestSendOutcomeSchema,
  DocumentRequirementKeySchema,
  DomainError,
  MissingDocumentsAsRead,
  newId,
  PAPER_GIVERS,
  RequestDocumentsInput,
  type DocumentFlow,
  type DocumentRequestSendOutcome,
  type DocumentRequirementKey,
  type MessageRequested,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { assertAsRead } from '../../command/as-read';
import { defineCommand } from '../../command/define-command';
import { istCalendarDate } from '../../numbering/financial-year';
import { requireEntity } from '../crm/opportunity-shared';
import { maskMessageText } from '../messaging/shared';
import { lockProject } from '../projects/project-shared';

/*
 * J7 document requests (docs/03-roadmap-appendix/phase4.md §7.5 point 1): a person asks a
 * project's customer on WhatsApp for the mandatory documents of a step that are not filed yet; the
 * platform sends the company's `documents_requested` template with the list in the message
 * catalogue's words. The audit rows carry ids, keys and outcomes, never the customer's number.
 */

type RequestRow = typeof schema.documentRequests.$inferSelect;

/** Why a request cannot go out now, as the person is told before anything is recorded. */
const NOT_SENDABLE: Readonly<Record<Exclude<DocumentRequestSendOutcome, 'queued'>, string>> = {
  no_template: 'document_request_no_template',
  template_not_approved: 'document_request_template_waiting',
  no_chat: 'document_request_no_chat',
  opted_out: 'document_request_opted_out',
  no_consent: 'document_request_no_consent',
};

function toDocumentRequestDto(
  row: RequestRow,
  leftOut: readonly DocumentRequirementKey[],
): DocumentRequestDto {
  return DocumentRequestDto.parse({
    id: row.id,
    entityId: row.entityId,
    projectId: row.projectId,
    accountId: row.accountId,
    stepKey: row.stepKey,
    requirementKeys: row.requirementKeys,
    leftOut,
    requestedAt: row.requestedAt.toISOString(),
    requestedBy: row.requestedBy,
    sendOutcome: row.sendOutcome,
    closedAt: row.closedAt?.toISOString() ?? null,
    closeReason: row.closeReason,
  });
}

/**
 * `documents.request.create` (a person who writes the project, `projects.write`): asks the
 * project's customer on WhatsApp for the step's mandatory documents that are not filed yet
 * (`app.project_missing_documents()`) and that a customer gives (`PAPER_GIVERS`), recorded with that
 * list, the others named in its answer (`leftOut`); refused when none of them is the customer's
 * (`document_request_not_customers`); at most once a step a day (the
 * day in India). A live project only, a step of its flow, something missing, and a request that
 * can go out now: the company's approved `documents_requested` template, the customer's chat with
 * a number, not opted out, with a WhatsApp consent in force (`app.documents_request_check()`).
 * The request replaces the step's earlier open one, so the customer's files match the newest, and
 * emits `documents.request.created`, on which the platform sends it (`documents.request.deliver`).
 * People only: in Phase 6 the Orchestrator proposes it and a person approves. When the documents
 * missing are not those the page showed (`seen`), nothing is asked for.
 */
export const requestDocuments = defineCommand({
  name: 'documents.request.create',
  permission: 'projects.write',
  minScope: 'own',
  peopleOnly: true,
  input: RequestDocumentsInput,
  output: DocumentRequestDto,
  auditFields: ['stepKey', 'requirementKeys'],
  constraintReasons: { document_requests_daily_unique: 'document_request_today' },
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const project = await lockProject(ctx, input.entityId, input.projectId);
    if (project.state !== 'active' && project.state !== 'on_hold') {
      throw new DomainError('conflict', `project ${project.id} is ${project.state}`, {
        reason: 'document_request_project_closed',
      });
    }
    const flow = project.flow as DocumentFlow;
    if (!(DOCUMENT_STEP_KEYS[flow] as readonly string[]).includes(input.stepKey)) {
      throw new DomainError('validation_failed', 'the step is not one of the project’s flow', {
        reason: 'document_request_step_unknown',
      });
    }
    const missing = z
      .array(DocumentRequirementKeySchema)
      .parse(
        (
          (await ctx.tx.execute(
            sql`select k from app.project_missing_documents(${project.id}::uuid, ${input.stepKey}) k`,
          )) as unknown as { k: string }[]
        ).map((r) => r.k),
      );
    if (missing.length === 0) {
      throw new DomainError('conflict', 'every mandatory document of the step is filed', {
        reason: 'document_request_nothing_missing',
      });
    }
    if (input.seen !== undefined) {
      await assertAsRead(ctx, {
        seen: input.seen,
        now: { requirementKeys: missing },
        dto: MissingDocumentsAsRead,
        // A paper filed or taken off, or a change of what the step asks for: no one row says who.
        by: {},
      });
    }
    const asked = missing.filter((key) => PAPER_GIVERS[key] === 'customer');
    const leftOut = missing.filter((key) => PAPER_GIVERS[key] !== 'customer');
    if (asked.length === 0) {
      throw new DomainError('conflict', 'no document missing is the customer’s to give', {
        reason: 'document_request_not_customers',
      });
    }
    const [check] = (await ctx.tx.execute(
      sql`select app.documents_request_check(${project.id}::uuid) as outcome`,
    )) as unknown as { outcome: string }[];
    const outcome = DocumentRequestSendOutcomeSchema.parse(check?.outcome);
    if (outcome !== 'queued') {
      throw new DomainError('conflict', `the request cannot go out: ${outcome}`, {
        reason: NOT_SENDABLE[outcome],
      });
    }

    const r = schema.documentRequests;
    // The step's earlier open request is replaced, so the customer's files match this one.
    await ctx.tx
      .update(r)
      .set({ closedAt: ctx.now, closeReason: 'replaced' })
      .where(and(eq(r.projectId, project.id), eq(r.stepKey, input.stepKey), isNull(r.closedAt)));
    const id = newId();
    const row: RequestRow = {
      id,
      entityId: project.entityId,
      projectId: project.id,
      accountId: project.accountId,
      stepKey: input.stepKey,
      requirementKeys: asked,
      requestedOn: istCalendarDate(ctx.now),
      requestedAt: ctx.now,
      requestedBy: ctx.principal.id,
      sendOutcome: null,
      threadId: null,
      messageId: null,
      sentAt: null,
      closedAt: null,
      closeReason: null,
      updatedAt: ctx.now,
    };
    // No `returning`: the insert's policy decides, and the row is built from what was written.
    await ctx.tx.insert(r).values(row);
    ctx.emit({
      type: 'documents.request.created',
      entityId: project.entityId,
      aggregateType: 'document_request',
      aggregateId: id,
      payload: { projectId: project.id, requirementKeys: asked },
    });
    ctx.audit({
      aggregateType: 'document_request',
      aggregateId: id,
      entityId: project.entityId,
      after: { stepKey: input.stepKey, requirementKeys: asked },
    });
    return toDocumentRequestDto(row, leftOut);
  },
});

/**
 * `documents.request.deliver` (the platform, `messaging.process`): on `documents.request.created`,
 * the request's template is queued once on the customer's chat through
 * `app.documents_request_deliver()`, with the list in the message catalogue's words (masked as
 * every outbound value is) as its one value; or what stopped it is recorded on the request. A
 * queued message emits `messaging.message.requested`, so the messaging worker checks it again
 * (opt-out, window, template approval) before it sends. Delivery bookkeeping: no audit row (the
 * request and the message are the record), and the words never in the audit input.
 */
export const deliverDocumentRequest = defineCommand({
  name: 'documents.request.deliver',
  permission: 'messaging.process',
  minScope: 'entity',
  input: DeliverDocumentRequestInput,
  output: DocumentRequestDelivered,
  auditFields: [],
  auditWhen: 'changed',
  auditInput: (input) => ({ requestId: input.requestId }),
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const rows = (await ctx.tx.execute(sql`
      select outcome, message_id, thread_id
        from app.documents_request_deliver(${input.requestId}::uuid,
                                           ${JSON.stringify([maskMessageText(input.documents)])}::jsonb)`)) as unknown as {
      outcome: string;
      message_id: string | null;
      thread_id: string | null;
    }[];
    const row = rows[0];
    if (row === undefined) {
      throw new DomainError('not_found', `request ${input.requestId} is not visible`, {
        reason: 'document_request_missing',
      });
    }
    const outcome = DocumentRequestDelivered.shape.outcome.parse(row.outcome);
    if (outcome === 'queued' && row.message_id !== null && row.thread_id !== null) {
      const payload: MessageRequested = {
        messageId: row.message_id,
        threadId: row.thread_id,
        kind: 'template',
      };
      ctx.emit({
        type: 'messaging.message.requested',
        entityId: input.entityId,
        aggregateType: 'whatsapp_thread',
        aggregateId: row.thread_id,
        payload,
      });
    }
    return { outcome, messageId: row.message_id };
  },
});
