import { sql } from 'drizzle-orm';
import {
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { actorsRequired, timestamps } from './columns';
import { entities } from './entities';
import { files } from './files';
import { principals } from './principals';
import { projects } from './projects';

/**
 * A project's handover (J11, docs/03-roadmap-appendix/phase4.md §9.1, PRD PRJ-06): one row per
 * project, recorded when its last step is done (a standard project's completion, a PM Surya Ghar
 * project's net meter approval) by `app.record_project_handover()`, which in the same change sets
 * `projects.handed_over_at` and each installed serial's warranty dates. `warranty_basis` is the
 * workshop's default in force then. The kit's PDF is attached by the render worker through
 * `app.attach_handover_kit()`; a later kit replaces `kit_file_id` and the earlier files stay. No
 * request role writes the row.
 */
export const projectHandovers = pgTable(
  'project_handovers',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    projectId: uuid('project_id').notNull(),
    handedOverAt: timestamp('handed_over_at', { withTimezone: true }).notNull(),
    handedOverBy: uuid('handed_over_by')
      .notNull()
      .references(() => principals.id),
    warrantyBasis: text('warranty_basis').notNull(),
    /** How many installed serials had their warranty dates set at the handover. */
    serialsRegistered: integer('serials_registered').notNull(),
    /** When the kit was last asked for: at the handover, and on each request to prepare it again. */
    kitRequestedAt: timestamp('kit_requested_at', { withTimezone: true }).notNull(),
    kitFileId: uuid('kit_file_id'),
    kitReadyAt: timestamp('kit_ready_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    unique('project_handovers_project_unique').on(t.projectId),
    // The key the CMC register and the kit's file policy name, in the handover's company.
    unique('project_handovers_id_entity_unique').on(t.id, t.entityId),
    foreignKey({
      name: 'project_handovers_project_fk',
      columns: [t.projectId, t.entityId],
      foreignColumns: [projects.id, projects.entityId],
    }),
    foreignKey({
      name: 'project_handovers_kit_file_fk',
      columns: [t.kitFileId, t.entityId],
      foreignColumns: [files.id, files.entityId],
    }),
    // The kit's file policy finds the handover that names a file.
    index('project_handovers_kit_file_idx')
      .on(t.kitFileId)
      .where(sql`${t.kitFileId} is not null`),
    index('project_handovers_handed_over_by_idx').on(t.handedOverBy),
    check(
      'project_handovers_warranty_basis_check',
      sql`${t.warrantyBasis} in ('handover', 'delivery')`,
    ),
    check('project_handovers_serials_registered_check', sql`${t.serialsRegistered} >= 0`),
    // A kit is ready with its file, and never before it was asked for.
    check(
      'project_handovers_kit_check',
      sql`(${t.kitFileId} is null) = (${t.kitReadyAt} is null)`,
    ),
  ],
);

/**
 * The CMC register (J11, DATABASE §6.6, PRD PRJ-07): a PM Surya Ghar installation's maintenance
 * contract, one row per term. The first term is opened at the handover for
 * `WORKSHOP_DEFAULTS.projects.handover.cmc.termYears` years from the handover day; `ends_on` is
 * the last day covered, the day before the term's last anniversary. `state` is the `cmc` machine;
 * a renewal marks the term `renewed` and opens the next one, which names it in `renewed_from_id`.
 * `reminded_year` is the last anniversary the General Manager was reminded of (0 to
 * `term_years`). Written only by the handover, renewal and reminder definers.
 */
export const cmcRegister = pgTable(
  'cmc_register',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    projectId: uuid('project_id').notNull(),
    startsOn: date('starts_on').notNull(),
    endsOn: date('ends_on').notNull(),
    termYears: smallint('term_years').notNull(),
    state: text('state').notNull().default('active'),
    stateChangedAt: timestamp('state_changed_at', { withTimezone: true }).notNull().defaultNow(),
    renewedFromId: uuid('renewed_from_id'),
    remindedYear: smallint('reminded_year').notNull().default(0),
    ...timestamps,
    ...actorsRequired,
  },
  (t) => [
    unique('cmc_register_id_entity_unique').on(t.id, t.entityId),
    // A term follows at most one other.
    unique('cmc_register_renewed_from_unique').on(t.renewedFromId),
    foreignKey({
      name: 'cmc_register_project_fk',
      columns: [t.projectId, t.entityId],
      foreignColumns: [projects.id, projects.entityId],
    }),
    foreignKey({
      name: 'cmc_register_renewed_from_fk',
      columns: [t.renewedFromId, t.entityId],
      foreignColumns: [t.id, t.entityId],
    }),
    // One live term per project.
    uniqueIndex('cmc_register_project_live_unique')
      .on(t.projectId)
      .where(sql`${t.state} in ('active', 'due')`),
    // The register's list by state and end (tests/spike/handover-explain.ts).
    index('cmc_register_entity_state_ends_idx').on(t.entityId, t.state, t.endsOn, t.id),
    index('cmc_register_project_idx').on(t.projectId),
    check('cmc_register_state_check', sql`${t.state} in ('active', 'due', 'expired', 'renewed')`),
    check('cmc_register_term_years_check', sql`${t.termYears} between 1 and 10`),
    check('cmc_register_dates_check', sql`${t.endsOn} >= ${t.startsOn}`),
    check(
      'cmc_register_reminded_year_check',
      sql`${t.remindedYear} between 0 and ${t.termYears}`,
    ),
  ],
);
