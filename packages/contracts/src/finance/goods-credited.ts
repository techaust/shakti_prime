import { z } from 'zod';
import { MoneySchema } from '../catalogue/enums';
import { SalesOrderStateSchema } from '../dto/sales-order';
import { SearchTextSchema } from '../dto/search-text';
import { EntityIdSchema, IdSchema } from '../ids';
import { MONEY_NOTE_MAX, MONEY_NOTE_MIN } from './give-back';

/**
 * Credit notes to write (docs/runs/phase7/fu-goods-and-money.md, point 3): goods a customer sent back
 * that were credited, and the sale of an order cancelled since. Accounts write the credit note in Tally,
 * where it is matched with the order; or they say that the goods were never invoiced, so none is to
 * come.
 */

/** What the question showed: what the goods were sold for, GST included. */
export const GoodsCreditedAsRead = z.object({ amount: MoneySchema });
export type GoodsCreditedAsRead = z.infer<typeof GoodsCreditedAsRead>;

/** `finance.order.never_invoiced`: the goods of one return were never invoiced, and why. */
export const NeverInvoicedInput = z
  .object({
    entityId: EntityIdSchema,
    creditedId: IdSchema,
    note: z.string().trim().min(MONEY_NOTE_MIN).max(MONEY_NOTE_MAX),
    seen: GoodsCreditedAsRead.strict(),
  })
  .strict();
export type NeverInvoicedInput = z.input<typeof NeverInvoicedInput>;

/** What it took off what the order still pays, and what of it is owed back. */
export const NeverInvoicedDto = z
  .object({ orderId: IdSchema, takenOff: MoneySchema, owedBack: MoneySchema })
  .strict();
export type NeverInvoicedDto = z.infer<typeof NeverInvoicedDto>;

/** One company's credit notes to write, a page at a time, the longest waiting first. */
export const ListCreditNotesDueInput = z
  .object({
    entityId: EntityIdSchema,
    /** Part of the order's number or of the customer's name. */
    q: SearchTextSchema.optional(),
    cursor: z.string().max(512).optional(),
    limit: z.number().int().min(1).max(100).default(25),
  })
  .strict();
export type ListCreditNotesDueInput = z.input<typeof ListCreditNotesDueInput>;

export const CreditNoteDueDto = z
  .object({
    /** The credited goods; null for the sale of a cancelled order, whose credit note must come. */
    creditedId: IdSchema.nullable(),
    amount: MoneySchema,
    /** When the goods were received, or the order cancelled. */
    since: z.iso.datetime(),
    /** The order has a sale from Tally, so a credit note is expected. */
    invoiced: z.boolean(),
  })
  .strict();
export type CreditNoteDueDto = z.infer<typeof CreditNoteDueDto>;

export const CreditNoteDueRowDto = CreditNoteDueDto.extend({
  orderId: IdSchema,
  soNo: z.string(),
  orderState: SalesOrderStateSchema,
  accountId: IdSchema,
  /** The customer, as the caller reads customers; null when they may not. */
  customerName: z.string().nullable(),
}).strict();
export type CreditNoteDueRowDto = z.infer<typeof CreditNoteDueRowDto>;

export const CreditNotesDuePageDto = z
  .object({ items: z.array(CreditNoteDueRowDto), nextCursor: z.string().nullable() })
  .strict();
export type CreditNotesDuePageDto = z.infer<typeof CreditNotesDuePageDto>;

/** How many credit notes one company is still to write, and for how much, for Accounts' Home. */
export const CreditNotesDueCountDto = z
  .object({ entityId: EntityIdSchema, notes: z.number().int().min(0), amount: MoneySchema })
  .strict();
export type CreditNotesDueCountDto = z.infer<typeof CreditNotesDueCountDto>;

/** One order's credited goods, for the order's own page (`finance.read` over the order). */
export const ReadOrderGoodsCreditedInput = z
  .object({ entityId: EntityIdSchema, orderId: IdSchema })
  .strict();
export type ReadOrderGoodsCreditedInput = z.input<typeof ReadOrderGoodsCreditedInput>;

export const OrderGoodsCreditedDto = z
  .object({
    orderId: IdSchema,
    due: z.array(CreditNoteDueDto),
    /** What Accounts said was never invoiced: how much, when, by whom and why. */
    neverInvoiced: z.array(
      z
        .object({
          id: IdSchema,
          amount: MoneySchema,
          at: z.iso.datetime(),
          byName: z.string().nullable(),
          note: z.string(),
        })
        .strict(),
    ),
    /** The caller may say that goods were never invoiced. */
    canAnswer: z.boolean(),
  })
  .strict();
export type OrderGoodsCreditedDto = z.infer<typeof OrderGoodsCreditedDto>;
