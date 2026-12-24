import { index, pgTable, smallint, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { entities } from './entities';
import { users } from './identity';
import { principals } from './principals';
import { teams } from './teams';

/**
 * Which team a person was in, and since when, in each company (docs/05-database.md §6.1, PRD
 * TEL-06): a row says "from this moment this person is in this team", or in none when `team_id` is
 * empty. A stay runs from its row to the person's next row in that company, so two stays never
 * overlap, one is always open, and no row ever changes (append-only). A person's first row also
 * covers what came before it, so work done before the record began counts for the team they were in
 * when it began. Written by one trigger on `user_entity_roles` and by nothing else
 * (`app.record_team_change()`); a team's figures count each piece of work for the team its person
 * was in at that moment (`app.team_actuals()`). `from_at` is `-infinity` for the roles that stood
 * when the record began, which reads as no joining date.
 */
export const teamMembershipChanges = pgTable(
  'team_membership_changes',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    teamId: uuid('team_id').references(() => teams.id),
    fromAt: timestamp('from_at', { withTimezone: true }).notNull(),
    /** Who saved the change; empty for a seed or the start of the record. */
    changedBy: uuid('changed_by').references(() => principals.id),
  },
  (t) => [
    unique('team_membership_changes_person_key').on(t.entityId, t.userId, t.fromAt),
    index('team_membership_changes_team_idx').on(t.entityId, t.teamId, t.fromAt),
    index('team_membership_changes_user_idx').on(t.userId),
    index('team_membership_changes_changed_by_idx').on(t.changedBy),
  ],
);
