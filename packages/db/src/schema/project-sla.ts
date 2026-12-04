import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { actorsRequired, timestamps } from './columns';
import { entities } from './entities';
import { principals } from './principals';
import { projectMilestones, projects } from './projects';

/**
 * A step of a project in progress that has run past its days (AG2, docs/03-roadmap-appendix/phase6.md
 * §5, PRD PRJ-04): `projects.sla.alert` records one and the notify worker tells its recipient (the
 * project's owner when it was raised, or the company's General Managers when it had none, null
 * here) with the notice `project_step_late`. Written only by `app.project_sla_alert_record()`,
 * which works out the recipient from the project; read with `projects.read` at its scope or by its
 * recipient; changed only to dismiss it once (`projects.sla.dismiss`, `not_late` or `in_hand`), by
 * a person: the recipient or a writer of the company's projects. The policies, grants and the
 * guard are in the custom migration.
 */
export const projectSlaAlerts = pgTable(
  'project_sla_alerts',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    projectId: uuid('project_id').notNull(),
    milestoneId: uuid('milestone_id')
      .notNull()
      .references(() => projectMilestones.id),
    /** The project's owner when the alert was raised; null when it had none (its General Managers). */
    recipientId: uuid('recipient_id').references(() => principals.id),
    /** Whole calendar days in India past the step's days, when it was raised. */
    daysLate: smallint('days_late').notNull(),
    dismissedAt: timestamp('dismissed_at', { withTimezone: true }),
    dismissedBy: uuid('dismissed_by').references(() => principals.id),
    dismissReason: text('dismiss_reason'),
    ...timestamps,
    ...actorsRequired,
  },
  (t) => [
    foreignKey({
      name: 'project_sla_alerts_project_fk',
      columns: [t.projectId, t.entityId],
      foreignColumns: [projects.id, projects.entityId],
    }),
    check('project_sla_alerts_days_late_check', sql`${t.daysLate} between 1 and 3650`),
    check(
      'project_sla_alerts_dismiss_reason_check',
      sql`${t.dismissReason} is null or ${t.dismissReason} in ('not_late', 'in_hand')`,
    ),
    // Dismissed once: when, by whom and why, together.
    check(
      'project_sla_alerts_dismissed_check',
      sql`(${t.dismissedAt} is null) = (${t.dismissedBy} is null)
      and (${t.dismissedAt} is null) = (${t.dismissReason} is null)`,
    ),
    // The step's latest alert, for the repeat window (the command, the definer and the scan).
    index('project_sla_alerts_milestone_created_idx').on(t.milestoneId, t.createdAt.desc()),
    // A project's alerts (its foreign key) and a company's newest first.
    index('project_sla_alerts_project_idx').on(t.projectId),
    index('project_sla_alerts_entity_created_idx').on(t.entityId, t.createdAt.desc()),
    // The alerts raised to a person (the recipient's read).
    index('project_sla_alerts_recipient_idx')
      .on(t.recipientId)
      .where(sql`${t.recipientId} is not null`),
  ],
);
