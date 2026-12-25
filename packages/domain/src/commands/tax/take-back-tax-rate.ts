import { TakeBackTaxRateInput, TakenBackDto } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { eq, sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { lastDayBefore } from '../../tax/last-day';
import { sameRate } from '../../tax/same-terms';
import { assertTaxGroupScope } from './group-scope';
import { lockTaxPeriods, takeBackRow, takenBackAlready } from './tax-rows';

/**
 * `tax.rate.take_back`: a GST rate entered by mistake is taken away, with its reason in the activity
 * log. Only a rate no quote, order or purchase order carries: one that was used is refused with
 * `tax_rate_used`, also when the paper is being made at the same moment, since the removal waits for
 * it (`app.take_back_tax_rate()`). The rate before it goes on in its place, to the end it had.
 */
export const takeBackTaxRate = defineCommand({
  name: 'tax.rate.take_back',
  permission: 'tax.rates.write',
  minScope: 'entity',
  peopleOnly: true,
  input: TakeBackTaxRateInput,
  output: TakenBackDto,
  auditFields: ['hsn', 'ratePct', 'effectiveFrom', 'lastDay', 'sourceRef', 'takenBackReason'],
  async handler(ctx, input) {
    await assertTaxGroupScope(ctx);
    const tr = schema.taxRates;
    const [asked] = await ctx.tx
      .select({ hsn: tr.hsn, itemId: tr.itemId })
      .from(tr)
      .where(eq(tr.id, input.taxRateId))
      .limit(1);
    if (!asked) throw takenBackAlready(input.taxRateId);
    await lockTaxPeriods(ctx, asked.hsn ?? asked.itemId ?? '');
    const periods = await ctx.tx
      .select()
      .from(tr)
      .where(asked.hsn === null ? eq(tr.itemId, asked.itemId ?? '') : eq(tr.hsn, asked.hsn));
    const taken = periods.find((p) => p.id === input.taxRateId);
    if (!taken) throw takenBackAlready(input.taxRateId);
    const { goesOn, joined } = await takeBackRow(ctx, periods, taken, {
      remove: (id) => sql`select app.take_back_tax_rate(${id}::uuid) as removed`,
      used: 'tax_rate_used',
      sameTerms: sameRate,
    });
    for (const gone of joined === null ? [taken] : [taken, joined]) {
      ctx.audit({
        aggregateType: 'tax_rate',
        aggregateId: gone.id,
        entityId: null,
        before: {
          hsn: gone.hsn,
          itemId: gone.itemId,
          ratePct: gone.ratePct,
          effectiveFrom: gone.effectiveFrom,
          lastDay: lastDayBefore(gone.effectiveTo),
          sourceRef: gone.sourceRef,
        },
        after: { takenBackReason: input.reason },
      });
    }
    if (goesOn !== null) {
      await ctx.tx
        .update(tr)
        .set({ effectiveTo: goesOn.effectiveTo, updatedBy: ctx.principal.id })
        .where(eq(tr.id, goesOn.period.id));
      ctx.audit({
        aggregateType: 'tax_rate',
        aggregateId: goesOn.period.id,
        entityId: null,
        before: { lastDay: lastDayBefore(goesOn.period.effectiveTo) },
        after: { lastDay: lastDayBefore(goesOn.effectiveTo) },
      });
    }
    return { id: taken.id, goesOnId: goesOn?.period.id ?? null };
  },
});
