import {
  CompositeRuleAsRead,
  CompositeRuleRowSchema,
  DomainError,
  newId,
  SetCompositeRuleInput,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, isNull, lt } from 'drizzle-orm';
import { assertAsRead, lastChangeOf } from '../../command/as-read';
import { defineCommand } from '../../command/define-command';
import { assertTaxGroupScope } from './group-scope';
import { lockTaxPeriods } from './tax-rows';

/**
 * `tax.composite.set` (design §6, ADR 0007): the goods and services split of a composite supply
 * for a segment from a date. The rule that was open-ended ends where the new one starts; when the
 * new one has an end date, the old rule carries on from that date, open-ended, so no day is left
 * without a rule (DOM-7). Any other overlap is refused by the exclusion constraint, which answers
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
  output: CompositeRuleRowSchema,
  auditFields: [
    'segment',
    'goodsSharePct',
    'servicesSharePct',
    'goodsRatePct',
    'servicesRatePct',
    'effectiveFrom',
    'effectiveTo',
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
    const [open] = await ctx.tx
      .select()
      .from(cr)
      .where(
        and(
          eq(cr.segment, input.segment),
          isNull(cr.effectiveTo),
          lt(cr.effectiveFrom, input.effectiveFrom),
        ),
      )
      .limit(1)
      .for('update');
    if (input.seen !== undefined) {
      await assertAsRead(ctx, {
        seen: input.seen,
        now: {
          goodsSharePct: open?.goodsSharePct ?? null,
          servicesSharePct: open?.servicesSharePct ?? null,
          goodsRatePct: open?.goodsRatePct ?? null,
          servicesRatePct: open?.servicesRatePct ?? null,
          effectiveFrom: open?.effectiveFrom ?? null,
        },
        dto: CompositeRuleAsRead,
        by: lastChangeOf(open === undefined ? [] : [open]),
      });
    }
    if (open) {
      await ctx.tx
        .update(cr)
        .set({ effectiveTo: input.effectiveFrom, updatedBy: actor })
        .where(eq(cr.id, open.id));
      ctx.audit({
        aggregateType: 'composite_supply_rule',
        aggregateId: open.id,
        entityId: null,
        before: { effectiveTo: null },
        after: { effectiveTo: input.effectiveFrom },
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
        effectiveTo: input.effectiveTo ?? null,
        createdBy: actor,
      })
      .returning();
    if (!row) throw new DomainError('internal', 'composite rule insert returned no row');

    // The rule the new one cut carries on after it ends.
    let continuedRuleId: string | null = null;
    if (open && row.effectiveTo !== null) {
      const [continued] = await ctx.tx
        .insert(cr)
        .values({
          id: newId(),
          segment: input.segment,
          goodsSharePct: open.goodsSharePct,
          servicesSharePct: open.servicesSharePct,
          goodsRatePct: open.goodsRatePct,
          servicesRatePct: open.servicesRatePct,
          effectiveFrom: row.effectiveTo,
          effectiveTo: null,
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
          effectiveTo: null,
          continuesRuleId: open.id,
        },
      });
    }

    const dto = CompositeRuleRowSchema.parse({
      id: row.id,
      segment: row.segment,
      goodsSharePct: row.goodsSharePct,
      servicesSharePct: row.servicesSharePct,
      goodsRatePct: row.goodsRatePct,
      servicesRatePct: row.servicesRatePct,
      effectiveFrom: row.effectiveFrom,
      effectiveTo: row.effectiveTo,
    });
    ctx.audit({
      aggregateType: 'composite_supply_rule',
      aggregateId: row.id,
      entityId: null,
      before: null,
      after: { ...dto, closedRuleId: open?.id ?? null, continuedRuleId },
    });
    return dto;
  },
});
