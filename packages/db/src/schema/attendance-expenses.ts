import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { customerSites } from './accounts';
import { actorsRequired, archivable, timestamps } from './columns';
import { entities } from './entities';
import { expenseReimbursements } from './expense-approval';
import { files } from './files';
import { employees } from './hr';
import { principals } from './principals';
import { projects } from './projects';

// F4 attendance and expense capture (docs/03-roadmap-appendix/phase4.md §8.5, DATABASE §6.7 and
// §6.8). A person's check-ins and claims are their own, through their `employees` row in the
// company; approval, regularisation and the export are Phase 5's. The policies are in the custom
// migration beside this table's.

const money = (name: string) => numeric(name, { precision: 14, scale: 2 });
const coordinate = (name: string) => numeric(name, { precision: 9, scale: 6 });

/**
 * An office or hub people check in at: its point and the radius of its geofence. Kept by HR; none
 * until the client names them (HR-1), when every office check-in is marked for review.
 */
export const attendanceSites = pgTable(
  'attendance_sites',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    name: text('name').notNull(),
    kind: text('kind').notNull(),
    lat: coordinate('lat').notNull(),
    lng: coordinate('lng').notNull(),
    radiusM: integer('radius_m').notNull(),
    ...archivable,
    ...timestamps,
    ...actorsRequired,
  },
  (t) => [
    unique('attendance_sites_id_entity_unique').on(t.id, t.entityId),
    uniqueIndex('attendance_sites_entity_name_unique')
      .on(t.entityId, sql`lower(${t.name})`)
      .where(sql`${t.archivedAt} is null`),
    check('attendance_sites_name_check', sql`char_length(${t.name}) between 1 and 120`),
    check('attendance_sites_kind_check', sql`${t.kind} in ('office', 'hub')`),
    check('attendance_sites_lat_check', sql`${t.lat} between -90 and 90`),
    check('attendance_sites_lng_check', sql`${t.lng} between -180 and 180`),
    check('attendance_sites_radius_check', sql`${t.radiusM} between 10 and 5000`),
  ],
);

/**
 * One check-in or check-out, append-only: where and when the phone or browser said it was, the
 * fix's accuracy, the selfie, and the distance to the nearest office or hub (an office check-in)
 * or to the visit's site (a site check-in at a project the person is on). Outside the geofence,
 * or with a fix less precise than it, the event is marked for review, never refused; so is one with
 * no place at all, sent by a phone whose location was off, and one at a project whose site is not
 * entered yet, which has no distance to say. A person's check-out of a visit they are checked in at
 * is theirs whatever became of the project or their place on it (`app.attendance_open_visit()`).
 */
export const attendanceEvents = pgTable(
  'attendance_events',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    employeeId: uuid('employee_id').notNull(),
    type: text('type').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    lat: coordinate('lat'),
    lng: coordinate('lng'),
    accuracyM: integer('accuracy_m'),
    attendanceSiteId: uuid('attendance_site_id'),
    projectId: uuid('project_id'),
    customerSiteId: uuid('customer_site_id').references(() => customerSites.id),
    distanceM: integer('distance_m'),
    withinGeofence: boolean('within_geofence').notNull(),
    needsReview: boolean('needs_review').notNull(),
    selfieFileId: uuid('selfie_file_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid('created_by')
      .notNull()
      .references((): AnyPgColumn => principals.id),
  },
  (t) => [
    foreignKey({
      name: 'attendance_events_employee_fk',
      columns: [t.employeeId, t.entityId],
      foreignColumns: [employees.id, employees.entityId],
    }),
    foreignKey({
      name: 'attendance_events_site_fk',
      columns: [t.attendanceSiteId, t.entityId],
      foreignColumns: [attendanceSites.id, attendanceSites.entityId],
    }),
    foreignKey({
      name: 'attendance_events_project_fk',
      columns: [t.projectId, t.entityId],
      foreignColumns: [projects.id, projects.entityId],
    }),
    foreignKey({
      name: 'attendance_events_selfie_fk',
      columns: [t.selfieFileId, t.entityId],
      foreignColumns: [files.id, files.entityId],
    }),
    // One event per selfie: a push retried under a new id is refused, never recorded twice.
    uniqueIndex('attendance_events_selfie_unique').on(t.selfieFileId),
    index('attendance_events_employee_idx').on(t.employeeId, t.occurredAt.desc(), t.id),
    // HR2: a review names its check-in with the company; the company's check-ins waiting for
    // review, oldest first.
    unique('attendance_events_id_entity_unique').on(t.id, t.entityId),
    index('attendance_events_review_queue_idx')
      .on(t.entityId, t.occurredAt, t.id)
      .where(sql`${t.needsReview}`),
    index('attendance_events_site_idx').on(t.attendanceSiteId),
    index('attendance_events_project_idx').on(t.projectId),
    index('attendance_events_customer_site_idx').on(t.customerSiteId),
    check(
      'attendance_events_type_check',
      sql`${t.type} in ('office_in', 'office_out', 'site_in', 'site_out')`,
    ),
    check('attendance_events_lat_check', sql`${t.lat} between -90 and 90`),
    check('attendance_events_lng_check', sql`${t.lng} between -180 and 180`),
    check('attendance_events_accuracy_check', sql`${t.accuracyM} between 0 and 10000`),
    // The place is whole or absent, and with none nothing was measured, so (by the review check)
    // the event is not within the geofence and is for review.
    check(
      'attendance_events_geo_check',
      sql`(${t.lat} is not null and ${t.lng} is not null and ${t.accuracyM} is not null)
          or (${t.lat} is null and ${t.lng} is null and ${t.accuracyM} is null
              and ${t.distanceM} is null and ${t.attendanceSiteId} is null)`,
    ),
    check('attendance_events_distance_check', sql`${t.distanceM} is null or ${t.distanceM} >= 0`),
    // A site check-in names the visit: its project and the project's site; an office one neither.
    // At a project whose site is not entered yet it names the project alone, and no distance.
    check(
      'attendance_events_place_check',
      sql`case when ${t.type} in ('site_in', 'site_out')
               then ${t.projectId} is not null and ${t.attendanceSiteId} is null
                    and (${t.customerSiteId} is not null or ${t.distanceM} is null)
               else ${t.projectId} is null and ${t.customerSiteId} is null end`,
    ),
    // Inside the geofence only with a distance measured; outside it is always for review.
    check(
      'attendance_events_review_check',
      sql`(not ${t.withinGeofence} or ${t.distanceM} is not null)
          and (${t.withinGeofence} or ${t.needsReview})`,
    ),
  ],
);

/**
 * A person's expense claim: its lines, their total and its state (the `expense-claim` machine).
 * Written by the person while it is a draft; submitted once, with a receipt on every line.
 * Approval (`manager_approved_by`, `approved_by`) is Phase 5's.
 */
export const expenseClaims = pgTable(
  'expense_claims',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    employeeId: uuid('employee_id').notNull(),
    state: text('state').notNull().default('draft'),
    total: money('total').notNull().default('0'),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    managerApprovedBy: uuid('manager_approved_by').references((): AnyPgColumn => principals.id),
    approvedBy: uuid('approved_by').references((): AnyPgColumn => principals.id),
    // FN5 (docs/03-roadmap-appendix/phase5.md §8.1): each step's stamp, the rejection with its
    // reason, and the month's reimbursement that paid the claim, set once.
    managerApprovedAt: timestamp('manager_approved_at', { withTimezone: true }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    rejectedBy: uuid('rejected_by').references((): AnyPgColumn => principals.id),
    rejectedAt: timestamp('rejected_at', { withTimezone: true }),
    rejectionReason: text('rejection_reason'),
    reimbursedAt: timestamp('reimbursed_at', { withTimezone: true }),
    reimbursementId: uuid('reimbursement_id'),
    ...timestamps,
    ...actorsRequired,
  },
  (t) => [
    unique('expense_claims_id_entity_unique').on(t.id, t.entityId),
    foreignKey({
      name: 'expense_claims_employee_fk',
      columns: [t.employeeId, t.entityId],
      foreignColumns: [employees.id, employees.entityId],
    }),
    // FN5: the approvers' lists by company, state and day submitted; a run's claims; each stamp
    // tied to the states it belongs to.
    foreignKey({
      name: 'expense_claims_reimbursement_fk',
      columns: [t.reimbursementId, t.entityId],
      foreignColumns: [expenseReimbursements.id, expenseReimbursements.entityId],
    }),
    index('expense_claims_state_idx').on(t.entityId, t.state, t.submittedAt, t.id),
    index('expense_claims_reimbursement_idx').on(t.reimbursementId),
    index('expense_claims_rejected_by_idx').on(t.rejectedBy),
    check(
      'expense_claims_manager_step_check',
      sql`(${t.managerApprovedBy} is null) = (${t.managerApprovedAt} is null)
          and (${t.state} not in ('manager_approved', 'approved', 'reimbursed')
               or ${t.managerApprovedAt} is not null)
          and (${t.state} not in ('draft', 'submitted') or ${t.managerApprovedAt} is null)`,
    ),
    check(
      'expense_claims_approved_check',
      sql`(${t.approvedBy} is null) = (${t.approvedAt} is null)
          and (${t.state} in ('approved', 'reimbursed')) = (${t.approvedAt} is not null)`,
    ),
    check(
      'expense_claims_rejected_check',
      sql`(${t.state} = 'rejected') = (${t.rejectedBy} is not null)
          and (${t.rejectedBy} is null) = (${t.rejectedAt} is null)
          and (${t.rejectedBy} is null) = (${t.rejectionReason} is null)
          and (${t.rejectionReason} is null or char_length(btrim(${t.rejectionReason})) between 3 and 300)`,
    ),
    check(
      'expense_claims_reimbursed_check',
      sql`(${t.state} = 'reimbursed') = (${t.reimbursedAt} is not null)
          and (${t.reimbursedAt} is null) = (${t.reimbursementId} is null)`,
    ),
    index('expense_claims_employee_idx').on(t.employeeId, t.createdAt.desc(), t.id),
    index('expense_claims_manager_idx').on(t.managerApprovedBy),
    index('expense_claims_approver_idx').on(t.approvedBy),
    check(
      'expense_claims_state_check',
      sql`${t.state} in ('draft', 'submitted', 'manager_approved', 'approved', 'rejected', 'reimbursed')`,
    ),
    check('expense_claims_total_check', sql`${t.total} >= 0`),
    check(
      'expense_claims_submitted_check',
      sql`(${t.state} = 'draft') = (${t.submittedAt} is null)`,
    ),
  ],
);

/**
 * One spend on a claim: its category, day, amount and receipt photo, against a project or (with
 * none) overhead. `over_limit` is set from the policy limits once HR-3 gives them.
 */
export const expenseLines = pgTable(
  'expense_lines',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    claimId: uuid('claim_id').notNull(),
    category: text('category').notNull(),
    spentOn: date('spent_on', { mode: 'string' }).notNull(),
    amount: money('amount').notNull(),
    description: text('description').notNull(),
    receiptFileId: uuid('receipt_file_id'),
    projectId: uuid('project_id'),
    overLimit: boolean('over_limit').notNull().default(false),
    // FN5: the policy limit that applied to the line when it was submitted (null: no limit), kept
    // so the approver sees it whatever the defaults become; `over_limit` is the amount above it.
    policyLimit: money('policy_limit'),
    // Set only when the claim is turned down (`app.expense_receipts_release()`): the line keeps its
    // receipt to be read, and the person may claim that receipt again on a new claim.
    receiptReleased: boolean('receipt_released').notNull().default(false),
    ...timestamps,
    ...actorsRequired,
  },
  (t) => [
    foreignKey({
      name: 'expense_lines_claim_fk',
      columns: [t.claimId, t.entityId],
      foreignColumns: [expenseClaims.id, expenseClaims.entityId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'expense_lines_receipt_fk',
      columns: [t.receiptFileId, t.entityId],
      foreignColumns: [files.id, files.entityId],
    }),
    foreignKey({
      name: 'expense_lines_project_fk',
      columns: [t.projectId, t.entityId],
      foreignColumns: [projects.id, projects.entityId],
    }),
    // A receipt is claimed by one line at a time, whatever claim it is on; only a claim turned
    // down, which is never paid, lets its receipts go. The plain index serves the reads by receipt.
    uniqueIndex('expense_lines_receipt_unique')
      .on(t.receiptFileId)
      .where(sql`not ${t.receiptReleased}`),
    index('expense_lines_receipt_idx').on(t.receiptFileId),
    index('expense_lines_claim_idx').on(t.claimId, t.spentOn, t.id),
    index('expense_lines_project_idx').on(t.projectId),
    check(
      'expense_lines_category_check',
      sql`${t.category} in ('travel', 'fuel', 'food', 'site_purchase')`,
    ),
    check('expense_lines_amount_check', sql`${t.amount} > 0`),
    check('expense_lines_description_check', sql`char_length(${t.description}) between 2 and 200`),
    // FN5: flagged exactly when the amount is above the limit that applied.
    check(
      'expense_lines_over_limit_check',
      sql`${t.overLimit} = coalesce(${t.amount} > ${t.policyLimit}, false)`,
    ),
    check(
      'expense_lines_policy_limit_check',
      sql`${t.policyLimit} is null or ${t.policyLimit} >= 0`,
    ),
  ],
);
