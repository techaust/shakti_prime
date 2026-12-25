import { sql } from 'drizzle-orm';
import { index, pgTable, smallint, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { actors, archivable, timestamps } from './columns';
import { entities } from './entities';
import { principals } from './principals';

/**
 * Caller teams for the team scope (docs/05-database.md §6.1). A team belongs to one company; the
 * column allows none, for the whole group, which no command makes. `lead_principal_id` stays empty:
 * who leads a team is whoever holds a team lead's role in it.
 */
export const teams = pgTable(
  'teams',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id').references(() => entities.id),
    name: text('name').notNull(),
    leadPrincipalId: uuid('lead_principal_id').references(() => principals.id),
    ...archivable,
    ...timestamps,
    ...actors,
  },
  (t) => [
    index('teams_entity_idx').on(t.entityId),
    // Two live teams of a company never share a name; an archived team's name is free again.
    uniqueIndex('teams_live_name_unique')
      .on(t.entityId, sql`lower(btrim(${t.name}))`)
      .where(sql`${t.archivedAt} is null`),
  ],
);
