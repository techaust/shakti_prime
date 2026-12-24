import { z } from 'zod';
import { MoneySchema } from '../../catalogue/enums';
import { PriceListStateSchema } from '../../dto/reads';
import { EntityIdSchema, IdSchema } from '../../ids';

/**
 * `pricing.list.create` (SAL-01, BLUEPRINT §8.3): a price list version for a tier, for one
 * company or (with no company) for the whole group, from a date that is today or later. It starts
 * as a draft holding a copy of the prices in force on the day before it starts: the company's own
 * list of that tier then, else the group's. A draft prices nothing until `pricing.list.approve`.
 */
export const CreatePriceListInput = z
  .object({
    /** A tier's code (`retail`, `dealer`, `commercial` or one added later). */
    tierCode: z.string().trim().min(1).max(40),
    entityId: EntityIdSchema.optional(),
    effectiveFrom: z.iso.date(),
  })
  .strict();
export type CreatePriceListInput = z.infer<typeof CreatePriceListInput>;

/** A price of a draft another person set, by its place in the log of price changes. */
export const PriceSetByOther = z.object({ id: IdSchema, name: z.string(), price: MoneySchema });
export type PriceSetByOther = z.infer<typeof PriceSetByOther>;

/** How many of the prices others set last a draft shows. */
export const PRICES_BY_OTHERS_SHOWN = 5;

/**
 * What a draft's page showed whoever approves it: how many items and kits it leaves without a
 * price, and the prices other people set last, one for each item or kit, the newest first. One set since is one they have not
 * read; the prices they typed themselves are no news to them.
 */
export const DraftAsRead = z.object({
  notPriced: z.number().int().min(0),
  setByOthers: z.array(PriceSetByOther).max(PRICES_BY_OTHERS_SHOWN),
});
export type DraftAsRead = z.infer<typeof DraftAsRead>;

/**
 * `pricing.list.approve`: the draft becomes the tier's list from its start date. The list live on
 * that date ends where it starts, and it ends itself where a later approved list starts.
 */
export const ApprovePriceListInput = z
  .object({ priceListId: IdSchema, seen: DraftAsRead.strict().optional() })
  .strict();
export type ApprovePriceListInput = z.infer<typeof ApprovePriceListInput>;

/** What the page of a list showed whoever withdraws it: a draft, or a list that waits for its day. */
export const PriceListAsRead = z.object({ state: PriceListStateSchema });
export type PriceListAsRead = z.infer<typeof PriceListAsRead>;

/**
 * `pricing.list.archive`: withdraws a draft or a scheduled list. A live or ended list is kept, since
 * quotes were priced from it.
 */
export const ArchivePriceListInput = z
  .object({ priceListId: IdSchema, seen: PriceListAsRead.strict().optional() })
  .strict();
export type ArchivePriceListInput = z.infer<typeof ArchivePriceListInput>;
