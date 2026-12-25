import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  jsonb,
  pgTable,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { timestamps } from './columns';
import { entities } from './entities';
import { principals } from './principals';

const NOTICE_TYPES = sql.raw(
  "('lead_assigned', 'duplicate_found', 'call_due', 'quote_expiring', 'first_call_late', 'enquiry_routed', 'order_credit_held', 'whatsapp_reply_waiting', 'quote_accepted', 'whatsapp_quote_expired', 'whatsapp_quote_not_sent', 'missed_call', 'enquiry_attached', 'loan_rejected', 'project_order_cancelled', 'reservation_expiring', 'payments_not_planned', 'reorder_drafted', 'po_mail_not_sent', 'eway_bill_lapsing', 'eway_bill_lapsed', 'agent_acted', 'agent_demoted', 'feedback_received', 'cmc_year_due', 'cmc_ending', 'project_step_late', 'visit_assigned', 'visit_cancelled', 'qc_rejected', 'material_dispatched', 'chief_briefing', 'visit_cancel_not_told', 'erasure_ready', 'left_can_sign_in', 'visit_time_not_told', 'visit_person_away', 'project_site_missing')",
);

/**
 * A notice for one person about one record (PRD RPT-04, docs/03-roadmap-appendix/phase1.md §8.1): written only
 * by the notify worker and its scan through `app.write_notices()`, one per person and reason
 * (`dedupe_key`), so a repeated delivery or scan makes one notice. A person reads their own notices
 * in the request's companies and marks them read; nobody else reads them. `payload_json` holds the
 * ids the notice's link is made from, never a name, a number or free text; the words come from the
 * message catalogue by `type`. `channel_sent_json` records whether the notice shows in the centre
 * (`inApp`) and what became of its push (`push`).
 *
 * A notice ends by the act it asks for (`ended_at`, `app.end_notices()`), and the centre then shows
 * it as done and no longer counts it; `read_at` stays the person's own. `happened_at` is when the
 * thing it tells of happened, where that is not when it was written: an event can come late, and
 * what was done since then has ended it. One notice may stand for many leads given on at once: it
 * is about the person (`subject_type` `user`) with their number in `payload_json`, and each lead
 * keeps a row of its own that shows nowhere (`part_of`), so it ends when the last of them has.
 */
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => principals.id),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    type: text('type').notNull(),
    subjectType: text('subject_type').notNull(),
    subjectId: uuid('subject_id').notNull(),
    payloadJson: jsonb('payload_json').notNull().default({}),
    dedupeKey: text('dedupe_key').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp('read_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    happenedAt: timestamp('happened_at', { withTimezone: true }),
    /** The notice that stands for this one, beside it in the same change; it has no key to it. */
    partOf: uuid('part_of'),
    channelSentJson: jsonb('channel_sent_json').notNull().default({}),
  },
  (t) => [
    // One notice per person and reason; also how the scan and the definers leave out what they
    // already told someone.
    unique('notifications_user_dedupe_unique').on(t.userId, t.dedupeKey),
    check('notifications_type_check', sql`${t.type} in ${NOTICE_TYPES}`),
    check(
      'notifications_subject_type_check',
      sql`${t.subjectType} in ('opportunity', 'duplicate_candidate', 'task', 'quote', 'inbox_item', 'sales_order', 'whatsapp_thread', 'project', 'purchase_order', 'dispatch', 'agent_config', 'feedback', 'project_sla_alert', 'chief_briefing', 'privacy_request', 'user')`,
    ),
    check('notifications_payload_check', sql`jsonb_typeof(${t.payloadJson}) = 'object'`),
    check('notifications_channels_check', sql`jsonb_typeof(${t.channelSentJson}) = 'object'`),
    check('notifications_dedupe_key_check', sql`char_length(${t.dedupeKey}) between 1 and 200`),
    // The centre's list, newest first: the person's notices by time (and the user's foreign key).
    index('notifications_user_created_idx').on(t.userId, t.createdAt.desc(), t.id.desc()),
    // The bell's count on every page: the person's notices neither read nor over. By company first,
    // so the scan finds a company's waiting notices with it too.
    index('notifications_waiting_idx')
      .on(t.entityId, t.userId)
      .where(sql`${t.readAt} is null and ${t.endedAt} is null`),
    // The notices about a record somebody just acted on, for the act to end them.
    index('notifications_subject_idx')
      .on(t.subjectId)
      .where(sql`${t.endedAt} is null`),
    // The leads one notice stands for.
    index('notifications_part_of_idx')
      .on(t.partOf)
      .where(sql`${t.partOf} is not null`),
    // The pushes a cut-off scan left pending, for the next scan to send (a small set at any time).
    index('notifications_push_pending_idx')
      .on(t.entityId, t.createdAt)
      .where(sql`${t.channelSentJson} ->> 'push' = 'pending'`),
  ],
);

/**
 * A person's notification settings (docs/03-roadmap-appendix/phase1.md §8.1): one row per kind of notice they
 * changed (`type`), with its in-app and push switches, and one row with no kind for their quiet
 * hours (IST, `quiet_from` up to `quiet_to`, across midnight when `quiet_to` is earlier). With no
 * row a kind is shown and pushed, and there are no quiet hours. Each person reads and writes only
 * their own rows, whatever company they work in.
 */
export const notificationPreferences = pgTable(
  'notification_preferences',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => principals.id),
    type: text('type'),
    inApp: boolean('in_app').notNull().default(true),
    push: boolean('push').notNull().default(true),
    quietFrom: time('quiet_from'),
    quietTo: time('quiet_to'),
    ...timestamps,
  },
  (t) => [
    // Also the index for the person's foreign key; the quiet hours row has no kind.
    unique('notification_preferences_user_type_unique').on(t.userId, t.type).nullsNotDistinct(),
    check(
      'notification_preferences_type_check',
      sql`${t.type} is null or ${t.type} in ${NOTICE_TYPES}`,
    ),
    check(
      'notification_preferences_quiet_check',
      sql`(${t.quietFrom} is null) = (${t.quietTo} is null)
        and (${t.quietFrom} is null or ${t.quietFrom} <> ${t.quietTo})
        and (${t.type} is null or ${t.quietFrom} is null)`,
    ),
  ],
);

/**
 * A browser a person receives pushes on (docs/03-roadmap-appendix/phase1.md §8.1): its push service address
 * (one of the services `isPushServiceEndpoint()` names) and its two keys, as the browser's
 * subscription gives them. Added by the person's tap in the notification centre, removed by them
 * or by the worker when the push service answers that it is gone (404 or 410). `last_ok_at` is the
 * last push the service took.
 */
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => principals.id),
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastOkAt: timestamp('last_ok_at', { withTimezone: true }),
  },
  (t) => [
    unique('push_subscriptions_endpoint_unique').on(t.endpoint),
    check(
      'push_subscriptions_endpoint_check',
      sql`${t.endpoint} like 'https://%' and char_length(${t.endpoint}) <= 1000`,
    ),
    check(
      'push_subscriptions_keys_check',
      sql`char_length(${t.p256dh}) between 80 and 100 and char_length(${t.auth}) between 16 and 32`,
    ),
    check('push_subscriptions_user_agent_check', sql`char_length(${t.userAgent}) <= 300`),
    index('push_subscriptions_user_idx').on(t.userId),
  ],
);
