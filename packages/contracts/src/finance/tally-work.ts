import { z } from 'zod';
import { EntityIdSchema } from '../ids';
import { StockCheckMonthSchema } from './stock-valuation';

/**
 * Tally work (docs/runs/phase7/vs-money.md point 8): the four screens Accounts work Tally's records
 * on, as tabs with counts, and when Tally was last read. Nothing here changes Tally.
 */

export const TallyWorkInput = z.object({ entityId: EntityIdSchema }).strict();
export type TallyWorkInput = z.input<typeof TallyWorkInput>;

/**
 * What each tab holds for one company, for whoever matches Tally's records (`finance.recon.write`);
 * the stock's months are null for a person who may not read stock values.
 */
export const TallyWorkCountsDto = z
  .object({
    entityId: EntityIdSchema,
    /** Records waiting to be matched to an order (`listReconQueue`). */
    toMatch: z.number().int().min(0),
    /** Daily checks held until a person confirms them (`listHeldTallySnapshots`). */
    heldChecks: z.number().int().min(0),
    /**
     * Months that have ended and have no month-end stock recorded, with the oldest of them: every
     * one since the first recorded, or the last month alone while none ever was.
     */
    monthsToRecord: z
      .object({ months: z.number().int().min(0), oldest: StockCheckMonthSchema.nullable() })
      .strict()
      .nullable(),
    /** Records matched to an order (`listLinkedVouchers`). */
    matched: z.number().int().min(0),
  })
  .strict();
export type TallyWorkCountsDto = z.infer<typeof TallyWorkCountsDto>;

/**
 * When the connector last reached one of the company's books in Tally without a problem, or sent
 * records of one, whichever is later; null when neither is known.
 */
export const TallyLastReadDto = z
  .object({ entityId: EntityIdSchema, lastReadAt: z.iso.datetime().nullable() })
  .strict();
export type TallyLastReadDto = z.infer<typeof TallyLastReadDto>;
