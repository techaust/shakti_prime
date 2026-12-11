import { STAFF_ROLE_KEYS } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { referralPartners } from './crm-config';
import { entities } from './entities';
import { users } from './identity';
import { principals } from './principals';
import { commissionAccruals, salesOrders } from './sales-orders';

// HR3 the incentive engine (docs/03-roadmap-appendix/phase5.md §8.3, DATABASE §6.8): a company's
// rules per staff role and R1 metric, each month's close, and the one append-only ledger staff and
// referral partners are paid out of. No request role writes any of them: the HR3 definers do, as
// the policies and grants in the custom migration beside this one say.

const money = (name: string) => numeric(name, { precision: 14, scale: 2 });
/** A percentage of a target with two decimals. */
const percent = (name: string) => numeric(name, { precision: 7, scale: 2 });
/** A count or a kW figure, three decimals as a lead's sizing has them. */
const measure = (name: string) => numeric(name, { precision: 15, scale: 3 });

/**
 * One version of a company's rule for a staff role and metric (`calls`, `qualified`, `orders`,
 * `kw`, R1's), in force from the first day of `effective_from` until a newer version's month:
 * the version in force for a month is the newest whose month is on or before it. Published whole,
 * with its slabs, and never edited; an archived version pays nothing from its month on and has no
 * mode, release or slab.
 */
export const incentiveRules = pgTable(
  'incentive_rules',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    roleKey: text('role_key').notNull(),
    metric: text('metric').notNull(),
    version: integer('version').notNull(),
    effectiveFrom: date('effective_from', { mode: 'string' }).notNull(),
    archived: boolean('archived').notNull().default(false),
    mode: text('mode'),
    releaseOn: text('release_on'),
    publishedBy: uuid('published_by')
      .notNull()
      .references(() => principals.id),
    publishedAt: timestamp('published_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('incentive_rules_id_entity_unique').on(t.id, t.entityId),
    unique('incentive_rules_version_unique').on(t.entityId, t.roleKey, t.metric, t.version),
    // The rules in force for a month: per company, newest month and version first.
    index('incentive_rules_in_force_idx').on(
      t.entityId,
      t.roleKey,
      t.metric,
      t.effectiveFrom.desc(),
      t.version.desc(),
    ),
    index('incentive_rules_published_by_idx').on(t.publishedBy),
    check(
      'incentive_rules_role_check',
      // Built from the contracts list, as roles_key_check is.
      sql.raw(
        `"incentive_rules"."role_key" in (${STAFF_ROLE_KEYS.map((k) => `'${k}'`).join(', ')})`,
      ),
    ),
    check(
      'incentive_rules_metric_check',
      sql`${t.metric} in ('calls', 'qualified', 'orders', 'kw')`,
    ),
    check('incentive_rules_mode_check', sql`${t.mode} in ('flat', 'stepped')`),
    check(
      'incentive_rules_release_check',
      sql`${t.releaseOn} in ('order_paid', 'month_confirmed')`,
    ),
    check('incentive_rules_version_check', sql`${t.version} >= 1`),
    check('incentive_rules_month_check', sql`extract(day from ${t.effectiveFrom}) = 1`),
    // An archived version pays nothing: no mode and no release; a live one has both.
    check(
      'incentive_rules_archived_check',
      sql`(${t.archived} and ${t.mode} is null and ${t.releaseOn} is null)
        or (not ${t.archived} and ${t.mode} is not null and ${t.releaseOn} is not null)`,
    ),
    // A Tally receipt confirms one order at a time: released on payment only for orders and kW.
    check(
      'incentive_rules_release_metric_check',
      sql`${t.releaseOn} is distinct from 'order_paid' or ${t.metric} in ('orders', 'kw')`,
    ),
  ],
);

/**
 * A slab of a rule's version: from `from_pct` percent of the month's target reached, `per_unit`
 * rupees per call, qualified lead, order or kW. Written with its version, never after.
 */
export const incentiveRuleSlabs = pgTable(
  'incentive_rule_slabs',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    ruleId: uuid('rule_id').notNull(),
    fromPct: percent('from_pct').notNull(),
    perUnit: money('per_unit').notNull(),
  },
  (t) => [
    foreignKey({
      name: 'incentive_rule_slabs_rule_entity_fk',
      columns: [t.ruleId, t.entityId],
      foreignColumns: [incentiveRules.id, incentiveRules.entityId],
    }),
    unique('incentive_rule_slabs_rule_pct_unique').on(t.ruleId, t.fromPct),
    check('incentive_rule_slabs_pct_check', sql`${t.fromPct} >= 0 and ${t.fromPct} <= 1000`),
    check('incentive_rule_slabs_per_unit_check', sql`${t.perUnit} >= 0`),
  ],
);

/**
 * A company's month closed by the platform (`hr.incentive.close`), once: the month's figures are
 * frozen here, and a call logged later for it is not counted. HR confirms the closed month's
 * statement once (`hr.incentive.confirm_month`), which releases its `month_confirmed` accruals.
 */
export const incentiveCloses = pgTable(
  'incentive_closes',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    month: date('month', { mode: 'string' }).notNull(),
    closedAt: timestamp('closed_at', { withTimezone: true }).notNull().defaultNow(),
    closedBy: uuid('closed_by')
      .notNull()
      .references(() => principals.id),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    confirmedBy: uuid('confirmed_by').references(() => principals.id),
  },
  (t) => [
    unique('incentive_closes_entity_month_unique').on(t.entityId, t.month),
    index('incentive_closes_closed_by_idx').on(t.closedBy),
    index('incentive_closes_confirmed_by_idx').on(t.confirmedBy),
    check('incentive_closes_month_check', sql`extract(day from ${t.month}) = 1`),
    check(
      'incentive_closes_confirmed_check',
      sql`(${t.confirmedAt} is null) = (${t.confirmedBy} is null)`,
    ),
  ],
);

/**
 * The incentive ledger, append-only (the design's `released_on_event`): one row per movement.
 * An `accrue` row is an accrual (`accrual_id` null, `seq` 0): a person's month under a rule, or one
 * order's part of it for orders and kW, worked out when the month closed; or a referral partner's
 * commission copied from `commission_accruals`. Every later row names its accrual (`release`,
 * `withdraw`, `cancel`, `seq` counting up) and carries its payee, order and amount, so a person's
 * own rows read alone. `state` is the accrual's state after the row; the accrual's state is its
 * newest row's (the `incentive-accrual` machine), and `app.incentive_accruals_guard()` refuses any
 * other order of rows. A release or withdrawal counts in its own month in India.
 */
export const incentiveAccruals = pgTable(
  'incentive_accruals',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    accrualId: uuid('accrual_id'),
    seq: integer('seq').notNull(),
    kind: text('kind').notNull(),
    state: text('state').notNull(),
    /** On an accrual: what the month came to; only an `earned` one moves on. */
    outcome: text('outcome'),
    userId: uuid('user_id').references(() => users.id),
    partnerId: uuid('partner_id').references(() => referralPartners.accountId),
    commissionAccrualId: uuid('commission_accrual_id'),
    ruleId: uuid('rule_id'),
    /** The month the accrual belongs to (its first day): the closed month, or a partner's order's. */
    month: date('month', { mode: 'string' }),
    metric: text('metric'),
    /** The person's monthly target, their month's actual, and the slab it reached with its rate. */
    target: numeric('target', { precision: 12, scale: 2 }),
    actual: measure('actual'),
    slabPct: percent('slab_pct'),
    rate: money('rate'),
    /** The units this row is paid on: the month's for calls and qualified leads, its order's else. */
    measure: measure('measure'),
    salesOrderId: uuid('sales_order_id'),
    amount: money('amount').notNull(),
    /** The outbox event that released or withdrew it, so an event delivered twice is applied once. */
    releasedOnEvent: uuid('released_on_event'),
    /** Why a person cancelled it. */
    reason: text('reason'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => principals.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('incentive_accruals_id_entity_unique').on(t.id, t.entityId),
    foreignKey({
      name: 'incentive_accruals_accrual_fk',
      columns: [t.accrualId, t.entityId],
      foreignColumns: [t.id, t.entityId],
    }),
    // Named here: drizzle's own name for it passes Postgres's 63 characters.
    foreignKey({
      name: 'incentive_accruals_commission_fk',
      columns: [t.commissionAccrualId],
      foreignColumns: [commissionAccruals.id],
    }),
    foreignKey({
      name: 'incentive_accruals_rule_entity_fk',
      columns: [t.ruleId, t.entityId],
      foreignColumns: [incentiveRules.id, incentiveRules.entityId],
    }),
    foreignKey({
      name: 'incentive_accruals_order_entity_fk',
      columns: [t.salesOrderId, t.entityId],
      foreignColumns: [salesOrders.id, salesOrders.entityId],
    }),
    // Each movement follows the one before it, once.
    uniqueIndex('incentive_accruals_movement_unique')
      .on(t.accrualId, t.seq)
      .where(sql`${t.accrualId} is not null`),
    // An event moves an accrual once, however often it is delivered.
    uniqueIndex('incentive_accruals_event_unique')
      .on(t.accrualId, t.releasedOnEvent)
      .where(sql`${t.releasedOnEvent} is not null`),
    // A partner's commission is copied once.
    uniqueIndex('incentive_accruals_commission_unique')
      .on(t.commissionAccrualId)
      .where(sql`${t.kind} = 'accrue'`),
    // A person's month under a rule is worked out once, per order for orders and kW.
    uniqueIndex('incentive_accruals_person_month_unique')
      .on(
        t.entityId,
        t.month,
        t.ruleId,
        t.userId,
        sql`coalesce(${t.salesOrderId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
      )
      .where(sql`${t.kind} = 'accrue' and ${t.userId} is not null`),
    // A company's month, by payee; a person's own rows; an order's parts.
    index('incentive_accruals_month_idx')
      .on(t.entityId, t.month, t.userId, t.partnerId)
      .where(sql`${t.kind} = 'accrue'`),
    index('incentive_accruals_user_idx').on(t.userId, t.entityId),
    index('incentive_accruals_partner_idx').on(t.partnerId),
    index('incentive_accruals_order_idx').on(t.salesOrderId),
    index('incentive_accruals_rule_idx').on(t.ruleId),
    // What was released or withdrawn in a company's month (HR4).
    index('incentive_accruals_moved_idx')
      .on(t.entityId, t.createdAt)
      .where(sql`${t.kind} in ('release', 'withdraw')`),
    check(
      'incentive_accruals_kind_check',
      sql`${t.kind} in ('accrue', 'release', 'withdraw', 'cancel')`,
    ),
    check(
      'incentive_accruals_state_check',
      sql`${t.state} in ('accrued', 'released', 'withdrawn', 'cancelled')`,
    ),
    check(
      'incentive_accruals_outcome_check',
      sql`${t.outcome} in ('earned', 'no_target', 'below_slab')`,
    ),
    check(
      'incentive_accruals_metric_check',
      sql`${t.metric} in ('calls', 'qualified', 'orders', 'kw')`,
    ),
    // An accrual is the first row; every other row names it and follows it.
    check(
      'incentive_accruals_sequence_check',
      sql`(${t.kind} = 'accrue' and ${t.accrualId} is null and ${t.seq} = 0 and ${t.outcome} is not null
           and ${t.month} is not null)
        or (${t.kind} <> 'accrue' and ${t.accrualId} is not null and ${t.seq} > 0 and ${t.outcome} is null)`,
    ),
    // The state each kind of row leaves the accrual in.
    check(
      'incentive_accruals_kind_state_check',
      sql`${t.state} = case ${t.kind} when 'accrue' then 'accrued' when 'release' then 'released'
                                       when 'withdraw' then 'withdrawn' else 'cancelled' end`,
    ),
    // One payee: a person (with the rule and the month's figures) or a partner (with the commission).
    check(
      'incentive_accruals_payee_check',
      sql`(${t.userId} is not null and ${t.partnerId} is null and ${t.commissionAccrualId} is null
           and (${t.kind} <> 'accrue' or (${t.ruleId} is not null and ${t.metric} is not null)))
        or (${t.userId} is null and ${t.partnerId} is not null and ${t.commissionAccrualId} is not null
            and ${t.ruleId} is null and ${t.metric} is null)`,
    ),
    // An order's part for orders, kW and a partner; the month's units for calls and qualified leads.
    check(
      'incentive_accruals_order_check',
      sql`${t.kind} <> 'accrue' or (case when ${t.outcome} = 'earned'
            then (${t.salesOrderId} is not null) = (${t.partnerId} is not null or ${t.metric} in ('orders', 'kw'))
            else ${t.salesOrderId} is null and ${t.amount} = 0 end)`,
    ),
    check('incentive_accruals_amount_check', sql`${t.amount} >= 0`),
    check(
      'incentive_accruals_event_check',
      sql`${t.releasedOnEvent} is null or ${t.kind} in ('release', 'withdraw')`,
    ),
    check(
      'incentive_accruals_reason_check',
      sql`${t.reason} is null or (${t.kind} = 'cancel' and char_length(${t.reason}) between 1 and 500)`,
    ),
    check(
      'incentive_accruals_month_check',
      sql`${t.month} is null or extract(day from ${t.month}) = 1`,
    ),
  ],
);
