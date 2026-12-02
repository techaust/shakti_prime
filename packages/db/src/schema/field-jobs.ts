import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { actorsRequired, timestamps } from './columns';
import { entities } from './entities';
import { files } from './files';
import { principals } from './principals';
import { projectMilestones, projects } from './projects';

/**
 * F3 field jobs in the app (docs/03-roadmap-appendix/phase4.md §8.4, DATABASE §6.6): a project's
 * site survey, its photos, and the customer's signature at handover. Each is read with its project
 * and written by whoever writes the project (a Field Engineer on their own jobs), never by an
 * agent.
 */

/**
 * A project's site survey (one per project): the sizing inputs of the project's kind (`pump` for
 * `farmer_pumps`, `rooftop` for the rooftop segments), each optional until it is submitted, and a
 * free-text `remarks`. `field_changed_at` keeps when each answer last changed and by whom, kept by
 * a trigger, so an edit made offline merges field by field (as `customer_sites` does). Moves
 * through the `survey` machine: `open`, then `submitted`, which no command reopens in Phase 4.
 */
export const surveys = pgTable(
  'surveys',
  {
    /** The phone's own id (UUIDv7), so a survey started offline keeps its id once sent. */
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    projectId: uuid('project_id').notNull(),
    /** The kind of the answers, from the project's segment when the survey began. */
    kind: text('kind').notNull(),
    /** The person who started it. */
    engineerId: uuid('engineer_id')
      .notNull()
      .references(() => principals.id),
    answersJson: jsonb('answers_json').notNull().default({}),
    fieldChangedAt: jsonb('field_changed_at').notNull().default({}),
    state: text('state').notNull().default('open'),
    stateChangedAt: timestamp('state_changed_at', { withTimezone: true }).notNull().defaultNow(),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    submittedBy: uuid('submitted_by').references(() => principals.id),
    ...timestamps,
    ...actorsRequired,
  },
  (t) => [
    foreignKey({
      name: 'surveys_project_fk',
      columns: [t.projectId, t.entityId],
      foreignColumns: [projects.id, projects.entityId],
    }),
    unique('surveys_project_unique').on(t.projectId),
    // The key the survey's photos point at, so they stay in its company.
    unique('surveys_id_entity_unique').on(t.id, t.entityId),
    index('surveys_engineer_idx').on(t.engineerId),
    check('surveys_kind_check', sql`${t.kind} in ('pump', 'rooftop')`),
    check('surveys_state_check', sql`${t.state} in ('open', 'submitted')`),
    check('surveys_answers_check', sql`jsonb_typeof(${t.answersJson}) = 'object'`),
    check('surveys_stamps_check', sql`jsonb_typeof(${t.fieldChangedAt}) = 'object'`),
    // A submitted survey says when and by whom; an open one neither.
    check(
      'surveys_submitted_check',
      sql`(${t.state} = 'submitted') = (${t.submittedAt} is not null and ${t.submittedBy} is not null)`,
    ),
  ],
);

/**
 * A photo of a survey (file purpose `survey_photo`), with an optional requirement it meets: a photo
 * tagged `site_photos` meets J3's requirement of that key on the project's survey step
 * (`app.documents_missing()`). Removed only while the survey is open, and then kept, marked.
 */
export const surveyPhotos = pgTable(
  'survey_photos',
  {
    /** The phone's own id (UUIDv7). */
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    surveyId: uuid('survey_id').notNull(),
    projectId: uuid('project_id').notNull(),
    fileId: uuid('file_id').notNull(),
    requirementCode: text('requirement_code'),
    addedBy: uuid('added_by')
      .notNull()
      .references(() => principals.id),
    addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
    removedAt: timestamp('removed_at', { withTimezone: true }),
    removedBy: uuid('removed_by').references(() => principals.id),
  },
  (t) => [
    foreignKey({
      name: 'survey_photos_survey_fk',
      columns: [t.surveyId, t.entityId],
      foreignColumns: [surveys.id, surveys.entityId],
    }),
    foreignKey({
      name: 'survey_photos_project_fk',
      columns: [t.projectId, t.entityId],
      foreignColumns: [projects.id, projects.entityId],
    }),
    foreignKey({
      name: 'survey_photos_file_fk',
      columns: [t.fileId, t.entityId],
      foreignColumns: [files.id, files.entityId],
    }),
    // A file is one survey's photo once.
    unique('survey_photos_file_unique').on(t.fileId),
    index('survey_photos_survey_idx').on(t.surveyId, t.addedAt),
    // J3's requirement check: the project's photos meeting `site_photos`.
    index('survey_photos_project_idx').on(t.projectId),
    check(
      'survey_photos_requirement_check',
      sql`${t.requirementCode} is null or ${t.requirementCode} = 'site_photos'`,
    ),
    check(
      'survey_photos_removed_check',
      sql`(${t.removedAt} is null) = (${t.removedBy} is null)`,
    ),
  ],
);

/**
 * The customer's signature at handover (file purpose `signature`, a PNG), with the signer's name,
 * on the project's `handover` step. Append-only: a new signature replaces the old one for display,
 * and both are kept.
 */
export const projectSignatures = pgTable(
  'project_signatures',
  {
    /** The phone's own id (UUIDv7). */
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    projectId: uuid('project_id').notNull(),
    milestoneId: uuid('milestone_id')
      .notNull()
      .references(() => projectMilestones.id),
    fileId: uuid('file_id').notNull(),
    signerName: text('signer_name').notNull(),
    recordedBy: uuid('recorded_by')
      .notNull()
      .references(() => principals.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'project_signatures_project_fk',
      columns: [t.projectId, t.entityId],
      foreignColumns: [projects.id, projects.entityId],
    }),
    foreignKey({
      name: 'project_signatures_file_fk',
      columns: [t.fileId, t.entityId],
      foreignColumns: [files.id, files.entityId],
    }),
    unique('project_signatures_file_unique').on(t.fileId),
    // The project's signatures, newest first.
    index('project_signatures_project_idx').on(t.projectId, t.createdAt),
    index('project_signatures_milestone_idx').on(t.milestoneId),
    check(
      'project_signatures_signer_check',
      sql`char_length(${t.signerName}) between 1 and 120`,
    ),
  ],
);
