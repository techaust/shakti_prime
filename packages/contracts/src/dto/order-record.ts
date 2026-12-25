import { z } from 'zod';
import { ItemUnitSchema, MoneySchema } from '../catalogue/enums';
import { IdSchema } from '../ids';

/** What happened to an order, by the rows that keep it. */
export const OrderHappeningSchema = z.enum([
  'made',
  'held',
  'released',
  'confirmed',
  'sent',
  'delivered',
  'returned',
  'cancelled',
]);
export type OrderHappening = z.infer<typeof OrderHappeningSchema>;

export const OrderHistoryEventDto = z
  .object({
    what: OrderHappeningSchema,
    at: z.iso.datetime(),
    /** Who did it, where the row keeps the person. */
    byName: z.string().nullable(),
    /** The dispatch's or the return's own number. */
    no: z.number().int().nullable(),
    /** The reason given: of a release, a return or a cancellation. */
    reason: z.string().nullable(),
  })
  .strict();
export type OrderHistoryEventDto = z.infer<typeof OrderHistoryEventDto>;

/** An order's History view, oldest first. */
export const OrderHistoryDto = z.object({ events: z.array(OrderHistoryEventDto) }).strict();
export type OrderHistoryDto = z.infer<typeof OrderHistoryDto>;

/** Of an order's planned payments, what is paid and what is still to pay; for `finance.read`. */
export const OrderPaidDto = z
  .object({
    /** Whether the payments are planned: before the confirmation there is nothing to pay yet. */
    planned: z.boolean(),
    paid: MoneySchema,
    /** A payment waived or cancelled is not still to pay. */
    toPay: MoneySchema,
  })
  .strict();
export type OrderPaidDto = z.infer<typeof OrderPaidDto>;

/**
 * What ends with a confirmed order when it is cancelled: what the question before it says. A null
 * is what the reader may not read, and never that there is none of it.
 */
export const OrderCancelEndsDto = z
  .object({
    /** The first items set aside for it, by name, and how many items there are in all. */
    stock: z
      .object({
        items: z.array(
          z.object({ name: z.string(), unit: ItemUnitSchema, qty: z.string() }).strict(),
        ),
        count: z.number().int().min(0),
      })
      .strict()
      .nullable(),
    project: z
      .union([
        z.literal('none'),
        z
          .object({
            id: IdSchema,
            projectNo: z.string(),
            /** `kept`: work on it has begun, so its Project Manager is told to close it. */
            becomes: z.enum(['cancelled', 'kept', 'finished']),
            /** The visits still to come that are cancelled with it, and the first one's time. */
            visits: z
              .object({
                count: z.number().int().min(0),
                confirmed: z.number().int().min(0),
                first: z.iso.datetime().nullable(),
              })
              .strict(),
          })
          .strict(),
      ])
      .nullable(),
    /** Whether a referral commission of it is cancelled. */
    commission: z.boolean().nullable(),
  })
  .strict();
export type OrderCancelEndsDto = z.infer<typeof OrderCancelEndsDto>;

/** A document of an order that exists and that the reader may open. */
export const OrderPaperDto = z
  .object({
    kind: z.enum(['quote', 'signed_quote', 'proforma', 'challan']),
    /** The document's own number; a signed copy carries its quote's. */
    no: z.string(),
    fileId: IdSchema,
    /** A cancelled proforma is kept, and says so. */
    cancelled: z.boolean(),
    at: z.iso.datetime(),
  })
  .strict();
export type OrderPaperDto = z.infer<typeof OrderPaperDto>;

/** An order's Papers view: the quote's own, then the proformas and the challans as they were made. */
export const OrderPapersDto = z.object({ papers: z.array(OrderPaperDto) }).strict();
export type OrderPapersDto = z.infer<typeof OrderPapersDto>;
