import { appSchema, tableSchema } from '@nozbe/watermelondb';
import type { TableSchemaSpec } from '@nozbe/watermelondb/Schema';

/**
 * The field app's offline store (ADR 0012, docs/03-roadmap-appendix/phase4.md §7.4): one table per
 * collection the server sends, each record kept whole as the server's JSON (`record`, checked
 * against its contract as it arrives) with the few columns the screens look records up by, and the
 * outbox of commands made offline. A record's id is the server's; an outbox row's is a UUIDv7 made
 * on the phone, and each keeps whose command it is, so a shared phone sends each person's own. A
 * later slice adds its collection's table here with a schema migration. Version 3 is F3's.
 */
export const SYNC_TABLES = {
  projects: 'projects',
  projectMilestones: 'project_milestones',
  customerSites: 'customer_sites',
  reference: 'reference',
  outbox: 'outbox',
  // F4 attendance and expense capture.
  attendanceSites: 'attendance_sites',
  expenseClaims: 'expense_claims',
  photos: 'photos',
  // F3 field jobs in the app.
  scheduleSlots: 'schedule_slots',
  checklists: 'checklists',
  qcInspections: 'qc_inspections',
  surveys: 'surveys',
  surveyPhotos: 'survey_photos',
  materialIssues: 'material_issues',
  signatures: 'project_signatures',
  attendanceEvents: 'attendance_events',
} as const;

/** Kept beside the tables: when the last sync ended, and whose records the store holds. */
export const LAST_SYNC_KEY = 'sync.lastSyncedAt';
export const OWNER_KEY = 'sync.owner';

const record = [
  { name: 'record', type: 'string' },
  { name: 'changed_at', type: 'string' },
] as const;

/**
 * F4: the offices and hubs, the person's expense claims with their lines, and the photos taken on
 * the phone (a check-in's selfie, a receipt), each kept here with its place and time until it is
 * uploaded; a command that names a photo waits in the outbox until the photo has the office's id.
 */
export const F4_TABLES: readonly TableSchemaSpec[] = [
  { name: SYNC_TABLES.attendanceSites, columns: [...record] },
  {
    name: SYNC_TABLES.expenseClaims,
    columns: [...record, { name: 'state', type: 'string', isIndexed: true }],
  },
  {
    name: SYNC_TABLES.photos,
    columns: [
      { name: 'owner', type: 'string', isIndexed: true },
      // `attendance_selfie` or `expense_receipt`
      { name: 'purpose', type: 'string' },
      { name: 'entity_id', type: 'number' },
      { name: 'uri', type: 'string' },
      { name: 'name', type: 'string' },
      { name: 'content_type', type: 'string' },
      { name: 'size', type: 'number' },
      { name: 'sha256', type: 'string' },
      { name: 'taken_at', type: 'string' },
      { name: 'lat', type: 'number', isOptional: true },
      { name: 'lng', type: 'number', isOptional: true },
      // The office's file id as `/files/presign` answered it, kept before the bytes are sent.
      { name: 'upload_file_id', type: 'string', isOptional: true },
      // The bytes reached the store under that file: a later try goes straight to `complete`.
      { name: 'sent', type: 'boolean' },
      // The photo's own key for `/files/:id/complete`, the same on every try.
      { name: 'complete_key', type: 'string' },
      // The office's file id once uploaded and completed; empty until then.
      { name: 'file_id', type: 'string', isOptional: true },
    ],
  },
];

/**
 * F3: the person's visits, the checklists of their jobs' steps, the quality checks, the surveys
 * and their photos, and the deliveries to their jobs, each kept whole as the office sent it with
 * the columns the job screens look them up by; and the customers' signatures taken on this phone,
 * kept here (the phone's own) with the photo that holds each.
 */
export const F3_TABLES: readonly TableSchemaSpec[] = [
  {
    name: SYNC_TABLES.scheduleSlots,
    columns: [
      ...record,
      { name: 'project_id', type: 'string', isIndexed: true },
      { name: 'starts_at', type: 'string', isIndexed: true },
    ],
  },
  { name: SYNC_TABLES.checklists, columns: [...record] },
  {
    name: SYNC_TABLES.qcInspections,
    columns: [...record, { name: 'project_id', type: 'string', isIndexed: true }],
  },
  {
    name: SYNC_TABLES.surveys,
    columns: [...record, { name: 'project_id', type: 'string', isIndexed: true }],
  },
  {
    name: SYNC_TABLES.surveyPhotos,
    columns: [...record, { name: 'survey_id', type: 'string', isIndexed: true }],
  },
  {
    name: SYNC_TABLES.materialIssues,
    columns: [...record, { name: 'project_id', type: 'string', isIndexed: true }],
  },
  {
    name: SYNC_TABLES.signatures,
    columns: [
      { name: 'owner', type: 'string', isIndexed: true },
      { name: 'project_id', type: 'string', isIndexed: true },
      { name: 'signer_name', type: 'string' },
      // The local id of the photo that holds the drawn signature (`photos`).
      { name: 'photo_id', type: 'string' },
      { name: 'recorded_at', type: 'string' },
    ],
  },
];

/** The person's own check-ins of today and yesterday, as the office recorded them (version 5). */
export const ATTENDANCE_EVENTS_TABLE: TableSchemaSpec = {
  name: SYNC_TABLES.attendanceEvents,
  columns: [...record, { name: 'occurred_at', type: 'string', isIndexed: true }],
};

/** F3: how far off a photo's position may be, in metres, as the phone read it. */
export const PHOTO_ACCURACY_COLUMN = {
  name: 'accuracy_m',
  type: 'number',
  isOptional: true,
} as const;

/**
 * Why a photo just kept is not sent yet (`last_reason`): its place is still being found, and the
 * office takes a photo's place with the photo only. The upload waits this long at most (the phone
 * looks for 15 seconds, `capture/device.tsx`), so an app closed meanwhile sends it with none.
 */
export const AWAITING_PLACE = 'awaiting_place';
export const PLACE_WAIT_MS = 60_000;

/**
 * F5: a photo's place in the uploader's queue, so an upload resumes after the app is closed or
 * killed: the key `/files/presign` is called with (the photo's own id until a new file is begun),
 * when the address it answered ends, how many tries failed, when the next may start, why the last
 * one stopped (`photo_missing` when the phone no longer has the photo), and when the file under
 * the key began (the files sweep refuses only an upload a day old).
 */
export const PHOTO_UPLOAD_COLUMNS = [
  { name: 'upload_key', type: 'string', isOptional: true },
  { name: 'expires_at', type: 'number', isOptional: true },
  { name: 'tries', type: 'number', isOptional: true },
  { name: 'next_try_at', type: 'number', isOptional: true },
  { name: 'last_reason', type: 'string', isOptional: true },
  { name: 'began_at', type: 'number', isOptional: true },
] as const;

/** F4: the local ids of the photos an outbox command names, as JSON; it waits until each has an id. */
export const OUTBOX_PHOTOS_COLUMN = { name: 'photos', type: 'string', isOptional: true } as const;

/**
 * F3: the record an outbox command belongs to (a survey photo's survey): while the command is in
 * the outbox, that record's later commands wait behind it (the survey's submit behind its photos).
 */
export const OUTBOX_PARENT_COLUMN = {
  name: 'parent_id',
  type: 'string',
  isOptional: true,
} as const;

export const fieldSchema = appSchema({
  version: 5,
  tables: [
    tableSchema({
      name: SYNC_TABLES.projects,
      columns: [...record, { name: 'state', type: 'string', isIndexed: true }],
    }),
    tableSchema({
      name: SYNC_TABLES.projectMilestones,
      columns: [...record, { name: 'project_id', type: 'string', isIndexed: true }],
    }),
    tableSchema({ name: SYNC_TABLES.customerSites, columns: [...record] }),
    tableSchema({
      name: SYNC_TABLES.reference,
      columns: [...record, { name: 'kind', type: 'string', isIndexed: true }],
    }),
    tableSchema({
      name: SYNC_TABLES.outbox,
      columns: [
        { name: 'seq', type: 'number', isIndexed: true },
        // Whose command it is (the email signed in when it was made): only they send or settle it.
        { name: 'owner', type: 'string', isIndexed: true },
        { name: 'record_id', type: 'string', isIndexed: true },
        { name: 'collection', type: 'string' },
        { name: 'name', type: 'string' },
        { name: 'input', type: 'string' },
        { name: 'idempotency_key', type: 'string' },
        { name: 'client_time', type: 'string' },
        // pending, conflict or rejected
        { name: 'status', type: 'string', isIndexed: true },
        { name: 'reason', type: 'string', isOptional: true },
        { name: 'server', type: 'string', isOptional: true },
        // The fields of an edit the server kept as it has them (`field_newer_on_server`), as JSON.
        { name: 'kept', type: 'string', isOptional: true },
        { name: 'attempts', type: 'number' },
        OUTBOX_PHOTOS_COLUMN,
        OUTBOX_PARENT_COLUMN,
      ],
    }),
    // Version 2's tables as F4 made them; F3 adds the photo's accuracy (version 3), F5 its place
    // in the uploader's queue (version 4).
    ...F4_TABLES.map((table) =>
      tableSchema(
        table.name === SYNC_TABLES.photos
          ? {
              ...table,
              columns: [...table.columns, PHOTO_ACCURACY_COLUMN, ...PHOTO_UPLOAD_COLUMNS],
            }
          : table,
      ),
    ),
    ...F3_TABLES.map((table) => tableSchema(table)),
    tableSchema(ATTENDANCE_EVENTS_TABLE),
  ],
});
