import { z } from 'zod';
import { MoneySchema } from '../../catalogue/enums';
import { PriceListStateSchema } from '../../dto/reads';
import { IdSchema } from '../../ids';

/**
 * What the page showed beside the box a price is typed in: whether quotes use the list, and what the
 * item or kit sells for on it; null while it has no price there.
 */
export const PriceAsRead = z.object({
  state: PriceListStateSchema,
  price: MoneySchema.nullable(),
});
export type PriceAsRead = z.infer<typeof PriceAsRead>;

/**
 * `pricing.price.set`: an Executive sets the price of one item or kit on a price list (SAL-01).
 * Every change is logged; there is no other way to change a price.
 */
export const SetPriceInput = z
  .object({
    priceListId: IdSchema,
    itemId: IdSchema.optional(),
    kitId: IdSchema.optional(),
    price: MoneySchema.refine((p) => Number(p) > 0, { error: 'price must be above zero' }),
    reason: z.string().trim().min(1).max(200).optional(),
    /** So a price meant for a draft never reaches a list in use, nor takes the place of one unread. */
    seen: PriceAsRead.strict(),
  })
  .strict()
  .refine((v) => (v.itemId === undefined) !== (v.kitId === undefined), {
    error: 'exactly one of itemId or kitId',
    path: ['itemId'],
  });
export type SetPriceInput = z.infer<typeof SetPriceInput>;
