import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { accounts } from './accounts';
import { actorsRequired, timestamps } from './columns';
import { documents } from './documents';
import { entities } from './entities';
import { files } from './files';
import { principals } from './principals';
import { projects } from './projects';
import { whatsappThreads } from './whatsapp';

/*
 * J7 Document collection on WhatsApp (docs/03-roadmap-appendix/phase4.md §7.5, PRD WA-02). The
 * lists of keys, kinds, outcomes and reasons are the contracts' (`packages/contracts/src/documents/
 * collection.ts`), paired in `enum-sync.test.ts`.
 */

const REQUIREMENT_KEYS = sql.raw(
  "'electricity_bill', 'identity_proof', 'property_papers', 'site_photos', 'sanctioned_load_letter', 'agreement', 'commissioning_report', 'net_meter_certificate', 'bank_proof'",
);
const KINDS = sql.raw(
  "'electricity_bill', 'identity_proof', 'property_papers', 'site_photo', 'sanctioned_load_letter', 'agreement', 'commissioning_report', 'net_meter_certificate', 'bank_proof'",
);

/**
 * A person's request to a project's customer for the mandatory documents of a step that are not
 * filed yet (`documents.request.create`): the list as it was when asked, at most one a step a day
 * (`requested_on`, the day in India). The platform records what came of sending it on WhatsApp
 * (`send_outcome`, with the chat and the message when queued), once. A request is open until a
 * newer one for the same step replaces it or its documents are all filed; the customer's files on
 * the chat are matched to the newest open request of their projects.
 */
export const documentRequests = pgTable(
  'document_requests',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    projectId: uuid('project_id').notNull(),
    /** The project's customer when asked; a request is matched only to this customer's chat. */
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id),
    stepKey: text('step_key').notNull(),
    requirementKeys: text('requirement_keys').array().notNull(),
    requestedOn: date('requested_on').notNull(),
    requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
    requestedBy: uuid('requested_by')
      .notNull()
      .references(() => principals.id),
    sendOutcome: text('send_outcome'),
    threadId: uuid('thread_id'),
    /** The queued message (`whatsapp_messages.id`, partitioned, so no key points at it). */
    messageId: uuid('message_id'),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    closeReason: text('close_reason'),
    updatedAt: timestamps.updatedAt,
  },
  (t) => [
    foreignKey({
      name: 'document_requests_project_fk',
      columns: [t.projectId, t.entityId],
      foreignColumns: [projects.id, projects.entityId],
    }),
    foreignKey({
      name: 'document_requests_thread_fk',
      columns: [t.threadId, t.entityId],
      foreignColumns: [whatsappThreads.id, whatsappThreads.entityId],
    }),
    unique('document_requests_id_entity_unique').on(t.id, t.entityId),
    // One request a step a day (phase4 §7.5 point 1).
    unique('document_requests_daily_unique').on(t.projectId, t.stepKey, t.requestedOn),
    check('document_requests_step_key_check', sql`${t.stepKey} ~ '^[a-z][a-z0-9_]{1,39}$'`),
    check(
      'document_requests_requirement_keys_check',
      sql`cardinality(${t.requirementKeys}) between 1 and 9
          and ${t.requirementKeys} <@ array[${REQUIREMENT_KEYS}]::text[]`,
    ),
    check(
      'document_requests_send_outcome_check',
      sql`${t.sendOutcome} is null or ${t.sendOutcome} in ('queued', 'no_template', 'template_not_approved', 'no_chat', 'opted_out', 'no_consent')`,
    ),
    // A queued request names its chat and message; any other outcome names neither.
    check(
      'document_requests_sent_check',
      sql`(${t.sendOutcome} = 'queued') = (${t.messageId} is not null)
          and (${t.sendOutcome} = 'queued') = (${t.threadId} is not null)
          and (${t.sendOutcome} is null) = (${t.sentAt} is null)`,
    ),
    check(
      'document_requests_close_reason_check',
      sql`${t.closeReason} is null or ${t.closeReason} in ('replaced', 'fulfilled')`,
    ),
    check(
      'document_requests_closed_check',
      sql`(${t.closedAt} is null) = (${t.closeReason} is null)`,
    ),
    // A customer's open requests in the company, newest first: what an incoming file matches.
    index('document_requests_open_idx')
      .on(t.entityId, t.accountId, t.requestedAt.desc())
      .where(sql`${t.closedAt} is null`),
    // A project's requests, newest first (the Documents tab).
    index('document_requests_project_idx').on(t.projectId, t.requestedAt.desc()),
    index('document_requests_account_idx').on(t.accountId),
    index('document_requests_thread_idx').on(t.threadId),
  ],
);

/**
 * A customer's WhatsApp file taken in for a document request (machine `document_filing`, state in
 * `state`): `pending` once received, `scanning` once its malware scan is recorded, `masked` once its
 * masked copy is kept as a `customer_document` of the project's customer (`masked_file_id`), then
 * `ready` when filed (by the classifier above its threshold, or a person) or `rejected` by a person.
 * A masked document the classifier did not file waits for a person with its suggested kind, its
 * confidence and the reason (`review_reason`). `sender_is_customer` says whether the chat's number
 * belonged to the project's customer when the file came in; `sensitive` that the masking step found
 * an identity or bank number in it, or the model named it such a paper, so it is shown only with
 * `documents.sensitive.read`.
 */
export const documentIntakes = pgTable(
  'document_intakes',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    requestId: uuid('request_id').notNull(),
    projectId: uuid('project_id').notNull(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id),
    threadId: uuid('thread_id').notNull(),
    /** The customer's message (`whatsapp_messages.id`, partitioned, so no key points at it). */
    messageId: uuid('message_id').notNull(),
    /** The file as it came on the chat (`whatsapp_media`). */
    sourceFileId: uuid('source_file_id').notNull(),
    state: text('state').notNull().default('pending'),
    stateChangedAt: timestamp('state_changed_at', { withTimezone: true }).notNull().defaultNow(),
    senderIsCustomer: boolean('sender_is_customer').notNull(),
    scanClean: boolean('scan_clean'),
    /** The masked copy kept as the customer's document (`customer_document`). */
    maskedFileId: uuid('masked_file_id'),
    sensitive: boolean('sensitive').notNull().default(false),
    suggestedKind: text('suggested_kind'),
    confidence: numeric('confidence', { precision: 4, scale: 3 }),
    classifiedAt: timestamp('classified_at', { withTimezone: true }),
    reviewReason: text('review_reason'),
    documentId: uuid('document_id'),
    rejectReason: text('reject_reason'),
    decidedBy: uuid('decided_by').references(() => principals.id),
    ...timestamps,
    ...actorsRequired,
  },
  (t) => [
    foreignKey({
      name: 'document_intakes_request_fk',
      columns: [t.requestId, t.entityId],
      foreignColumns: [documentRequests.id, documentRequests.entityId],
    }),
    foreignKey({
      name: 'document_intakes_project_fk',
      columns: [t.projectId, t.entityId],
      foreignColumns: [projects.id, projects.entityId],
    }),
    foreignKey({
      name: 'document_intakes_thread_fk',
      columns: [t.threadId, t.entityId],
      foreignColumns: [whatsappThreads.id, whatsappThreads.entityId],
    }),
    foreignKey({
      name: 'document_intakes_source_file_fk',
      columns: [t.sourceFileId, t.entityId],
      foreignColumns: [files.id, files.entityId],
    }),
    foreignKey({
      name: 'document_intakes_masked_file_fk',
      columns: [t.maskedFileId, t.entityId],
      foreignColumns: [files.id, files.entityId],
    }),
    foreignKey({
      name: 'document_intakes_document_fk',
      columns: [t.documentId, t.entityId],
      foreignColumns: [documents.id, documents.entityId],
    }),
    // A file a customer sent is taken in once.
    unique('document_intakes_source_file_unique').on(t.sourceFileId),
    unique('document_intakes_masked_file_unique').on(t.maskedFileId),
    check(
      'document_intakes_state_check',
      sql`${t.state} in ('pending', 'scanning', 'masked', 'ready', 'rejected')`,
    ),
    check(
      'document_intakes_suggested_kind_check',
      sql`${t.suggestedKind} is null or ${t.suggestedKind} in (${KINDS})`,
    ),
    check(
      'document_intakes_confidence_check',
      sql`${t.confidence} is null or ${t.confidence} between 0 and 1`,
    ),
    // A kind is suggested with its confidence, or neither.
    check(
      'document_intakes_suggestion_check',
      sql`(${t.suggestedKind} is null) = (${t.confidence} is null)`,
    ),
    check(
      'document_intakes_review_reason_check',
      sql`${t.reviewReason} is null or ${t.reviewReason} in ('trial', 'sender_not_customer', 'not_sure', 'low_confidence', 'kind_not_requested', 'identity_paper')`,
    ),
    // The masked copy exists from `masked` on; a filed document names its document.
    check(
      'document_intakes_masked_check',
      sql`${t.state} not in ('masked', 'ready') or ${t.maskedFileId} is not null`,
    ),
    check(
      'document_intakes_filed_check',
      sql`(${t.state} = 'ready') = (${t.documentId} is not null)`,
    ),
    check(
      'document_intakes_rejected_check',
      sql`(${t.state} = 'rejected') = (${t.rejectReason} is not null)
          and (${t.rejectReason} is null or length(btrim(${t.rejectReason})) between 3 and 300)`,
    ),
    // Documents waiting for a person, oldest first, per company.
    index('document_intakes_waiting_idx')
      .on(t.entityId, t.createdAt, t.id)
      .where(sql`${t.state} = 'masked' and ${t.classifiedAt} is not null`),
    index('document_intakes_request_idx').on(t.requestId),
    index('document_intakes_project_idx').on(t.projectId),
    index('document_intakes_account_idx').on(t.accountId),
    index('document_intakes_thread_idx').on(t.threadId),
    index('document_intakes_document_idx').on(t.documentId),
  ],
);

/**
 * A company's document settings (phase4 §2 question 9): `trial` makes every document from WhatsApp
 * wait for a person, the workshop's first two weeks of live use (PROJ-3). A company with no row is
 * in the trial; an Executive switches it off in Settings › Document requirements
 * (`documents.trial.set`).
 */
export const documentSettings = pgTable(
  'document_settings',
  {
    entityId: smallint('entity_id')
      .primaryKey()
      .references(() => entities.id),
    trial: boolean('trial').notNull().default(true),
    updatedAt: timestamps.updatedAt,
    updatedBy: uuid('updated_by')
      .notNull()
      .references(() => principals.id),
  },
);
