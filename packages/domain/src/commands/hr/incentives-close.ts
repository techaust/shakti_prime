import {
  CloseIncentiveMonthInput,
  DomainError,
  IncentiveCloseOutcome,
  IncentiveModeSchema,
  IncentiveReleaseSchema,
  IncentiveSlabSchema,
  newId,
  TargetMetricSchema,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { defineCommand } from '../../command/define-command';
import { planClose, type CloseActuals } from '../../hr/incentives';
import { istCalendarDate } from '../../numbering/financial-year';
import { monthEndOf } from '../../queries/finance/stock-valuation';
import { periodBounds } from '../../sales/targets';
import { transition } from '../../state-machines/define-machine';
import { incentiveAccrualMachine } from '../../state-machines/machines/incentive-accrual';
import { requireEntity } from '../crm/opportunity-shared';
import { monthStart, nextMonthStart, one, platformActor, uuidArray } from './incentives-shared';

/** What `app.incentive_close_facts()` answers. */
const CloseFacts = z.object({
  closed: z.boolean(),
  rules: z.array(
    z.object({
      id: z.string(),
      roleKey: z.string(),
      metric: TargetMetricSchema,
      mode: IncentiveModeSchema,
      releaseOn: IncentiveReleaseSchema,
      slabs: z.array(IncentiveSlabSchema),
    }),
  ),
  people: z.array(
    z.object({
      userId: z.string(),
      roleKey: z.string(),
      targets: z.partialRecord(TargetMetricSchema, z.string()),
    }),
  ),
});

/** A row of `app.incentive_actuals()`. */
interface ActualsRow {
  subject_id: string;
  calls_n: number;
  qualified_n: number;
  orders_n: number;
  kw_n: string;
  orders: { orderId: string; kw: string }[];
}

/**
 * `hr.incentive.close` (docs/03-roadmap-appendix/phase5.md §8.3): the platform closes one ended
 * month of a company, as `system:workers` with the platform-only `hr.incentives.process`. For every
 * rule in force for the month and every person holding its role in the company now, the person's
 * monthly caller target for the rule's metric and R1's own figures (`app.incentive_actuals()`, the
 * same counting as `app.target_actuals()`) give the slab and the amount (`planClose()`); an orders
 * or kW accrual is spread over its orders. The month closes once: a second close, even one
 * running at the same moment, records nothing (`closed: false`), and a call logged later for the
 * month is not counted, and each target is read as it stood when the month ended. An order part of
 * a rule released on payment whose order its receipts have paid already is released at once, its
 * confirming event having come first; the orders are locked against TC3's links and undoing when
 * their payment is read (`app.incentive_orders_paid()`), so none is paid or unpaid until the close
 * commits, and `app.incentive_close_record()` checks the releases again. Audited with the month
 * and counts, never an amount; nothing is audited when nothing was closed.
 */
export const closeIncentiveMonth = defineCommand({
  name: 'hr.incentive.close',
  permission: 'hr.incentives.process',
  minScope: 'all',
  input: CloseIncentiveMonthInput,
  output: IncentiveCloseOutcome,
  auditFields: ['monthEnd', 'accrualCount', 'releasedCount'],
  auditWhen: 'changed',
  constraintReasons: {
    incentive_month_open: 'incentive_month_open',
    incentive_accrual_moved: 'concurrent_change',
  },
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const nothing = {
      entityId: input.entityId,
      month: input.month,
      closed: false,
      accruals: 0,
      released: 0,
    };
    if (nextMonthStart(input.month) > istCalendarDate(ctx.now)) {
      throw new DomainError('validation_failed', `month ${input.month} has not ended`, {
        reason: 'incentive_month_open',
      });
    }
    const first = monthStart(input.month);
    const facts = CloseFacts.parse(
      await one<unknown>(
        ctx,
        sql`select app.incentive_close_facts(${input.entityId}::smallint, ${first}::date) as v`,
      ),
    );
    if (facts.closed) return nothing;

    const people = [...new Set(facts.people.map((p) => p.userId))];
    const actuals = new Map<string, CloseActuals>();
    if (people.length > 0) {
      const { from, to } = periodBounds('month', first);
      const rows = (await ctx.tx.execute(sql`
        select subject_id, calls_n, qualified_n, orders_n, kw_n::text as kw_n, orders
          from app.incentive_actuals(${input.entityId}::smallint, ${from.toISOString()}::timestamptz,
                                     ${to.toISOString()}::timestamptz, ${uuidArray(people)})`)) as unknown as ActualsRow[];
      for (const r of rows) {
        actuals.set(r.subject_id, {
          calls: r.calls_n,
          qualified: r.qualified_n,
          orders: r.orders_n,
          kw: r.kw_n,
          counted: r.orders,
        });
      }
    }

    const actor = platformActor('hr.incentive.close');
    const planned = planClose(facts.rules, facts.people, actuals).map((a) => {
      transition(
        incentiveAccrualMachine,
        { state: null, partner: false, settledByCreditNote: false },
        'accrue',
        { actor, now: ctx.now, params: {} },
      );
      return { ...a, id: newId() };
    });

    // The parts of a rule released on payment whose order its receipts have paid already.
    const onPayment = planned.filter(
      (a) => a.outcome === 'earned' && a.releaseOn === 'order_paid' && a.orderId !== null,
    );
    const paid = new Set(
      onPayment.length === 0
        ? []
        : ((await one<string[]>(
            ctx,
            sql`select app.incentive_orders_paid(${input.entityId}::smallint,
                     ${uuidArray([...new Set(onPayment.map((a) => a.orderId ?? ''))])}) as v`,
          )) ?? []),
    );
    const releases = onPayment
      .filter((a) => a.orderId !== null && paid.has(a.orderId))
      .map((a) => {
        transition(
          incentiveAccrualMachine,
          { state: 'accrued', partner: false, settledByCreditNote: false },
          'release',
          { actor, now: ctx.now, params: {} },
        );
        return { id: newId(), accrualId: a.id };
      });

    const id = newId();
    const closed = await one<boolean>(
      ctx,
      sql`select app.incentive_close_record(${JSON.stringify({
        id,
        entityId: input.entityId,
        month: first,
        accruals: planned.map((a) => ({
          id: a.id,
          userId: a.userId,
          ruleId: a.ruleId,
          outcome: a.outcome,
          target: a.target,
          actual: a.actual,
          slabPct: a.slabPct,
          rate: a.rate,
          measure: a.measure,
          orderId: a.orderId,
          amount: a.amount,
        })),
        releases,
      })}::jsonb) as v`,
    );
    if (closed !== true) return nothing;
    ctx.audit({
      aggregateType: 'incentive_close',
      aggregateId: id,
      entityId: input.entityId,
      after: {
        monthEnd: monthEndOf(input.month),
        accrualCount: planned.length,
        releasedCount: releases.length,
      },
    });
    return { ...nothing, closed: true, accruals: planned.length, released: releases.length };
  },
});
