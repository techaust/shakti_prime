import { z } from 'zod';
import { ItemUnitSchema } from '../catalogue/enums';
import { EntityIdSchema, IdSchema } from '../ids';
import { OrderViewPageDto, OrderViewRowDto, SalesOrderStateSchema } from './sales-order';

/**
 * An order as whoever dispatches it reads it (`inventory.dispatch.write`): what to pack, for whom
 * and where, and what it waits for. A dispatcher may read no lead, and so not the order itself
 * (`SalesOrderDto`): these shapes hold no field for a rate, an amount, a tax or a total, nor for
 * the lead, the quote or the customer's record. The holds, dispatches and returns of the order are
 * read with the stock grants (`ReservationListDto`, `OrderDispatchesDto`, `ReturnSheetDto`).
 */

/**
 * Why an order is not on its way, each said in words and never with an amount: nobody has confirmed
 * it, it is held for the customer's credit, a payment due before dispatch is not in, the customer's
 * loan is not through or was turned down, or some of its stock is still to come.
 */
export const ORDER_WAITS = [
  'confirmation',
  'credit',
  'payment',
  'loan',
  'loan_rejected',
  'stock',
] as const;
export const OrderWaitSchema = z.enum(ORDER_WAITS);
export type OrderWait = z.infer<typeof OrderWaitSchema>;

/** One row of `/orders` for a dispatcher. */
export const OrderWithoutPricesRowDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    soNo: z.string(),
    customerName: z.string(),
    state: SalesOrderStateSchema,
    creditHeld: z.boolean(),
    createdAt: z.iso.datetime(),
  })
  .strict();
export type OrderWithoutPricesRowDto = z.infer<typeof OrderWithoutPricesRowDto>;

export const OrderWithoutPricesPageDto = z
  .object({ items: z.array(OrderWithoutPricesRowDto), nextCursor: z.string().nullable() })
  .strict();
export type OrderWithoutPricesPageDto = z.infer<typeof OrderWithoutPricesPageDto>;

/** An item or kit of the order and how much of it. */
export const OrderLineWithoutPricesDto = z
  .object({
    id: IdSchema,
    position: z.number().int().min(1),
    itemId: IdSchema.nullable(),
    kitId: IdSchema.nullable(),
    sku: z.string(),
    description: z.string(),
    unit: ItemUnitSchema,
    qty: z.string(),
  })
  .strict();
export type OrderLineWithoutPricesDto = z.infer<typeof OrderLineWithoutPricesDto>;

/** One order for the page a dispatcher opens. */
export const OrderWithoutPricesDto = OrderWithoutPricesRowDto.extend({
  /** The site's address, a line each, as the dispatch sheet shows it. */
  addressLines: z.array(z.string()),
  waits: z.array(OrderWaitSchema),
  lines: z.array(OrderLineWithoutPricesDto),
}).strict();
export type OrderWithoutPricesDto = z.infer<typeof OrderWithoutPricesDto>;

/** One row of a view of `/orders` for a dispatcher: what `OrderViewRowDto` says, without the total. */
export const OrderViewRowWithoutPricesDto = OrderViewRowDto.omit({
  grandTotal: true,
  madeByName: true,
});
export type OrderViewRowWithoutPricesDto = z.infer<typeof OrderViewRowWithoutPricesDto>;

export const OrderViewPageWithoutPricesDto = OrderViewPageDto.extend({
  items: z.array(OrderViewRowWithoutPricesDto),
});
export type OrderViewPageWithoutPricesDto = z.infer<typeof OrderViewPageWithoutPricesDto>;
