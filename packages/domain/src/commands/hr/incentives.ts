import {
  CancelIncentiveInput,
  ConfirmIncentiveMonthInput,
  DomainError,
  IncentiveAccrualMovedDto,
  IncentiveAccrualStateSchema,
  IncentiveMonthAsRead,
  IncentiveMonthConfirmedDto,
  newId,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { assertAsRead } from '../../command/as-read';
import { defineCommand } from '../../command/define-command';
import { monthEndOf } from '../../queries/finance/stock-valuation';
import { transition, type Actor } from '../../state-machines/define-machine';
import { incentiveAccrualMachine } from '../../state-machines/machines/incentive-accrual';
import { requireEntity } from '../crm/opportunity-shared';
import { monthStart, one } from './incentives-shared';

// HR3: what HR does to the incentive ledger in person (docs/03-roadmap-appendix/phase5.md §8.3),
// with hr.incentive.manage for every company: confirm a closed month's statement, which releases
// the month's accruals of rules released then (question 3 (a)), and cancel with a reason a referral
// partner's accrual a credit note settled (question 1 (a)). No command releases an accrual by hand.

/** What `app.incentive_month_facts()` answers. */
const MonthFacts = z.object({
  closeId: z.string().nullable(),
  confirmed: z.boolean(),
  accruals: z.array(z.object({ id: z.string(), state: IncentiveAccrualStateSchema })),
});

/**
 * `hr.incentive.confirm_month`: HR confirms a closed month's statement for the company, once, and
 * every waiting accrual of the month under a rule released when the month is confirmed (calls and
 * qualified leads, which no Tally receipt confirms) is released with it. Audited with the month
 * and the count released, never an amount. When other people or another sum wait than the page said
 * (`seen`), nothing is released. People only.
 */
export const confirmIncentiveMonth = defineCommand({
  name: 'hr.incentive.confirm_month',
  permission: 'hr.incentive.manage',
  minScope: 'all',
  peopleOnly: true,
  input: ConfirmIncentiveMonthInput,
  output: IncentiveMonthConfirmedDto,
  auditFields: ['monthEnd', 'releasedCount'],
  // Never an amount, not the one the page showed either.
  auditInput: ({ entityId, month }) => ({ entityId, month }),
  constraintReasons: {
    incentive_month_confirmed: 'incentive_month_confirmed',
    incentive_accrual_moved: 'concurrent_change',
  },
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const facts = MonthFacts.parse(
      await one<unknown>(
        ctx,
        sql`select app.incentive_month_facts(${input.entityId}::smallint,
                                             ${monthStart(input.month)}::date) as v`,
      ),
    );
    if (facts.closeId === null) {
      throw new DomainError('validation_failed', `month ${input.month} is not closed`, {
        reason: 'incentive_month_not_closed',
      });
    }
    if (facts.confirmed) {
      throw new DomainError('conflict', `month ${input.month} is confirmed already`, {
        reason: 'incentive_month_confirmed',
      });
    }
    if (input.seen !== undefined) {
      const ids = `{${facts.accruals.map((a) => a.id).join(',')}}`;
      const [waiting] = (await ctx.tx.execute(sql`
        select count(distinct coalesce(user_id, partner_id))::int as people,
               coalesce(sum(amount), 0)::numeric(14, 2)::text as amount
          from incentive_accruals where id = any (${ids}::uuid[])`)) as unknown as {
        people: number;
        amount: string;
      }[];
      // Should one of them move after this, the confirmation itself is refused (`concurrent_change`).
      await assertAsRead(ctx, {
        seen: input.seen,
        now: { ...waiting },
        dto: IncentiveMonthAsRead,
        // The platform takes an accrual out when its order is cancelled: nobody to name.
        by: {},
      });
    }
    const actor: Actor = { kind: 'principal', principal: ctx.principal };
    const rows = facts.accruals.map((a) => {
      transition(
        incentiveAccrualMachine,
        { state: a.state, partner: false, settledByCreditNote: false },
        'release',
        { actor, now: ctx.now, params: {} },
      );
      return { id: newId(), accrualId: a.id, from: a.state };
    });
    const released = await one<number>(
      ctx,
      sql`select app.incentive_confirm_month(${JSON.stringify({
        entityId: input.entityId,
        month: monthStart(input.month),
        rows,
      })}::jsonb) as v`,
    );
    ctx.audit({
      aggregateType: 'incentive_close',
      aggregateId: facts.closeId,
      entityId: input.entityId,
      after: { monthEnd: monthEndOf(input.month), releasedCount: released ?? 0 },
    });
    return { entityId: input.entityId, month: input.month, released: released ?? 0 };
  },
});

/** What `app.incentive_accrual_facts()` answers. */
const AccrualFacts = z.object({
  id: z.string(),
  state: IncentiveAccrualStateSchema,
  partner: z.boolean(),
  settledByCreditNote: z.boolean(),
});

/**
 * `hr.incentive.cancel`: HR cancels, with a reason, a referral partner's accrual whose order a
 * credit note left owing nothing, which no receipt will ever release (question 1 (a)): the only
 * cancel by hand. Audited with the state and the reason, never an amount. People only.
 */
export const cancelIncentive = defineCommand({
  name: 'hr.incentive.cancel',
  permission: 'hr.incentive.manage',
  minScope: 'all',
  peopleOnly: true,
  input: CancelIncentiveInput,
  output: IncentiveAccrualMovedDto,
  auditFields: ['state', 'cancelReason'],
  constraintReasons: {
    incentive_cancel_not_settled: 'incentive_cancel_not_settled',
    incentive_accrual_moved: 'concurrent_change',
  },
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const v = await one<unknown>(
      ctx,
      sql`select app.incentive_accrual_facts(${input.entityId}::smallint,
                                             ${input.accrualId}::uuid) as v`,
    );
    if (v === null) {
      throw new DomainError('not_found', `accrual ${input.accrualId} is not visible`, {
        reason: 'incentive_accrual_missing',
      });
    }
    const accrual = AccrualFacts.parse(v);
    const { to } = transition(incentiveAccrualMachine, accrual, 'cancel', {
      actor: { kind: 'principal', principal: ctx.principal },
      now: ctx.now,
      params: { reason: input.reason },
    });
    await ctx.tx.execute(
      sql`select app.incentive_cancel(${JSON.stringify({
        id: newId(),
        entityId: input.entityId,
        accrualId: accrual.id,
        from: accrual.state,
        reason: input.reason,
      })}::jsonb)`,
    );
    ctx.audit({
      aggregateType: 'incentive_accrual',
      aggregateId: accrual.id,
      entityId: input.entityId,
      before: { state: accrual.state },
      after: { state: to, cancelReason: input.reason },
    });
    return { accrualId: accrual.id, entityId: input.entityId, state: to };
  },
});
