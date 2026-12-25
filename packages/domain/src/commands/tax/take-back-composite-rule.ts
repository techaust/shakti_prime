import { TakeBackCompositeRuleInput, TakenBackDto } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { eq, sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { lastDayBefore } from '../../tax/last-day';
import { sameSplit } from '../../tax/same-terms';
import { assertTaxGroupScope } from './group-scope';
import { lockTaxPeriods, takeBackRow, takenBackAlready } from './tax-rows';

/**
 * `tax.composite.take_back`: a split of goods and services entered by mistake is taken away, as
 * `tax.rate.take_back` takes a rate. One a quote or an order carries is refused with
 * `composite_rule_used`.
 */
export const takeBackCompositeRule = defineCommand({
  name: 'tax.composite.take_back',
  permission: 'tax.rates.write',
  minScope: 'entity',
  peopleOnly: true,
  input: TakeBackCompositeRuleInput,
  output: TakenBackDto,
  auditFields: [
    'segment',
    'goodsSharePct',
    'servicesSharePct',
    'goodsRatePct',
    'servicesRatePct',
    'effectiveFrom',
    'lastDay',
    'takenBackReason',
  ],
  async handler(ctx, input) {
    await assertTaxGroupScope(ctx);
    const cr = schema.compositeSupplyRules;
    const [asked] = await ctx.tx
      .select({ segment: cr.segment })
      .from(cr)
      .where(eq(cr.id, input.compositeRuleId))
      .limit(1);
    if (!asked) throw takenBackAlready(input.compositeRuleId);
    await lockTaxPeriods(ctx, asked.segment);
    const periods = await ctx.tx.select().from(cr).where(eq(cr.segment, asked.segment));
    const taken = periods.find((p) => p.id === input.compositeRuleId);
    if (!taken) throw takenBackAlready(input.compositeRuleId);
    const { goesOn, joined } = await takeBackRow(ctx, periods, taken, {
      remove: (id) => sql`select app.take_back_composite_rule(${id}::uuid) as removed`,
      used: 'composite_rule_used',
      sameTerms: sameSplit,
    });
    for (const gone of joined === null ? [taken] : [taken, joined]) {
      ctx.audit({
        aggregateType: 'composite_supply_rule',
        aggregateId: gone.id,
        entityId: null,
        before: {
          segment: gone.segment,
          goodsSharePct: gone.goodsSharePct,
          servicesSharePct: gone.servicesSharePct,
          goodsRatePct: gone.goodsRatePct,
          servicesRatePct: gone.servicesRatePct,
          effectiveFrom: gone.effectiveFrom,
          lastDay: lastDayBefore(gone.effectiveTo),
        },
        after: { takenBackReason: input.reason },
      });
    }
    if (goesOn !== null) {
      await ctx.tx
        .update(cr)
        .set({ effectiveTo: goesOn.effectiveTo, updatedBy: ctx.principal.id })
        .where(eq(cr.id, goesOn.period.id));
      ctx.audit({
        aggregateType: 'composite_supply_rule',
        aggregateId: goesOn.period.id,
        entityId: null,
        before: { lastDay: lastDayBefore(goesOn.period.effectiveTo) },
        after: { lastDay: lastDayBefore(goesOn.effectiveTo) },
      });
    }
    return { id: taken.id, goesOnId: goesOn?.period.id ?? null };
  },
});
