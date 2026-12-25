import { z } from 'zod';
import { HsnSchema } from '../../catalogue/enums';
import { SegmentSchema } from '../../crm/enums';
import { IdSchema } from '../../ids';
import { PercentSchema } from '../../tax/engine';

/** 0 to 100 with two decimals; anything else says so at its box. */
const Percentage = z
  .string()
  .refine((v) => PercentSchema.safeParse(v).success, { error: 'percent_invalid' });

/** A real calendar date, `YYYY-MM-DD`, read in IST like every document date. */
const EffectiveDate = z.iso.date({ error: 'date_invalid' });

/** The last day a rate applies, itself included. A day must follow it, so the last of all is out. */
const LastDay = EffectiveDate.refine((v) => v < '9999-12-31', { error: 'date_invalid' });

const endsOnOrAfterStart = (v: { effectiveFrom: string; lastDay?: string | undefined }) =>
  v.lastDay === undefined || v.lastDay >= v.effectiveFrom;

/** The rate a new one takes the place of, as its page showed it; null where none applies then. */
export const TaxRateAsRead = z.object({
  ratePct: PercentSchema.nullable(),
  effectiveFrom: z.iso.date().nullable(),
});
export type TaxRateAsRead = z.infer<typeof TaxRateAsRead>;

/**
 * `tax.rate.set` (design §6, SAL-02): Accounts sets the GST rate of an HSN code or of one item
 * from a date, to its last day or until changed. The rate that applied then ends the day before, and
 * one still to come follows it; any other overlap with a rate of the same code or item is refused.
 */
export const SetTaxRateInput = z
  .object({
    hsn: HsnSchema.optional(),
    itemId: IdSchema.optional(),
    ratePct: Percentage,
    effectiveFrom: EffectiveDate,
    lastDay: LastDay.optional(),
    /** The notification or circular the rate comes from. */
    sourceRef: z.string().trim().min(1).max(120).optional(),
    seen: TaxRateAsRead.strict().optional(),
  })
  .strict()
  .refine((v) => (v.hsn === undefined) !== (v.itemId === undefined), {
    error: 'exactly one of hsn or itemId',
    path: ['hsn'],
  })
  .refine(endsOnOrAfterStart, {
    error: 'last_day_too_soon',
    path: ['lastDay'],
  });
export type SetTaxRateInput = z.infer<typeof SetTaxRateInput>;

/**
 * The split a new one takes the place of, as its page showed it; null where none applies then.
 */
export const CompositeRuleAsRead = z.object({
  goodsSharePct: PercentSchema.nullable(),
  servicesSharePct: PercentSchema.nullable(),
  goodsRatePct: PercentSchema.nullable(),
  servicesRatePct: PercentSchema.nullable(),
  effectiveFrom: z.iso.date().nullable(),
});
export type CompositeRuleAsRead = z.infer<typeof CompositeRuleAsRead>;

/**
 * `tax.composite.set` (design §6, ADR 0007): Accounts sets the goods and services split of a
 * composite supply for a segment from a date (solar 70:30). The shares add up to 100.
 */
export const SetCompositeRuleInput = z
  .object({
    segment: SegmentSchema,
    goodsSharePct: Percentage,
    servicesSharePct: Percentage,
    goodsRatePct: Percentage,
    servicesRatePct: Percentage,
    effectiveFrom: EffectiveDate,
    lastDay: LastDay.optional(),
    seen: CompositeRuleAsRead.strict().optional(),
  })
  .strict()
  .refine(
    (v) =>
      Math.round(Number(v.goodsSharePct) * 100) + Math.round(Number(v.servicesSharePct) * 100) ===
      10_000,
    { error: 'shares_not_whole', path: ['servicesSharePct'] },
  )
  .refine(endsOnOrAfterStart, {
    error: 'last_day_too_soon',
    path: ['lastDay'],
  });
export type SetCompositeRuleInput = z.infer<typeof SetCompositeRuleInput>;

/** Why somebody took a rate or a split back, kept in the activity log. */
const TakeBackReason = z.string().trim().min(3, { error: 'reason_too_short' }).max(300);

/**
 * `tax.rate.take_back`: a rate that no quote, order or purchase order carries is taken away, and the
 * one before it goes on in its place. One that was used is refused.
 */
export const TakeBackTaxRateInput = z
  .object({ taxRateId: IdSchema, reason: TakeBackReason })
  .strict();
export type TakeBackTaxRateInput = z.infer<typeof TakeBackTaxRateInput>;

/** `tax.composite.take_back`: the same for a split of goods and services. */
export const TakeBackCompositeRuleInput = z
  .object({ compositeRuleId: IdSchema, reason: TakeBackReason })
  .strict();
export type TakeBackCompositeRuleInput = z.infer<typeof TakeBackCompositeRuleInput>;

/** What goes on in the place of what was taken back: null when nothing applies on its first day. */
export const TakenBackDto = z.object({ id: IdSchema, goesOnId: IdSchema.nullable() }).strict();
export type TakenBackDto = z.infer<typeof TakenBackDto>;
