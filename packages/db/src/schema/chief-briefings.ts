import { sql } from 'drizzle-orm';
import {
  check,
  date,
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
import { agentRuns } from './agents';
import { entities } from './entities';
import { principals } from './principals';

// --- AG3: the Chief of Staff's morning briefing (docs/runs/phase6/ag3-chief-of-staff.md) --------
/**
 * The Chief of Staff's morning briefing of one company for one day in India (AG3, docs/05-database.md
 * §6.9): the narrative its output filter passed, masked again before it is stored, and what it was
 * made from (`facts_json`: check keys and whole numbers only). Written once a company a day, only by
 * `agent:chief` through `agents.briefing.record` (`agents.briefing.write`); read by a person who
 * holds, in the company, every grant the Chief read it with, at company scope or wider; never
 * changed; removed `WORKSHOP_DEFAULTS.retention.chiefBriefingDays` (90) after it was written by the
 * database's daily sweep (`chief-briefings-purge`). It names no customer, amount, cost or rate.
 */
export const chiefBriefings = pgTable(
  'chief_briefings',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    /** The day in India the briefing is for. */
    briefingDate: date('briefing_date', { mode: 'string' }).notNull(),
    narrative: text('narrative').notNull(),
    factsJson: jsonb('facts_json').notNull(),
    /** The agent run the narrative was written in. */
    agentRunId: uuid('agent_run_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => principals.id),
  },
  (t) => [
    foreignKey({
      name: 'chief_briefings_run_fk',
      columns: [t.agentRunId, t.entityId],
      foreignColumns: [agentRuns.id, agentRuns.entityId],
    }),
    // One briefing a company a day: a second call that day records nothing twice. Also the card's
    // read of today's briefing.
    unique('chief_briefings_entity_date_unique').on(t.entityId, t.briefingDate),
    // One briefing a run; also the index of the run's foreign key.
    unique('chief_briefings_run_unique').on(t.agentRunId, t.entityId),
    check('chief_briefings_narrative_check', sql`char_length(${t.narrative}) between 1 and 600`),
    check(
      'chief_briefings_facts_check',
      sql`jsonb_typeof(${t.factsJson}) = 'object' and pg_column_size(${t.factsJson}) <= 2000`,
    ),
    // The daily sweep.
    index('chief_briefings_created_idx').on(t.createdAt),
  ],
);
// --- End of AG3 ---------------------------------------------------------------------------------
