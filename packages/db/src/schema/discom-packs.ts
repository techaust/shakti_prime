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
import { entities } from './entities';
import { files } from './files';
import { principals } from './principals';
import { projects } from './projects';
import { subsidyGates } from './subsidy';

/**
 * J10 DISCOM packs (docs/03-roadmap-appendix/phase4.md §8.3, PRD PRJ-03): one PDF a PM Surya
 * Ghar gate goes to the DISCOM with, printed by the render worker from the project's records
 * only. Each request is a new row and earlier packs stay. A row changes once, from `preparing` to
 * `ready` with its `discom_pack_pdf` file. No request role writes the table:
 * `app.request_discom_pack()` adds a row for whoever writes the project, and
 * `app.attach_discom_pack()` records the worker's file; `app.discom_packs_guard()` holds the one
 * change. Read with the project.
 */
export const discomPacks = pgTable(
  'discom_packs',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    projectId: uuid('project_id').notNull(),
    gateId: uuid('gate_id').notNull(),
    /** The gate's key, as `subsidy_gates.gate`. */
    gate: text('gate').notNull(),
    /** Why the pack was asked for: the gate sent, sent again, or prepared by hand. */
    reason: text('reason').notNull(),
    state: text('state').notNull().default('preparing'),
    /** The printed PDF, once the worker recorded it. */
    fileId: uuid('file_id'),
    requestedBy: uuid('requested_by')
      .notNull()
      .references(() => principals.id),
    requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
    readyAt: timestamp('ready_at', { withTimezone: true }),
  },
  (t) => [
    // The gate with its project and company, so a pack never names another project's gate.
    foreignKey({
      name: 'discom_packs_gate_fk',
      columns: [t.gateId, t.projectId, t.entityId],
      foreignColumns: [subsidyGates.id, subsidyGates.projectId, subsidyGates.entityId],
    }),
    foreignKey({
      name: 'discom_packs_project_fk',
      columns: [t.projectId, t.entityId],
      foreignColumns: [projects.id, projects.entityId],
    }),
    foreignKey({
      name: 'discom_packs_file_fk',
      columns: [t.fileId, t.entityId],
      foreignColumns: [files.id, files.entityId],
    }),
    // A gate card's packs, newest first.
    index('discom_packs_project_gate_idx').on(t.projectId, t.gateId, t.requestedAt.desc()),
    // `files_discom_pack_read`: the pack that names a file.
    index('discom_packs_file_idx').on(t.fileId),
    check(
      'discom_packs_gate_check',
      sql`${t.gate} in ('portal_registration', 'feasibility', 'net_metering')`,
    ),
    check(
      'discom_packs_reason_check',
      sql`${t.reason} in ('submitted', 'resubmitted', 'prepared')`,
    ),
    check('discom_packs_state_check', sql`${t.state} in ('preparing', 'ready')`),
    // A ready pack names its file and when; a pack being prepared names neither.
    check(
      'discom_packs_ready_check',
      sql`(${t.state} = 'ready') = (${t.fileId} is not null and ${t.readyAt} is not null)`,
    ),
  ],
);
