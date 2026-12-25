import {
  CompositeRuleAsRead,
  CompositeRuleDto,
  CompositeRuleRowSchema,
  DomainError,
  newId,
  SetCompositeRuleInput,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { eq } from 'drizzle-orm';
import { assertAsRead, lastChangeOf } from '../../command/as-read';
import { defineCommand } from '../../command/define-command';
import { istCalendarDate } from '../../numbering/financial-year';
import { endAfterLastDay, lastDayBefore } from '../../tax/last-day';
import { planPeriod } from '../../tax/periods';
import { effectiveOn } from '../../tax/resolve-rate';
import { assertTaxGroupScope } from './group-scope';
import { lockTaxPeriods, withLastDay } from './tax-rows';

/**
 * `tax.composite.set` (design §6, ADR 0007): the goods and services split of a composite supply
 * for a segment, from its first day to its last or until changed. It takes its place among the
 * segment's other splits as a rate does among its code's (`planPeriod()`, `tax.rate.set`): no day
 * is left without a split and none has two. Any other overlap is refused with
 * `composite_rule_overlap`.
 * Rules are shared by every company, so the audit rows belong to no one company, and only a request
 * acting for every company may record one (`tax_group_scope`). The form sends the split it showed as
 * the one to end (`seen`).
 */
export const setCompositeRule = defineCommand({
  name: 'tax.composite.set',
  permission: 'tax.rates.write',
  minScope: 'entity',
  input: SetCompositeRuleInput,
  output: CompositeRuleDto,
  auditFields: [
    'segment',
    'goodsSharePct',
    'servicesSharePct',
    'goodsRatePct',
    'servicesRatePct',
    'effectiveFrom',
    'lastDay',
  ],
  constraintReasons: {
    composite_supply_rules_period_excl: 'composite_rule_overlap',
    composite_supply_rules_share_check: 'composite_share_total',
  },
  async handler(ctx, input) {
    await assertTaxGroupScope(ctx);
    const cr = schema.compositeSupplyRules;
    const actor = ctx.principal.id;
    await lockTaxPeriods(ctx, input.segment);
    const periods = await ctx.tx.select().from(cr).where(eq(cr.segment, input.segment));
    const current = periods.find((p) => effectiveOn(p, input.effectiveFrom));
    if (input.seen !== undefined) {
      await assertAsRead(ctx, {
        seen: input.seen,
        now: {
          goodsSharePct: current?.goodsSharePct ?? null,
          servicesSharePct: current?.servicesSharePct ?? null,
          goodsRatePct: current?.goodsRatePct ?? null,
          servicesRatePct: current?.servicesRatePct ?? null,
          effectiveFrom: current?.effectiveFrom ?? null,
        },
        dto: CompositeRuleAsRead,
        by: lastChangeOf(current === undefined ? [] : [current]),
      });
    }
    const plan = planPeriod(
      periods,
      { from: input.effectiveFrom, to: endAfterLastDay(input.lastDay) },
      istCalendarDate(ctx.now),
    );
    if (plan === null) {
      throw new DomainError('validation_failed', 'the period overlaps another split', {
        reason: 'composite_rule_overlap',
      });
    }
    const { cut } = plan;
    if (cut !== null) {
      await ctx.tx
        .update(cr)
        .set({ effectiveTo: input.effectiveFrom, updatedBy: actor })
        .where(eq(cr.id, cut.id));
      ctx.audit({
        aggregateType: 'composite_supply_rule',
        aggregateId: cut.id,
        entityId: null,
        before: { lastDay: lastDayBefore(cut.effectiveTo) },
        after: { lastDay: lastDayBefore(input.effectiveFrom) },
      });
    }

    const [row] = await ctx.tx
      .insert(cr)
      .values({
        id: newId(),
        segment: input.segment,
        goodsSharePct: input.goodsSharePct,
        servicesSharePct: input.servicesSharePct,
        goodsRatePct: input.goodsRatePct,
        servicesRatePct: input.servicesRatePct,
        effectiveFrom: input.effectiveFrom,
        effectiveTo: plan.effectiveTo,
        plannedTo: plan.plannedTo,
        createdBy: actor,
      })
      .returning();
    if (!row) throw new DomainError('internal', 'composite rule insert returned no row');

    // The rule the new one cut goes on after it ends.
    let continuedRuleId: string | null = null;
    if (cut !== null && plan.goesOnTo !== undefined && plan.effectiveTo !== null) {
      const [continued] = await ctx.tx
        .insert(cr)
        .values({
          id: newId(),
          segment: input.segment,
          goodsSharePct: cut.goodsSharePct,
          servicesSharePct: cut.servicesSharePct,
          goodsRatePct: cut.goodsRatePct,
          servicesRatePct: cut.servicesRatePct,
          effectiveFrom: plan.effectiveTo,
          effectiveTo: plan.goesOnTo,
          plannedTo: cut.plannedTo,
          createdBy: actor,
        })
        .returning();
      if (!continued) throw new DomainError('internal', 'composite rule insert returned no row');
      continuedRuleId = continued.id;
      ctx.audit({
        aggregateType: 'composite_supply_rule',
        aggregateId: continued.id,
        entityId: null,
        before: null,
        after: {
          segment: continued.segment,
          goodsSharePct: continued.goodsSharePct,
          servicesSharePct: continued.servicesSharePct,
          goodsRatePct: continued.goodsRatePct,
          servicesRatePct: continued.servicesRatePct,
          effectiveFrom: continued.effectiveFrom,
          lastDay: lastDayBefore(continued.effectiveTo),
          continuesRuleId: cut.id,
        },
      });
    }

    const dto = withLastDay(
      CompositeRuleRowSchema.parse({
        id: row.id,
        segment: row.segment,
        goodsSharePct: row.goodsSharePct,
        servicesSharePct: row.servicesSharePct,
        goodsRatePct: row.goodsRatePct,
        servicesRatePct: row.servicesRatePct,
        effectiveFrom: row.effectiveFrom,
        effectiveTo: row.effectiveTo,
      }),
    );
    ctx.audit({
      aggregateType: 'composite_supply_rule',
      aggregateId: row.id,
      entityId: null,
      before: null,
      after: { ...dto, closedRuleId: cut?.id ?? null, continuedRuleId },
    });
    return dto;
  },
});
