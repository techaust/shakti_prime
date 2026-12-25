import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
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
import { entities } from './entities';

/**
 * A stored file (docs/05-database.md §6.10): the bytes live in the file store under `bucket` and
 * `key`, this row records what they are. `purpose` (the `FILE_PURPOSES` of the contracts) decides
 * who may create and read the row, through `app.file_purpose_grant()`, the one place the mapping
 * lives in SQL (mirrored by `packages/domain/src/files/purposes.ts`). An upload is `pending` until
 * its bytes land, then passes the checks (`scanning`, `scanned` or `not_scanned`) before it is
 * `ready` or `rejected`; an import file is stored as `ready`.
 */
export const files = pgTable(
  'files',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    purpose: text('purpose').notNull(),
    bucket: text('bucket').notNull(),
    key: text('key').notNull(),
    name: text('name').notNull(),
    contentType: text('content_type').notNull(),
    size: integer('size').notNull(),
    sha256: text('sha256').notNull(),
    status: text('status').notNull().default('pending'),
    scanResult: jsonb('scan_result'),
    /**
     * When the bytes were deleted from the store and the row kept for the trail: an import file
     * once its job no longer needs it (audit SEC-1). A deleted file is never opened or read.
     */
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    /**
     * J3: the customer a `customer_document` was uploaded for, set when the upload begins and never
     * changed; the document is filed against this customer alone (`file_customer_mismatch`).
     */
    accountId: uuid('account_id').references(() => accounts.id),
    /**
     * DP1: a file a privacy erasure or the clean-up of old customers deleted whose bytes the store
     * has still to delete, in any company; the erasure's worker and the hourly files sweep delete
     * them and clear the mark.
     */
    bytesPending: boolean('bytes_pending').notNull().default(false),
    /**
     * F3 (FLD-01): when and where a field photo was taken, as the phone read them, set when the
     * upload begins and never changed; only on the field photo purposes. A photo taken with
     * location off or with no fix has its time and no position.
     */
    capturedAt: timestamp('captured_at', { withTimezone: true }),
    capturedLat: numeric('captured_lat', { precision: 9, scale: 6 }),
    capturedLng: numeric('captured_lng', { precision: 9, scale: 6 }),
    capturedAccuracyM: integer('captured_accuracy_m'),
    ...timestamps,
    ...actorsRequired,
  },
  (t) => [
    check(
      'files_purpose_check',
      sql`${t.purpose} in ('job_photo', 'survey_photo', 'qc_photo', 'receipt', 'signature', 'selfie', 'customer_document', 'import', 'quote_pdf', 'signed_quote', 'entity_logo', 'letterhead', 'print_proof', 'knowledge', 'consent_evidence', 'call_recording', 'whatsapp_media', 'call_transcript', 'vendor_quote', 'label_sheet', 'package_label_sheet', 'proforma_pdf', 'purchase_order_pdf', 'arrival_photo', 'challan_pdf', 'attendance_selfie', 'expense_receipt', 'discom_pack_pdf', 'privacy_export', 'role_guide', 'handover_kit_pdf', 'salary_sheet')`,
    ),
    check(
      'files_status_check',
      sql`${t.status} in ('pending', 'scanning', 'scanned', 'not_scanned', 'masked', 'ready', 'rejected')`,
    ),
    check('files_size_check', sql`${t.size} > 0`),
    // J3: a customer document names its customer; no other file names one.
    check(
      'files_account_check',
      sql`(${t.purpose} = 'customer_document') = (${t.accountId} is not null)`,
    ),
    // A package label's file names its own bytes and no other: the files sweep deletes what the key
    // of such a row names (`app.package_labels_due()`), so no row can offer it another paper's.
    check(
      'files_package_label_key_check',
      sql`${t.purpose} <> 'package_label_sheet' or ${t.key} = ${t.entityId}::text || '/package_label_sheet/' || ${t.id}::text || '.pdf'`,
    ),
    // Nor is it ever replaced by a newer one, or the sweep of replaced files, whose hour is far
    // shorter, could be offered it (`app.retired_files_due()`).
    check(
      'files_package_label_never_replaced_check',
      sql`${t.purpose} <> 'package_label_sheet' or (${t.scanResult} ->> 'rejectReason') is distinct from 'file_replaced'`,
    ),
    // Only a photo or signature a person took for a record is ever dropped because no record names it
    // (`app.unused_files_retire()`), so the sweep of those can be offered no other file.
    check(
      'files_unused_purpose_check',
      sql`(${t.scanResult} ->> 'rejectReason') is distinct from 'file_unused' or ${t.purpose} in ('survey_photo', 'qc_photo', 'arrival_photo', 'signature', 'attendance_selfie', 'expense_receipt')`,
    ),
    check('files_bytes_pending_check', sql`not ${t.bytesPending} or ${t.deletedAt} is not null`),
    check('files_sha256_check', sql`${t.sha256} ~ '^[0-9a-f]{64}$'`),
    // F3: a place and time only on a field photo; a position whole and on the globe, an accuracy
    // only with a position.
    check(
      'files_captured_check',
      sql`(${t.capturedAt} is null or ${t.purpose} in ('survey_photo', 'qc_photo', 'arrival_photo', 'signature'))
          and (${t.capturedLat} is null) = (${t.capturedLng} is null)
          and (${t.capturedLat} is null or ${t.capturedAt} is not null)
          and (${t.capturedAccuracyM} is null or ${t.capturedLat} is not null)
          and (${t.capturedLat} is null or ${t.capturedLat} between -90 and 90)
          and (${t.capturedLng} is null or ${t.capturedLng} between -180 and 180)
          and (${t.capturedAccuracyM} is null or ${t.capturedAccuracyM} between 0 and 100000)`,
    ),
    check('files_name_length_check', sql`char_length(${t.name}) between 1 and 200`),
    unique('files_bucket_key_unique').on(t.bucket, t.key),
    // The target of the composite keys of rows that use a file (docs/05-database.md §2).
    unique('files_id_entity_unique').on(t.id, t.entityId),
    // A company's latest file of a purpose (its logo, its letterhead); it leads with `entity_id`, so
    // it also serves the company foreign key and every read by company (DATA-8).
    index('files_entity_purpose_created_idx').on(t.entityId, t.purpose, t.createdAt.desc()),
    // The sweep of abandoned uploads: the oldest of the uploads still pending.
    index('files_pending_created_idx')
      .on(t.entityId, t.createdAt)
      .where(sql`${t.status} = 'pending'`),
    // DP1: the files an erasure or the clean-up deleted whose bytes the store has still to delete, by company.
    index('files_bytes_pending_idx')
      .on(t.entityId, t.createdAt)
      .where(sql`${t.bytesPending}`),
    // The retired files' sweep: a company's files replaced by a newer one whose bytes are not yet
    // recorded deleted, oldest first.
    index('files_retired_kept_idx')
      .on(t.entityId, t.createdAt)
      .where(
        sql`${t.status} = 'rejected' and ${t.deletedAt} is null and ${t.scanResult} ->> 'rejectReason' = 'file_replaced'`,
      ),
    // The same sweep's check that no live file was made from an upload kept under the retired key.
    index('files_original_key_idx')
      .on(t.bucket, sql`(${t.scanResult} ->> 'originalKey')`)
      .where(sql`${t.scanResult} ->> 'originalKey' is not null`),
    // The package labels' sweep: a company's package label files whose bytes are still stored.
    index('files_package_label_kept_idx')
      .on(t.entityId, t.createdAt)
      .where(sql`${t.purpose} = 'package_label_sheet' and ${t.deletedAt} is null`),
    // The pass over the photos and signatures no record names: a company's checked ones in the order
    // they came, so a pass goes on from where the last one stopped (`app.unused_files_retire()`).
    index('files_field_ready_idx')
      .on(t.entityId, t.createdAt, t.id)
      .where(
        sql`${t.purpose} in ('survey_photo', 'qc_photo', 'arrival_photo', 'signature', 'attendance_selfie', 'expense_receipt') and ${t.status} = 'ready' and ${t.deletedAt} is null`,
      ),
    // And those it dropped whose bytes are not yet recorded deleted.
    index('files_unused_kept_idx')
      .on(t.entityId, t.createdAt)
      .where(
        sql`${t.status} = 'rejected' and ${t.deletedAt} is null and ${t.scanResult} ->> 'rejectReason' = 'file_unused'`,
      ),
    // The import purge: a company's import files whose bytes are still stored, oldest first.
    index('files_import_kept_idx')
      .on(t.entityId, t.createdAt)
      .where(sql`${t.purpose} = 'import' and ${t.deletedAt} is null`),
    // J3: the customer's foreign key, and the uploads of a customer's documents.
    index('files_account_idx')
      .on(t.accountId)
      .where(sql`${t.accountId} is not null`),
    // The recordings' sweep: call recordings still stored, oldest first, across the companies.
    index('files_call_recording_kept_idx')
      .on(t.createdAt)
      .where(sql`${t.purpose} = 'call_recording' and ${t.deletedAt} is null`),
    // F4: the selfies' sweep, selfies still stored, oldest first, across the companies.
    index('files_attendance_selfie_kept_idx')
      .on(t.createdAt)
      .where(sql`${t.purpose} = 'attendance_selfie' and ${t.deletedAt} is null`),
    // G4: the field photos still in their checks, and those refused, for `field.uploads_pending`
    // (`app.field_alert_counts()`), across the companies.
    index('files_field_checking_idx')
      .on(t.createdAt)
      .where(
        sql`${t.purpose} in ('survey_photo', 'qc_photo', 'arrival_photo', 'signature', 'attendance_selfie', 'expense_receipt') and ${t.status} in ('pending', 'scanning', 'scanned', 'not_scanned', 'masked')`,
      ),
    index('files_field_refused_idx')
      .on(t.updatedAt)
      .where(
        sql`${t.purpose} in ('survey_photo', 'qc_photo', 'arrival_photo', 'signature', 'attendance_selfie', 'expense_receipt') and ${t.status} = 'rejected'`,
      ),
  ],
);
