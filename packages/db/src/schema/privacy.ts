import { sql } from 'drizzle-orm';
import {
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { contacts } from './contacts';
import { actorsRequired, timestamps } from './columns';
import { entities } from './entities';
import { files } from './files';
import { employees } from './hr';
import { mobileDevices } from './mobile-devices';
import { opportunities } from './opportunities';
import { principals } from './principals';
import { salesOrders } from './sales-orders';

// DP1: a person's rights requests under the DPDP Act, the privacy incident register and each
// company's grievance contact (docs/runs/phase7/dp1-privacy-rights.md, BLUEPRINT §7.5, SECURITY
// §5). Read with privacy.read for the company and written with privacy.write, which only the
// Executive role may hold; the policies are in the custom migration beside these tables.

/**
 * A person's request to the company: to see their records (`access`, answered by an export), to
 * correct them (through each record's own commands), to erase them (`erasure`, by the
 * anonymisation path where no law keeps the record), a grievance, or a withdrawal of consent. The
 * person is named by reference: a lead of the company, a person of a customer, or someone on the
 * company's staff. `due_on` is `received_on` plus the named default pending legal advice
 * (`WORKSHOP_DEFAULTS.privacy.requestDueDays`). Its state follows the `privacy_request` machine.
 */
export const privacyRequests = pgTable(
  'privacy_requests',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    kind: text('kind').notNull(),
    subjectKind: text('subject_kind').notNull(),
    opportunityId: uuid('opportunity_id'),
    contactId: uuid('contact_id').references(() => contacts.id),
    employeeId: uuid('employee_id'),
    details: text('details').notNull(),
    receivedOn: date('received_on', { mode: 'string' }).notNull(),
    dueOn: date('due_on', { mode: 'string' }).notNull(),
    state: text('state').notNull(),
    stateChangedAt: timestamp('state_changed_at', { withTimezone: true }).notNull().defaultNow(),
    /** Who took the request in hand (`start`), and who answered or refused it. */
    handledBy: uuid('handled_by').references((): AnyPgColumn => principals.id),
    answer: text('answer'),
    refusedReason: text('refused_reason'),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    /** An access request's export: asked for, then built and recorded by the worker. */
    exportRequestedAt: timestamp('export_requested_at', { withTimezone: true }),
    /** The file the export asked for last is to be stored as; an older build is not attached. */
    exportRequestedFileId: uuid('export_requested_file_id'),
    exportFileId: uuid('export_file_id'),
    exportExpiresAt: timestamp('export_expires_at', { withTimezone: true }),
    exportCounts: jsonb('export_counts'),
    /** An erasure request's erasure: when, and what was kept with why. */
    erasedAt: timestamp('erased_at', { withTimezone: true }),
    erasureJson: jsonb('erasure_json'),
    /**
     * When an order its records waited for was seen to have closed, so that the rest can be done;
     * `due_on` is counted anew from that day. Null while every such order is open.
     */
    readyAt: timestamp('ready_at', { withTimezone: true }),
    ...timestamps,
    ...actorsRequired,
  },
  (t) => [
    unique('privacy_requests_id_entity_unique').on(t.id, t.entityId),
    foreignKey({
      name: 'privacy_requests_opportunity_fk',
      columns: [t.opportunityId, t.entityId],
      foreignColumns: [opportunities.id, opportunities.entityId],
    }),
    foreignKey({
      name: 'privacy_requests_employee_fk',
      columns: [t.employeeId, t.entityId],
      foreignColumns: [employees.id, employees.entityId],
    }),
    foreignKey({
      name: 'privacy_requests_export_file_fk',
      columns: [t.exportFileId, t.entityId],
      foreignColumns: [files.id, files.entityId],
    }),
    check(
      'privacy_requests_kind_check',
      sql`${t.kind} in ('access', 'correction', 'erasure', 'grievance', 'consent_withdrawal')`,
    ),
    check(
      'privacy_requests_subject_kind_check',
      sql`${t.subjectKind} in ('lead', 'contact', 'employee')`,
    ),
    // Exactly the reference its kind names.
    check(
      'privacy_requests_subject_check',
      sql`(${t.subjectKind} = 'lead') = (${t.opportunityId} is not null)
          and (${t.subjectKind} = 'contact') = (${t.contactId} is not null)
          and (${t.subjectKind} = 'employee') = (${t.employeeId} is not null)`,
    ),
    check(
      'privacy_requests_state_check',
      sql`${t.state} in ('received', 'in_progress', 'answered', 'refused')`,
    ),
    check(
      'privacy_requests_details_check',
      sql`char_length(btrim(${t.details})) between 3 and 2000`,
    ),
    check('privacy_requests_due_check', sql`${t.dueOn} >= ${t.receivedOn}`),
    check(
      'privacy_requests_answer_check',
      sql`${t.answer} is null or char_length(btrim(${t.answer})) between 3 and 2000`,
    ),
    check(
      'privacy_requests_refused_reason_check',
      sql`${t.refusedReason} is null or char_length(btrim(${t.refusedReason})) between 3 and 500`,
    ),
    // Each state keeps what its step recorded.
    check(
      'privacy_requests_steps_check',
      sql`(${t.state} = 'received' or ${t.handledBy} is not null)
          and ((${t.state} = 'answered') = (${t.answer} is not null))
          and ((${t.state} = 'refused') = (${t.refusedReason} is not null))
          and ((${t.state} in ('answered', 'refused')) = (${t.closedAt} is not null))`,
    ),
    // Only an access request is answered by an export, and only an erasure request erases.
    check(
      'privacy_requests_export_check',
      sql`(${t.kind} = 'access' or (${t.exportRequestedAt} is null and ${t.exportFileId} is null))
          and ((${t.exportRequestedAt} is null) = (${t.exportRequestedFileId} is null))
          and ((${t.exportFileId} is null) = (${t.exportExpiresAt} is null))
          and ((${t.exportFileId} is null) = (${t.exportCounts} is null))
          and (${t.exportFileId} is null or ${t.exportRequestedAt} is not null)`,
    ),
    check(
      'privacy_requests_erasure_check',
      sql`(${t.kind} = 'erasure' or ${t.erasedAt} is null)
          and ((${t.erasedAt} is null) = (${t.erasureJson} is null))`,
    ),
    check('privacy_requests_ready_check', sql`${t.readyAt} is null or ${t.erasedAt} is not null`),
    // The register, open first by the day each is due, and every request newest first.
    index('privacy_requests_list_idx').on(t.entityId, t.state, t.dueOn, t.id),
    index('privacy_requests_entity_received_idx').on(t.entityId, t.receivedOn.desc(), t.id.desc()),
    index('privacy_requests_opportunity_idx')
      .on(t.opportunityId)
      .where(sql`${t.opportunityId} is not null`),
    index('privacy_requests_contact_idx')
      .on(t.contactId)
      .where(sql`${t.contactId} is not null`),
    index('privacy_requests_employee_idx')
      .on(t.employeeId)
      .where(sql`${t.employeeId} is not null`),
    index('privacy_requests_export_file_idx')
      .on(t.exportFileId)
      .where(sql`${t.exportFileId} is not null`),
    index('privacy_requests_handled_by_idx')
      .on(t.handledBy)
      .where(sql`${t.handledBy} is not null`),
  ],
);

/**
 * A breach of personal data the company found (BLUEPRINT §7.5, SECURITY §5): when, what happened
 * and how many records it touched, by when the Data Protection Board and the people affected are
 * to be told (each a named default pending legal advice, `WORKSHOP_DEFAULTS.privacy`) and when
 * they were, and each step of the response in `steps_json` (`{ at, by, note }`, appended).
 */
export const privacyIncidents = pgTable(
  'privacy_incidents',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    detectedAt: timestamp('detected_at', { withTimezone: true }).notNull(),
    nature: text('nature').notNull(),
    recordsAffected: integer('records_affected').notNull(),
    boardDueAt: timestamp('board_due_at', { withTimezone: true }).notNull(),
    peopleDueAt: timestamp('people_due_at', { withTimezone: true }).notNull(),
    boardNotifiedAt: timestamp('board_notified_at', { withTimezone: true }),
    peopleNotifiedAt: timestamp('people_notified_at', { withTimezone: true }),
    stepsJson: jsonb('steps_json')
      .notNull()
      .default(sql`'[]'::jsonb`),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    /** fu-phone-empty: the lost phone the incident is about, set as it is recorded or never. */
    mobileDeviceId: uuid('mobile_device_id').references(() => mobileDevices.id),
    /**
     * When that phone said it was empty, which closes the incident's step for it: copied from the
     * phone's row by the triggers of the custom migration, whichever of the two comes second.
     */
    phoneEmptiedAt: timestamp('phone_emptied_at', { withTimezone: true }),
    ...timestamps,
    ...actorsRequired,
  },
  (t) => [
    check(
      'privacy_incidents_nature_check',
      sql`char_length(btrim(${t.nature})) between 3 and 2000`,
    ),
    check('privacy_incidents_records_check', sql`${t.recordsAffected} between 0 and 1000000`),
    check(
      'privacy_incidents_due_check',
      sql`${t.boardDueAt} >= ${t.detectedAt} and ${t.peopleDueAt} >= ${t.detectedAt}`,
    ),
    check(
      'privacy_incidents_notified_check',
      sql`(${t.boardNotifiedAt} is null or ${t.boardNotifiedAt} >= ${t.detectedAt})
          and (${t.peopleNotifiedAt} is null or ${t.peopleNotifiedAt} >= ${t.detectedAt})`,
    ),
    check(
      'privacy_incidents_steps_check',
      sql`jsonb_typeof(${t.stepsJson}) = 'array' and jsonb_array_length(${t.stepsJson}) <= 200`,
    ),
    // The register, newest first.
    index('privacy_incidents_entity_detected_idx').on(t.entityId, t.detectedAt.desc(), t.id.desc()),
    // fu-phone-empty: one open incident a phone in each company, so two people who answer the same
    // notice make one; and the incidents of a phone, for the word that it is empty.
    uniqueIndex('privacy_incidents_open_phone_idx')
      .on(t.mobileDeviceId, t.entityId)
      .where(sql`${t.mobileDeviceId} is not null and ${t.closedAt} is null`),
    index('privacy_incidents_phone_idx')
      .on(t.mobileDeviceId)
      .where(sql`${t.mobileDeviceId} is not null`),
    check(
      'privacy_incidents_phone_check',
      sql`${t.phoneEmptiedAt} is null or ${t.mobileDeviceId} is not null`,
    ),
  ],
);

/**
 * Each company's grievance officer, as the client names them (BLUEPRINT §7.5): shown on the
 * privacy notice and the landing page once set, and never before. One row per company.
 */
export const privacyContacts = pgTable(
  'privacy_contacts',
  {
    entityId: smallint('entity_id')
      .primaryKey()
      .references(() => entities.id),
    name: text('name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').notNull(),
    ...timestamps,
    ...actorsRequired,
  },
  (t) => [
    check('privacy_contacts_name_check', sql`char_length(btrim(${t.name})) between 2 and 120`),
    check(
      'privacy_contacts_email_check',
      sql`char_length(${t.email}) between 3 and 254 and ${t.email} ~ '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$'`,
    ),
    check('privacy_contacts_phone_check', sql`${t.phone} ~ '^\\+[1-9][0-9]{6,14}$'`),
  ],
);

/**
 * The records of an erasure request that needed a decision or have to wait
 * (docs/runs/phase7/fu-erase-own.md): on a customer several people share, what nothing shows to be
 * the asker's or another's, with the choice to erase or keep it (`PRIVACY_ITEM_KINDS`); and what
 * an order under way still stands on, erased or kept when that order closes. And of an access
 * request, the chats with no customer that somebody else may have written in, with whether each is
 * the asker's. Ids only. Written by `app.choose_privacy_items()`, `app.choose_privacy_copy_chat()`
 * and `app.erase_privacy_subject()` alone.
 */
export const privacyRequestItems = pgTable(
  'privacy_request_items',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    requestId: uuid('request_id').notNull(),
    kind: text('kind').notNull(),
    /** The record of that kind; no key, since what is erased may be gone. */
    recordId: uuid('record_id').notNull(),
    choice: text('choice'),
    /**
     * What the record said when the choice was made, as one word (`app.privacy_item_said()`): one
     * that says something else since is asked about again. Gone once the erasure is done.
     */
    said: text('said'),
    /** The order under way the record waits for, in whichever company; done when it is settled. */
    orderId: uuid('order_id').references(() => salesOrders.id),
    doneAt: timestamp('done_at', { withTimezone: true }),
    ...timestamps,
    ...actorsRequired,
  },
  (t) => [
    foreignKey({
      name: 'privacy_request_items_request_fk',
      columns: [t.requestId, t.entityId],
      foreignColumns: [privacyRequests.id, privacyRequests.entityId],
    }),
    unique('privacy_request_items_record_unique').on(t.requestId, t.kind, t.recordId),
    index('privacy_request_items_order_idx')
      .on(t.orderId)
      .where(sql`${t.orderId} is not null`),
    check(
      'privacy_request_items_kind_check',
      sql`${t.kind} in ('customer', 'lead', 'site', 'note', 'task', 'document', 'upload', 'chat', 'call', 'enquiry_note', 'quote')`,
    ),
    check(
      'privacy_request_items_choice_check',
      sql`${t.choice} in ('erase', 'keep', 'theirs', 'not_theirs')`,
    ),
    // A row is there for a choice, for an order, or for both.
    check(
      'privacy_request_items_why_check',
      sql`(${t.choice} is not null or ${t.orderId} is not null)
          and (${t.doneAt} is null or ${t.orderId} is not null)`,
    ),
  ],
);
