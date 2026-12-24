import { z } from 'zod';
import { MoneySchema } from '../catalogue/enums';
import { ExpenseClaimStateSchema } from './expenses';

/**
 * What moved between a money page and the press on it. A command that pays, matches or decides is
 * sent what the person was shown and does nothing when that is no longer so; its refusal carries
 * one of these (`details.changed`), so the question can say what changed. Each holds only what the
 * same person reads on the page itself.
 */
export const MoneyChangeDto = z.discriminatedUnion('what', [
  /** Claims of the month shown that a colleague's payment took meanwhile. */
  z
    .object({
      what: z.literal('claims_paid'),
      claims: z.number().int().positive(),
      total: MoneySchema,
      /** Who paid them; null when it was more than one person, or one the reader may not name. */
      by: z.string().nullable(),
    })
    .strict(),
  /** The Tally record was changed in Tally: what it comes to now. */
  z.object({ what: z.literal('record'), amount: MoneySchema }).strict(),
  /** The order's payments moved: what it still owes now. */
  z.object({ what: z.literal('order'), owed: MoneySchema }).strict(),
  /** The claim went on to another step, or was decided. */
  z
    .object({
      what: z.literal('claim'),
      state: ExpenseClaimStateSchema,
      by: z.string().nullable(),
    })
    .strict(),
  /** What marking a daily check's records as removed would do now. */
  z
    .object({
      what: z.literal('check'),
      records: z.number().int().nonnegative(),
      payments: z.number().int().nonnegative(),
    })
    .strict(),
]);
export type MoneyChangeDto = z.infer<typeof MoneyChangeDto>;
