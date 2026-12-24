import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  pgTable,
  smallint,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { agentActions } from './agents';
import { entities } from './entities';
import { principals } from './principals';
import { projectMilestones, projects } from './projects';
import { scheduleSlots } from './schedule';
import { whatsappThreads } from './whatsapp';

/**
 * The free times the WhatsApp Concierge offered a chat's customer for a visit to their own project
 * (J9, docs/03-roadmap-appendix/phase4.md §8.2, PRD PRJ-04), kept so the customer's reply picks
 * one by its place (1 to 3) and never by a date, time or engineer in their words. One row per time;
 * the times of one answer share `batch_id`, and are bound to the reply that carries them
 * (`action_id`), which a person sends. Made by the Concierge's tool (`projects.visit.offer`)
 * for the one chat its run is bound to; picked once, through `app.visit_offer_choose()`, which
 * records the proposed visit and the pick together. Read by whoever reads the chat and by the
 * company's schedulers; never updated by a request otherwise, never deleted.
 */
export const visitOffers = pgTable(
  'visit_offers',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    threadId: uuid('thread_id').notNull(),
    projectId: uuid('project_id').notNull(),
    milestoneId: uuid('milestone_id')
      .notNull()
      .references(() => projectMilestones.id),
    batchId: uuid('batch_id').notNull(),
    position: smallint('position').notNull(),
    engineerId: uuid('engineer_id')
      .notNull()
      .references(() => principals.id),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    chosenAt: timestamp('chosen_at', { withTimezone: true }),
    /** The proposed visit the pick made. */
    slotId: uuid('slot_id').references(() => scheduleSlots.id),
    /**
     * The assistant's reply that carries the offer's times (`agent_actions`, its draft), bound once
     * the run recorded it; a time is picked only once that very draft was sent to the customer.
     */
    actionId: uuid('action_id').references(() => agentActions.id),
    /**
     * The assistant's reply that gives thanks for this time, when it was the one picked: bound once
     * the run recorded it, and not sent once the project has ended.
     */
    thanksActionId: uuid('thanks_action_id').references(() => agentActions.id),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => principals.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('visit_offers_batch_position_unique').on(t.batchId, t.position),
    foreignKey({
      name: 'visit_offers_thread_fk',
      columns: [t.threadId, t.entityId],
      foreignColumns: [whatsappThreads.id, whatsappThreads.entityId],
    }),
    foreignKey({
      name: 'visit_offers_project_fk',
      columns: [t.projectId, t.entityId],
      foreignColumns: [projects.id, projects.entityId],
    }),
    // A chat's offers, newest first: the run reads the open one.
    index('visit_offers_thread_created_idx').on(t.threadId, t.createdAt),
    index('visit_offers_project_idx').on(t.projectId),
    index('visit_offers_milestone_idx').on(t.milestoneId),
    index('visit_offers_engineer_idx').on(t.engineerId),
    index('visit_offers_slot_idx').on(t.slotId),
    index('visit_offers_action_idx').on(t.actionId),
    index('visit_offers_thanks_action_idx').on(t.thanksActionId),
    // One pick per offer: two picks of different places at once cannot both stand.
    uniqueIndex('visit_offers_batch_chosen_unique')
      .on(t.batchId)
      .where(sql`${t.chosenAt} is not null`),
    check('visit_offers_position_check', sql`${t.position} between 1 and 3`),
    check('visit_offers_time_check', sql`${t.endsAt} > ${t.startsAt}`),
    check('visit_offers_expiry_check', sql`${t.expiresAt} > ${t.createdAt}`),
    // A pick names its visit, and a visit is made only by a pick.
    check('visit_offers_chosen_check', sql`(${t.chosenAt} is null) = (${t.slotId} is null)`),
    check(
      'visit_offers_thanks_check',
      sql`${t.thanksActionId} is null or ${t.chosenAt} is not null`,
    ),
  ],
);
