import { sql } from 'drizzle-orm';
import {
  check,
  date,
  foreignKey,
  index,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { attendanceEvents } from './attendance-expenses';
import { timestamps } from './columns';
import { entities } from './entities';
import { employees } from './hr';
import { principals } from './principals';

// HR2 attendance review and regularisation (docs/03-roadmap-appendix/phase5.md §7.4, DATABASE
// §6.8). F4's check-ins are append-only, so a decision on one under review is recorded beside it,
// and a day is corrected by a request that changes it only once approved; the check-ins
// themselves never change. The policies, the guard and the definers are in the custom migration
// beside these tables'.

/**
 * A request to correct one day of a person's attendance: the check-in or check-out time it should
 * have had (or both), with a reason. Its state follows the `regularisation` machine; once
 * approved, its times replace the day's first check-in or last check-out, and the newest approved
 * request of a day counts.
 */
export const regularisations = pgTable(
  'regularisations',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    employeeId: uuid('employee_id').notNull(),
    onDate: date('on_date', { mode: 'string' }).notNull(),
    checkInAt: timestamp('check_in_at', { withTimezone: true }),
    checkOutAt: timestamp('check_out_at', { withTimezone: true }),
    reason: text('reason').notNull(),
    state: text('state').notNull().default('requested'),
    requestedBy: uuid('requested_by')
      .notNull()
      .references((): AnyPgColumn => principals.id),
    decidedBy: uuid('decided_by').references((): AnyPgColumn => principals.id),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decisionNote: text('decision_note'),
    ...timestamps,
    updatedBy: uuid('updated_by').references((): AnyPgColumn => principals.id),
  },
  (t) => [
    unique('regularisations_id_entity_unique').on(t.id, t.entityId),
    foreignKey({
      name: 'regularisations_employee_fk',
      columns: [t.employeeId, t.entityId],
      foreignColumns: [employees.id, employees.entityId],
    }),
    // The waiting list of a company, by day.
    index('regularisations_waiting_idx').on(t.entityId, t.state, t.onDate, t.id),
    // A person's requests over a month.
    index('regularisations_employee_idx').on(t.employeeId, t.onDate),
    // At most one waiting request per person and day.
    uniqueIndex('regularisations_one_waiting')
      .on(t.employeeId, t.onDate)
      .where(sql`${t.state} = 'requested'`),
    check(
      'regularisations_state_check',
      sql`${t.state} in ('requested', 'approved', 'rejected', 'cancelled')`,
    ),
    check(
      'regularisations_decided_check',
      sql`(${t.state} = 'requested') = (${t.decidedBy} is null and ${t.decidedAt} is null)`,
    ),
    // A note on the decision is a rejection's, and a rejection always has one.
    check(
      'regularisations_rejected_check',
      sql`(${t.state} = 'rejected') = (${t.decisionNote} is not null)`,
    ),
    check(
      'regularisations_times_check',
      sql`${t.checkInAt} is not null or ${t.checkOutAt} is not null`,
    ),
    check(
      'regularisations_order_check',
      sql`${t.checkInAt} is null or ${t.checkOutAt} is null or ${t.checkInAt} < ${t.checkOutAt}`,
    ),
    check('regularisations_reason_check', sql`char_length(${t.reason}) between 3 and 300`),
    check(
      'regularisations_decision_note_check',
      sql`${t.decisionNote} is null or char_length(${t.decisionNote}) between 3 and 300`,
    ),
  ],
);

/**
 * The decision on one check-in F4 marked for review, append-only and final: an accepted check-in
 * counts, a rejected one never does. A wrong decision is corrected by regularising the day.
 */
export const attendanceEventReviews = pgTable(
  'attendance_event_reviews',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    eventId: uuid('event_id').notNull(),
    decision: text('decision').notNull(),
    note: text('note'),
    decidedBy: uuid('decided_by')
      .notNull()
      .references((): AnyPgColumn => principals.id),
    decidedAt: timestamp('decided_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'attendance_event_reviews_event_fk',
      columns: [t.eventId, t.entityId],
      foreignColumns: [attendanceEvents.id, attendanceEvents.entityId],
    }),
    // One decision per check-in.
    uniqueIndex('attendance_event_reviews_event_unique').on(t.eventId),
    check(
      'attendance_event_reviews_decision_check',
      sql`${t.decision} in ('accepted', 'rejected')`,
    ),
    check(
      'attendance_event_reviews_note_check',
      sql`${t.note} is null or char_length(${t.note}) between 3 and 300`,
    ),
    check(
      'attendance_event_reviews_rejected_check',
      sql`${t.decision} <> 'rejected' or ${t.note} is not null`,
    ),
  ],
);
