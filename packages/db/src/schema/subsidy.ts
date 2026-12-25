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
import { actorsRequired, timestamps } from './columns';
import { entities } from './entities';
import { principals } from './principals';
import { projects } from './projects';

/** The stages of the PM Surya Ghar flow (`project_surya_ghar` machine, BLUEPRINT §8.5). */
const SUBSIDY_STAGES = sql.raw(
  `('survey', 'load_enhancement', 'portal_registration', 'feasibility', 'agreement', 'material', ` +
    `'installation', 'qc', 'net_metering', 'dbt_tracking', 'completed', 'cancelled')`,
);

/** The stages that wait for an approval from the portal or the DISCOM (`subsidy_gate`). */
const SUBSIDY_GATES = sql.raw(`('portal_registration', 'feasibility', 'net_metering')`);

/**
 * A PM Surya Ghar project's application (docs/03-roadmap-appendix/phase4.md §5, §7.1, PRD PRJ-02):
 * one per project, opened when the project is drafted or first opened. `state` is the stage of the
 * `project_surya_ghar` machine; the project's own state stays `active` until the flow completes
 * or is cancelled. The portal's and the DISCOM's numbers and dates are typed by hand (question 3
 * (a)). `sanctioned_load_kw` is locked when feasibility is approved: `app.subsidy_applications_guard()`
 * sets `sanctioned_load_locked_at` then and refuses any change of the load afterwards.
 */
export const subsidyApplications = pgTable(
  'subsidy_applications',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    projectId: uuid('project_id').notNull(),
    state: text('state').notNull().default('survey'),
    stateChangedAt: timestamp('state_changed_at', { withTimezone: true }).notNull().defaultNow(),
    /** The survey found the sanctioned load too low for the system: the load is enhanced first. */
    loadEnhancementRequired: boolean('load_enhancement_required').notNull().default(false),
    /** The national portal's application number. */
    portalApplicationNo: text('portal_application_no'),
    /** The customer's electricity consumer number with the DISCOM. */
    consumerNo: text('consumer_no'),
    /** The distribution company, by name, as the customer's bill shows it. */
    discom: text('discom'),
    sanctionedLoadKw: numeric('sanctioned_load_kw', { precision: 8, scale: 2 }),
    /** Set by the guard when feasibility is approved; the load never changes afterwards. */
    sanctionedLoadLockedAt: timestamp('sanctioned_load_locked_at', { withTimezone: true }),
    /** The dates the portal shows. */
    registeredOn: date('registered_on'),
    feasibilityApprovedOn: date('feasibility_approved_on'),
    netMeterInstalledOn: date('net_meter_installed_on'),
    inspectedOn: date('inspected_on'),
    subsidyCreditedOn: date('subsidy_credited_on'),
    cancelReason: text('cancel_reason'),
    ...timestamps,
    ...actorsRequired,
  },
  (t) => [
    unique('subsidy_applications_project_unique').on(t.projectId),
    // The key the gates point at, so they stay with the application's project and company.
    unique('subsidy_applications_id_project_entity_unique').on(t.id, t.projectId, t.entityId),
    foreignKey({
      name: 'subsidy_applications_project_fk',
      columns: [t.projectId, t.entityId],
      foreignColumns: [projects.id, projects.entityId],
    }),
    // Papers and approvals, and By step: the company's applications by stage.
    index('subsidy_applications_entity_state_idx').on(t.entityId, t.state, t.stateChangedAt),
    check('subsidy_applications_state_check', sql`${t.state} in ${SUBSIDY_STAGES}`),
    check(
      'subsidy_applications_load_check',
      sql`${t.sanctionedLoadKw} is null or ${t.sanctionedLoadKw} > 0`,
    ),
    // A locked load is a recorded one.
    check(
      'subsidy_applications_lock_check',
      sql`${t.sanctionedLoadLockedAt} is null or ${t.sanctionedLoadKw} is not null`,
    ),
    check(
      'subsidy_applications_cancel_reason_check',
      sql`(${t.state} = 'cancelled') = (${t.cancelReason} is not null)`,
    ),
    // A completed flow says when the subsidy reached the customer.
    check(
      'subsidy_applications_credited_check',
      sql`${t.state} <> 'completed' or ${t.subsidyCreditedOn} is not null`,
    ),
    check(
      'subsidy_applications_portal_no_check',
      sql`${t.portalApplicationNo} is null or length(${t.portalApplicationNo}) between 1 and 40`,
    ),
    check(
      'subsidy_applications_consumer_no_check',
      sql`${t.consumerNo} is null or length(${t.consumerNo}) between 1 and 30`,
    ),
    check(
      'subsidy_applications_discom_check',
      sql`${t.discom} is null or length(${t.discom}) between 1 and 80`,
    ),
  ],
);

/**
 * One gate of an application (`subsidy_gate` machine): the portal registration, feasibility and
 * the net meter, each submitted with its stage's mandatory documents filed, then approved or
 * rejected by a holder of `projects.gate.approve` who did not submit it. Every move is kept in
 * `subsidy_gate_events`, so each rejection's reason stays after a resubmission.
 */
export const subsidyGates = pgTable(
  'subsidy_gates',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    applicationId: uuid('application_id').notNull(),
    projectId: uuid('project_id').notNull(),
    gate: text('gate').notNull(),
    position: smallint('position').notNull(),
    state: text('state').notNull().default('pending'),
    stateChangedAt: timestamp('state_changed_at', { withTimezone: true }).notNull().defaultNow(),
    /** The last submission: who and when. */
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    submittedBy: uuid('submitted_by').references(() => principals.id),
    /**
     * The day the last submission's papers were handed in, as the person sending it gives it; null
     * where it was not given, as for every submission made before the day was asked.
     */
    handedInOn: date('handed_in_on'),
    /** The approval or the last rejection: who and when. */
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decidedBy: uuid('decided_by').references(() => principals.id),
    /** The last rejection's reason, while the gate is rejected; every one stays in the events. */
    rejectionReason: text('rejection_reason'),
    ...timestamps,
  },
  (t) => [
    foreignKey({
      name: 'subsidy_gates_application_fk',
      columns: [t.applicationId, t.projectId, t.entityId],
      foreignColumns: [
        subsidyApplications.id,
        subsidyApplications.projectId,
        subsidyApplications.entityId,
      ],
    }),
    foreignKey({
      name: 'subsidy_gates_project_fk',
      columns: [t.projectId, t.entityId],
      foreignColumns: [projects.id, projects.entityId],
    }),
    unique('subsidy_gates_gate_unique').on(t.applicationId, t.gate),
    unique('subsidy_gates_id_entity_unique').on(t.id, t.entityId),
    // J10 DISCOM packs: the key a pack points at, so it stays with the gate's project and company.
    unique('subsidy_gates_id_project_entity_unique').on(t.id, t.projectId, t.entityId),
    // A project's gates, read with it.
    index('subsidy_gates_project_idx').on(t.projectId),
    // Papers and approvals: the gates waiting for a decision, per company.
    index('subsidy_gates_entity_state_idx').on(t.entityId, t.state, t.stateChangedAt),
    check('subsidy_gates_gate_check', sql`${t.gate} in ${SUBSIDY_GATES}`),
    check(
      'subsidy_gates_state_check',
      sql`${t.state} in ('pending', 'submitted', 'approved', 'rejected')`,
    ),
    check('subsidy_gates_position_check', sql`${t.position} >= 1`),
    // A gate past pending was submitted; a decided one says who decided.
    check(
      'subsidy_gates_submitted_check',
      sql`(${t.state} = 'pending') = (${t.submittedAt} is null and ${t.submittedBy} is null)`,
    ),
    check(
      'subsidy_gates_decided_check',
      sql`(${t.state} in ('approved', 'rejected')) = (${t.decidedAt} is not null and ${t.decidedBy} is not null)`,
    ),
    check(
      'subsidy_gates_rejection_check',
      sql`(${t.state} = 'rejected') = (${t.rejectionReason} is not null)`,
    ),
    // Four eyes: the approver is never the person who submitted it.
    check(
      'subsidy_gates_approver_check',
      sql`${t.state} <> 'approved' or ${t.decidedBy} <> ${t.submittedBy}`,
    ),
  ],
);

/**
 * The history of a gate (append-only): each submission, resubmission, approval and rejection,
 * with who and when, and a rejection's reason. Written only by `app.subsidy_gates_history()` when
 * a gate's state changes.
 */
export const subsidyGateEvents = pgTable(
  'subsidy_gate_events',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    gateId: uuid('gate_id').notNull(),
    projectId: uuid('project_id').notNull(),
    event: text('event').notNull(),
    fromState: text('from_state').notNull(),
    toState: text('to_state').notNull(),
    reason: text('reason'),
    actorId: uuid('actor_id')
      .notNull()
      .references(() => principals.id),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'subsidy_gate_events_gate_fk',
      columns: [t.gateId, t.entityId],
      foreignColumns: [subsidyGates.id, subsidyGates.entityId],
    }),
    foreignKey({
      name: 'subsidy_gate_events_project_fk',
      columns: [t.projectId, t.entityId],
      foreignColumns: [projects.id, projects.entityId],
    }),
    // A project's history, newest first.
    index('subsidy_gate_events_project_idx').on(t.projectId, t.at),
    index('subsidy_gate_events_gate_idx').on(t.gateId),
    check(
      'subsidy_gate_events_event_check',
      sql`${t.event} in ('submit', 'resubmit', 'approve', 'reject')`,
    ),
    check(
      'subsidy_gate_events_from_check',
      sql`${t.fromState} in ('pending', 'submitted', 'rejected')`,
    ),
    check(
      'subsidy_gate_events_to_check',
      sql`${t.toState} in ('submitted', 'approved', 'rejected')`,
    ),
    check(
      'subsidy_gate_events_reason_check',
      sql`(${t.event} = 'reject') = (${t.reason} is not null)`,
    ),
  ],
);
