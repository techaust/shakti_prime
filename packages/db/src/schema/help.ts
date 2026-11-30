import { sql } from 'drizzle-orm';
import { check, pgTable, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { entities } from './entities';
import { principals } from './principals';

/**
 * Feedback a person sent from a screen's help panel (HP1, docs/03-roadmap-appendix/phase7.md §4):
 * the screen it is about (a menu item's id, or `general`), what they wrote and who they are, in
 * the company they were working in. Written only by `help.feedback.submit` as the person, never
 * changed or removed; read only by holders of `help.feedback.read` in its company (the
 * Executives), who are told of it in their notification centre. No file or screenshot is kept.
 */
export const helpFeedback = pgTable(
  'help_feedback',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    authorId: uuid('author_id')
      .notNull()
      .references(() => principals.id),
    screen: text('screen').notNull(),
    body: text('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('help_feedback_screen_check', sql`${t.screen} ~ '^[a-z][a-z0-9-]{0,59}$'`),
    check('help_feedback_body_check', sql`char_length(${t.body}) between 1 and 1000`),
  ],
);
