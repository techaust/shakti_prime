import { z } from 'zod';
import { MoneySchema } from '../catalogue/enums';
import { ExpenseClaimStateSchema } from './expenses';

/** Who did it; null for one the reader may not name. */
const By = z.string().nullable();

/** A record's match: its order's number as the reader reads orders, and who made it. */
const MatchMade = {
  order: z.string().nullable(),
  by: By,
  /** Matched without a person, as Tally's own order number or GSTIN says. */
  automatic: z.boolean(),
};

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
  /** The Tally record was changed in Tally: what it comes to now, which may be the sum shown. */
  z.object({ what: z.literal('record'), amount: MoneySchema, sameSum: z.boolean() }).strict(),
  /** The Tally record to match is already matched, or gone from Tally. */
  z
    .object({
      what: z.literal('record_matched'),
      ...MatchMade,
    })
    .strict(),
  z.object({ what: z.literal('record_gone') }).strict(),
  /** The match to undo is undone already, or the record is matched to another order since. */
  z.object({ what: z.literal('match_undone'), by: By, automatic: z.boolean() }).strict(),
  z
    .object({
      what: z.literal('match_moved'),
      ...MatchMade,
    })
    .strict(),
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
  /**
   * What marking a daily check's records as removed would do now. `sameCounts`: as many records and
   * payments as shown, but not the same orders.
   */
  z
    .object({
      what: z.literal('check'),
      records: z.number().int().nonnegative(),
      payments: z.number().int().nonnegative(),
      sameCounts: z.boolean(),
    })
    .strict(),
  /** The month's stock was recorded, or corrected, by a colleague: what is recorded now. */
  z
    .object({
      what: z.literal('month_stock'),
      version: z.number().int().positive(),
      bosValue: MoneySchema,
      tallyValue: MoneySchema,
      note: z.string().nullable(),
      by: By,
    })
    .strict(),
  /** The daily check was confirmed already. */
  z.object({ what: z.literal('check_confirmed'), by: By }).strict(),
]);
export type MoneyChangeDto = z.infer<typeof MoneyChangeDto>;
