import {
  DomainError,
  newId,
  SetTaxRateInput,
  TaxRateAsRead,
  TaxRateDto,
  TaxRateRowSchema,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, isNull } from 'drizzle-orm';
import { assertAsRead, lastChangeOf } from '../../command/as-read';
import { defineCommand } from '../../command/define-command';
import { istCalendarDate } from '../../numbering/financial-year';
import { endAfterLastDay, lastDayBefore } from '../../tax/last-day';
import { planPeriod } from '../../tax/periods';
import { effectiveOn } from '../../tax/resolve-rate';
import { assertTaxGroupScope } from './group-scope';
import { lockTaxPeriods, withLastDay } from './tax-rows';

/**
 * `tax.rate.set` (design §6, SAL-02): the one way a GST rate is recorded, from its first day to its
 * last or until changed. The rate of the HSN code or item that applies on the first day ends the
 * day before; when the new one has a last day, the old rate goes on after it (DOM-7). A rate that is
 * still to come stays, and the new one ends where it starts, so no day is left without a rate and
 * none has two (`planPeriod()`). Any other overlap is refused with `tax_rate_overlap`, which the
 * table's exclusion constraints answer too. Rates are shared by every company, so the audit rows
 * belong to no one company, and only a request acting for every company may record one
 * (`tax_group_scope`). Quotes keep the rate they were made with. The form sends the
 * rate it showed as the one to end (`seen`).
 */
export const setTaxRate = defineCommand({
  name: 'tax.rate.set',
  permission: 'tax.rates.write',
  minScope: 'entity',
  input: SetTaxRateInput,
  output: TaxRateDto,
  auditFields: ['hsn', 'ratePct', 'effectiveFrom', 'lastDay', 'sourceRef'],
  constraintReasons: {
    tax_rates_hsn_period_excl: 'tax_rate_overlap',
    tax_rates_item_period_excl: 'tax_rate_overlap',
  },
  async handler(ctx, input) {
    await assertTaxGroupScope(ctx);
    if (input.itemId !== undefined) {
      const [item] = await ctx.tx
        .select({ id: schema.items.id })
        .from(schema.items)
        .where(and(eq(schema.items.id, input.itemId), isNull(schema.items.archivedAt)))
        .limit(1);
      if (!item) {
        throw new DomainError('validation_failed', `item ${input.itemId} is not available`, {
          reason: 'tax_item_missing',
        });
      }
    }

    const tr = schema.taxRates;
    const target = { hsn: input.hsn ?? null, itemId: input.itemId ?? null };
    const actor = ctx.principal.id;
    await lockTaxPeriods(ctx, target.hsn ?? target.itemId ?? '');
    const periods = await ctx.tx
      .select()
      .from(tr)
      .where(target.hsn === null ? eq(tr.itemId, target.itemId ?? '') : eq(tr.hsn, target.hsn));
    const current = periods.find((p) => effectiveOn(p, input.effectiveFrom));
    if (input.seen !== undefined) {
      await assertAsRead(ctx, {
        seen: input.seen,
        now: { ratePct: current?.ratePct ?? null, effectiveFrom: current?.effectiveFrom ?? null },
        dto: TaxRateAsRead,
        by: lastChangeOf(current === undefined ? [] : [current]),
      });
    }
    const plan = planPeriod(
      periods,
      { from: input.effectiveFrom, to: endAfterLastDay(input.lastDay) },
      istCalendarDate(ctx.now),
    );
    if (plan === null) {
      throw new DomainError('validation_failed', 'the period overlaps another rate', {
        reason: 'tax_rate_overlap',
      });
    }
    const { cut } = plan;
    if (cut !== null) {
      await ctx.tx
        .update(tr)
        .set({ effectiveTo: input.effectiveFrom, updatedBy: actor })
        .where(eq(tr.id, cut.id));
      ctx.audit({
        aggregateType: 'tax_rate',
        aggregateId: cut.id,
        entityId: null,
        before: { lastDay: lastDayBefore(cut.effectiveTo) },
        after: { lastDay: lastDayBefore(input.effectiveFrom) },
      });
    }

    const [row] = await ctx.tx
      .insert(tr)
      .values({
        id: newId(),
        ...target,
        ratePct: input.ratePct,
        effectiveFrom: input.effectiveFrom,
        effectiveTo: plan.effectiveTo,
        plannedTo: plan.plannedTo,
        sourceRef: input.sourceRef ?? null,
        createdBy: actor,
      })
      .returning();
    if (!row) throw new DomainError('internal', 'tax rate insert returned no row');

    // The rate the new one cut goes on after it ends.
    let continuedRateId: string | null = null;
    if (cut !== null && plan.goesOnTo !== undefined && plan.effectiveTo !== null) {
      const [continued] = await ctx.tx
        .insert(tr)
        .values({
          id: newId(),
          ...target,
          ratePct: cut.ratePct,
          effectiveFrom: plan.effectiveTo,
          effectiveTo: plan.goesOnTo,
          plannedTo: cut.plannedTo,
          sourceRef: cut.sourceRef,
          createdBy: actor,
        })
        .returning();
      if (!continued) throw new DomainError('internal', 'tax rate insert returned no row');
      continuedRateId = continued.id;
      ctx.audit({
        aggregateType: 'tax_rate',
        aggregateId: continued.id,
        entityId: null,
        before: null,
        after: {
          hsn: continued.hsn,
          itemId: continued.itemId,
          ratePct: continued.ratePct,
          effectiveFrom: continued.effectiveFrom,
          lastDay: lastDayBefore(continued.effectiveTo),
          sourceRef: continued.sourceRef,
          continuesRateId: cut.id,
        },
      });
    }

    const dto = withLastDay(
      TaxRateRowSchema.parse({
        id: row.id,
        hsn: row.hsn,
        itemId: row.itemId,
        ratePct: row.ratePct,
        effectiveFrom: row.effectiveFrom,
        effectiveTo: row.effectiveTo,
      }),
    );
    ctx.audit({
      aggregateType: 'tax_rate',
      aggregateId: row.id,
      entityId: null,
      before: null,
      after: { ...dto, sourceRef: row.sourceRef, closedRateId: cut?.id ?? null, continuedRateId },
    });
    return dto;
  },
});
