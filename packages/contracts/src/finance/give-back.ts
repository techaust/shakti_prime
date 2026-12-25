import { z } from 'zod';
import { MoneySchema } from '../catalogue/enums';
import { SalesOrderStateSchema } from '../dto/sales-order';
import { SearchTextSchema } from '../dto/search-text';
import { EntityIdSchema, IdSchema } from '../ids';
import { CalendarDateSchema } from '../tax/engine';
import { RECON_ORDERS_MAX, ReconOrderDto } from './reconciliation';

/**
 * Money to give back (docs/runs/phase7/fu-goods-and-money.md): what a customer paid on an order that
 * was then cancelled, a receipt that came after it, and what a receipt brought beyond what its order
 * owed. It stands before Accounts until they settle it, in their own words, since what may become of
 * such money is the CA's to say; nothing is written to Tally.
 */

/** A sum that may stand below nought: more was settled than Tally's records say was paid. */
export const OwedBackSchema = z.string().regex(/^-?\d{1,12}\.\d{2}$/);

/** The fewest and most letters that say how money was settled, or why that is taken back. */
export const MONEY_NOTE_MIN = 3;
export const MONEY_NOTE_MAX = 300;
const Note = z.string().trim().min(MONEY_NOTE_MIN).max(MONEY_NOTE_MAX);

/** What the question of a settlement showed: what is owed back of the order. */
export const OrderMoneyAsRead = z.object({ owed: OwedBackSchema });
export type OrderMoneyAsRead = z.infer<typeof OrderMoneyAsRead>;

/** `finance.order.money.settle`: how much of it is settled now, and how. */
export const SettleOrderMoneyInput = z
  .object({
    entityId: EntityIdSchema,
    orderId: IdSchema,
    amount: MoneySchema,
    note: Note,
    seen: OrderMoneyAsRead.strict(),
  })
  .strict();
export type SettleOrderMoneyInput = z.input<typeof SettleOrderMoneyInput>;

/** `finance.order.money.unsettle`: a settlement recorded by mistake, taken back whole, and why. */
export const UnsettleOrderMoneyInput = z
  .object({ entityId: EntityIdSchema, settlementId: IdSchema, note: Note })
  .strict();
export type UnsettleOrderMoneyInput = z.input<typeof UnsettleOrderMoneyInput>;

/** What is owed back of the order after either. */
export const OrderMoneyLeftDto = z.object({ orderId: IdSchema, owed: OwedBackSchema }).strict();
export type OrderMoneyLeftDto = z.infer<typeof OrderMoneyLeftDto>;

/** What the question showed: what the receipt left over, and what the other order owes. */
export const RestAsRead = z.object({ left: MoneySchema, owed: MoneySchema });
export type RestAsRead = z.infer<typeof RestAsRead>;

/**
 * `finance.recon.link_rest`: what the match `linkId` of a receipt left over pays another open order
 * of the same customer, up to what that order owes.
 */
export const LinkRestInput = z
  .object({
    entityId: EntityIdSchema,
    voucherId: IdSchema,
    linkId: IdSchema,
    orderId: IdSchema,
    seen: RestAsRead.strict(),
  })
  .strict();
export type LinkRestInput = z.input<typeof LinkRestInput>;

/** One company's orders with money to give back, a page at a time, the longest waiting first. */
export const ListMoneyToGiveBackInput = z
  .object({
    entityId: EntityIdSchema,
    /** Part of the order's number or of the customer's name. */
    q: SearchTextSchema.optional(),
    cursor: z.string().max(512).optional(),
    limit: z.number().int().min(1).max(100).default(25),
  })
  .strict();
export type ListMoneyToGiveBackInput = z.input<typeof ListMoneyToGiveBackInput>;

/** A receipt with something left over that another open order of the customer could take. */
export const RestOfReceiptDto = z
  .object({
    voucherId: IdSchema,
    linkId: IdSchema,
    voucherNo: z.string(),
    voucherDate: CalendarDateSchema,
    left: MoneySchema,
  })
  .strict();
export type RestOfReceiptDto = z.infer<typeof RestOfReceiptDto>;

export const MoneyToGiveBackRowDto = z
  .object({
    orderId: IdSchema,
    soNo: z.string(),
    orderState: SalesOrderStateSchema,
    accountId: IdSchema,
    /** The customer, as the caller reads customers; null when they may not. */
    customerName: z.string().nullable(),
    owed: OwedBackSchema,
    /** Since when: the later of the payment and the cancellation, or when the receipt was matched. */
    since: z.iso.datetime().nullable(),
    rests: z.array(RestOfReceiptDto),
  })
  .strict();
export type MoneyToGiveBackRowDto = z.infer<typeof MoneyToGiveBackRowDto>;

export const MoneyToGiveBackPageDto = z
  .object({ items: z.array(MoneyToGiveBackRowDto), nextCursor: z.string().nullable() })
  .strict();
export type MoneyToGiveBackPageDto = z.infer<typeof MoneyToGiveBackPageDto>;

/**
 * How many orders of one company stand under To give back, and how much is owed back in all, for
 * Accounts' Home. An order with more settled than was paid is counted, and adds nothing to the sum.
 */
export const MoneyToGiveBackCountDto = z
  .object({ entityId: EntityIdSchema, orders: z.number().int().min(0), owed: MoneySchema })
  .strict();
export type MoneyToGiveBackCountDto = z.infer<typeof MoneyToGiveBackCountDto>;

/** What a receipt left over, and the orders that could take it: the page of `finance.recon.link_rest`. */
export const ReadReceiptRestInput = z
  .object({ entityId: EntityIdSchema, voucherId: IdSchema })
  .strict();
export type ReadReceiptRestInput = z.input<typeof ReadReceiptRestInput>;

export const ReceiptRestDto = RestOfReceiptDto.extend({
  /** The order the receipt is matched to, which had no use for it. */
  orderId: IdSchema,
  soNo: z.string(),
  customerName: z.string().nullable(),
  /** The customer's other open orders that still owe something, the oldest first. */
  orders: z.array(ReconOrderDto).max(RECON_ORDERS_MAX),
  more: z.boolean(),
}).strict();
export type ReceiptRestDto = z.infer<typeof ReceiptRestDto>;

/** One order's money to give back, and what was settled of it, for the order's own page. */
export const ReadOrderMoneyInput = z
  .object({ entityId: EntityIdSchema, orderId: IdSchema })
  .strict();
export type ReadOrderMoneyInput = z.input<typeof ReadOrderMoneyInput>;

export const OrderMoneyDto = z
  .object({
    orderId: IdSchema,
    owed: OwedBackSchema,
    since: z.iso.datetime().nullable(),
    /** The caller may settle it (`finance.payment.write`). */
    canSettle: z.boolean(),
    settlements: z.array(
      z
        .object({
          id: IdSchema,
          amount: MoneySchema,
          note: z.string(),
          at: z.iso.datetime(),
          byName: z.string().nullable(),
          /** Taken back since: when, by whom and why. */
          takenBack: z
            .object({ at: z.iso.datetime(), byName: z.string().nullable(), note: z.string() })
            .strict()
            .nullable(),
        })
        .strict(),
    ),
  })
  .strict();
export type OrderMoneyDto = z.infer<typeof OrderMoneyDto>;
