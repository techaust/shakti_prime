import { z } from 'zod';
import { MoneySchema } from '../catalogue/enums';
import { EntityIdSchema, IdSchema } from '../ids';
import { CalendarDateSchema } from '../tax/engine';
import { listSortOf } from './list-sort';
import { CreditHoldReasonSchema } from './sales-order';

/** The views of `/dealer-credit`. */
export const DEALER_STANDING_VIEWS = ['attention', 'by_hand', 'all'] as const;
export const DealerStandingViewSchema = z.enum(DEALER_STANDING_VIEWS);
export type DealerStandingView = z.infer<typeof DealerStandingViewSchema>;

/** Why a dealer needs attention, the order in which the first one names how they stand. */
export const DEALER_ATTENTION_REASONS = [
  'over_limit',
  'overdue',
  'order_held',
  'no_limit',
] as const;
export const DealerAttentionReasonSchema = z.enum(DEALER_ATTENTION_REASONS);
export type DealerAttentionReason = z.infer<typeof DealerAttentionReasonSchema>;

/** One dealer in one company: a dealer of two companies is two rows. */
export const DealerStandingRowDto = z
  .object({
    entityId: EntityIdSchema,
    accountId: IdSchema,
    name: z.string(),
    town: z.string().nullable(),
    reasons: z.array(DealerAttentionReasonSchema),
    creditLimit: MoneySchema.nullable(),
    creditDays: z.number().int().nullable(),
    /** What they owe; null when no figure was ever entered or read from Tally. */
    outstanding: MoneySchema.nullable(),
    /** The day the figure stands at. */
    asOf: CalendarDateSchema.nullable(),
    /** Confirmed orders not yet in what they owe. */
    confirmedUnpaid: MoneySchema,
    /** What counts against the limit when an order is confirmed. */
    exposure: MoneySchema,
    /** What is left of the limit; null with no limit, and when it is passed. */
    left: MoneySchema.nullable(),
    /** By how much the limit is passed; null when it is not. */
    overBy: MoneySchema.nullable(),
    oldestUnpaidInvoiceNo: z.string().nullable(),
    oldestUnpaidInvoiceDate: CalendarDateSchema.nullable(),
    oldestUnpaidAgeDays: z.number().int().nullable(),
    /** Days beyond the credit days; null when nothing is late. */
    lateDays: z.number().int().min(1).nullable(),
    heldOrders: z.number().int().min(0),
    /** How many of those the dealer's credit is in order for by now, so they can be confirmed. */
    readyOrders: z.number().int().min(0),
    /** The figure is Tally's; otherwise it is entered by hand. */
    fromTally: z.boolean(),
  })
  .strict();
export type DealerStandingRowDto = z.infer<typeof DealerStandingRowDto>;

export const DealerStandingCountsDto = z
  .object({
    attention: z.number().int().min(0),
    by_hand: z.number().int().min(0),
    all: z.number().int().min(0),
  })
  .strict();
export type DealerStandingCountsDto = z.infer<typeof DealerStandingCountsDto>;

export const DealerStandingPageDto = z
  .object({
    items: z.array(DealerStandingRowDto),
    nextCursor: z.string().nullable(),
    /** Of the company and the search asked for. */
    counts: DealerStandingCountsDto,
  })
  .strict();
export type DealerStandingPageDto = z.infer<typeof DealerStandingPageDto>;

export const DealerStandingSortSchema = listSortOf(['over', 'late', 'name']);
export type DealerStandingSort = z.infer<typeof DealerStandingSortSchema>;

/** The dealers of one company, or of every company of the request. */
export const ListDealerStandingsInput = z
  .object({
    entityId: EntityIdSchema.optional(),
    view: DealerStandingViewSchema.default('attention'),
    q: z.string().trim().min(1).max(80).optional(),
    sort: DealerStandingSortSchema.optional(),
    cursor: z.string().max(2048).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export type ListDealerStandingsInput = z.input<typeof ListDealerStandingsInput>;

/** How many of a dealer's held orders its page names; `heldOrders` counts them all. */
export const HELD_ORDERS_SHOWN = 20;

export const DealerStandingDto = DealerStandingRowDto.extend({
  /** Who entered what they owe; null for Tally's figure, and when none was entered. */
  enteredByName: z.string().nullable(),
  /** The orders held for credit, the longest held first. */
  held: z.array(
    z
      .object({
        orderId: IdSchema,
        orderNo: z.string(),
        total: MoneySchema,
        heldAt: z.iso.datetime(),
        /** Why it would be held today; null once the dealer's credit is in order for it. */
        reason: CreditHoldReasonSchema.nullable(),
      })
      .strict(),
  ),
}).strict();
export type DealerStandingDto = z.infer<typeof DealerStandingDto>;

export const ReadDealerStandingInput = z
  .object({ entityId: EntityIdSchema, accountId: IdSchema })
  .strict();
export type ReadDealerStandingInput = z.input<typeof ReadDealerStandingInput>;
