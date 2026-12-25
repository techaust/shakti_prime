import {
  DomainError,
  newId,
  SetTaxRateInput,
  TaxRateAsRead,
  TaxRateRowSchema,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, isNull, lt } from 'drizzle-orm';
import { assertAsRead, lastChangeOf } from '../../command/as-read';
import { defineCommand } from '../../command/define-command';
import { assertTaxGroupScope } from './group-scope';
import { lockTaxPeriods } from './tax-rows';

/**
 * `tax.rate.set` (design §6, SAL-02): the one way a GST rate is recorded. The rate of an HSN code
 * or an item that was open-ended ends where the new one starts; when the new one has an end date,
 * the old rate carries on from that date, open-ended, so no day is left without a rate (DOM-7).
 * Any other overlap is refused by
 * the table's exclusion constraints, which answer `tax_rate_overlap`. Rates are shared by every
 * company, so the audit rows belong to no one company, and only a request acting for every company
 * may record one (`tax_group_scope`). Quotes keep the rate they were made with. The form sends the
 * rate it showed as the one to end (`seen`).
 */
export const setTaxRate = defineCommand({
  name: 'tax.rate.set',
  permission: 'tax.rates.write',
  minScope: 'entity',
  input: SetTaxRateInput,
  output: TaxRateRowSchema,
  auditFields: ['hsn', 'ratePct', 'effectiveFrom', 'effectiveTo', 'sourceRef'],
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
    const target =
      input.hsn !== undefined ? eq(tr.hsn, input.hsn) : eq(tr.itemId, input.itemId ?? '');
    const actor = ctx.principal.id;
    await lockTaxPeriods(ctx, input.hsn ?? input.itemId ?? '');
    const [open] = await ctx.tx
      .select()
      .from(tr)
      .where(and(target, isNull(tr.effectiveTo), lt(tr.effectiveFrom, input.effectiveFrom)))
      .limit(1)
      .for('update');
    if (input.seen !== undefined) {
      await assertAsRead(ctx, {
        seen: input.seen,
        now: { ratePct: open?.ratePct ?? null, effectiveFrom: open?.effectiveFrom ?? null },
        dto: TaxRateAsRead,
        by: lastChangeOf(open === undefined ? [] : [open]),
      });
    }
    if (open) {
      await ctx.tx
        .update(tr)
        .set({ effectiveTo: input.effectiveFrom, updatedBy: actor })
        .where(eq(tr.id, open.id));
      ctx.audit({
        aggregateType: 'tax_rate',
        aggregateId: open.id,
        entityId: null,
        before: { effectiveTo: null },
        after: { effectiveTo: input.effectiveFrom },
      });
    }

    const [row] = await ctx.tx
      .insert(tr)
      .values({
        id: newId(),
        hsn: input.hsn ?? null,
        itemId: input.itemId ?? null,
        ratePct: input.ratePct,
        effectiveFrom: input.effectiveFrom,
        effectiveTo: input.effectiveTo ?? null,
        sourceRef: input.sourceRef ?? null,
        createdBy: actor,
      })
      .returning();
    if (!row) throw new DomainError('internal', 'tax rate insert returned no row');

    // The rate the new one cut carries on after it ends.
    let continuedRateId: string | null = null;
    if (open && row.effectiveTo !== null) {
      const [continued] = await ctx.tx
        .insert(tr)
        .values({
          id: newId(),
          hsn: input.hsn ?? null,
          itemId: input.itemId ?? null,
          ratePct: open.ratePct,
          effectiveFrom: row.effectiveTo,
          effectiveTo: null,
          sourceRef: open.sourceRef,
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
          effectiveTo: null,
          sourceRef: continued.sourceRef,
          continuesRateId: open.id,
        },
      });
    }

    const dto = TaxRateRowSchema.parse({
      id: row.id,
      hsn: row.hsn,
      itemId: row.itemId,
      ratePct: row.ratePct,
      effectiveFrom: row.effectiveFrom,
      effectiveTo: row.effectiveTo,
    });
    ctx.audit({
      aggregateType: 'tax_rate',
      aggregateId: row.id,
      entityId: null,
      before: null,
      after: { ...dto, sourceRef: row.sourceRef, closedRateId: open?.id ?? null, continuedRateId },
    });
    return dto;
  },
});
