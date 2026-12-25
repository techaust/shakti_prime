import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../ids';
import {
  ReturnKindSchema,
  ReturnStateSchema,
  SurplusSourceKindSchema,
  SurplusStateSchema,
  type ReturnState,
} from './returns';
import { StockQtySchema } from './stock';
import { HiddenHubDto, StockTotalSchema, TabCountSchema } from './stock-work';

/**
 * The Returns and leftovers screens' lists (vs-returns). A list reads the company it is given, or
 * every company of the request when it is given none. No DTO here carries a value, a cost or a
 * rate, and what a return, a leftover or a waiting order says of another record is a link: nothing
 * is held or set aside by it.
 */

/** The words a list of returns, leftover stock or claims is searched by. */
export const WorkSearchSchema = z.string().trim().min(1).max(80);

/** The returns' tabs: what waits for a person, and what is over. */
export const RETURN_WORK_VIEWS = ['to_do', 'finished'] as const;
export const ReturnWorkViewSchema = z.enum(RETURN_WORK_VIEWS);
export type ReturnWorkView = z.infer<typeof ReturnWorkViewSchema>;

/** The states each tab holds. */
export const RETURN_VIEW_STATES = {
  to_do: ['draft', 'received'],
  finished: ['closed', 'sent', 'cancelled'],
} as const satisfies Record<ReturnWorkView, readonly ReturnState[]>;

export const ListReturnWorkInput = z
  .object({
    /** One company; left out, every company of the request. */
    entityId: EntityIdSchema.optional(),
    view: ReturnWorkViewSchema,
    kind: ReturnKindSchema.optional(),
    /** Only the returns of the view in this state. */
    state: ReturnStateSchema.optional(),
    /** The hub the goods come back to, or leave from. */
    hubId: IdSchema.optional(),
    /** The customer or the vendor, a serial number on the return, or the return's number. */
    q: WorkSearchSchema.optional(),
    cursor: z.string().max(512).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict()
  .refine(
    (v) =>
      v.state === undefined ||
      (RETURN_VIEW_STATES[v.view] as readonly ReturnState[]).includes(v.state),
    { path: ['state'] },
  );
export type ListReturnWorkInput = z.input<typeof ListReturnWorkInput>;

/**
 * What a return waits for: a customer's goods to be received, received goods to be decided, or
 * goods to be sent to the vendor.
 */
export const RETURN_WAITS = ['receive', 'decide', 'send'] as const;
export const ReturnWaitSchema = z.enum(RETURN_WAITS);
export type ReturnWait = z.infer<typeof ReturnWaitSchema>;

export const ReturnWorkRowDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    returnNo: z.number().int().min(1),
    kind: ReturnKindSchema,
    state: ReturnStateSchema,
    /** The customer it comes from, or the vendor it goes to; null where the reader may not know. */
    party: z.string().nullable(),
    /** The dispatch's number (a customer's return) or the receipt's (goods for a vendor). */
    sourceNo: z.string(),
    sourceId: IdSchema,
    hubName: z.string(),
    reason: z.string(),
    cancelReason: z.string().nullable(),
    firstItem: z.string(),
    lines: z.number().int().min(0),
    /** The lines with something still to decide. */
    linesToDecide: z.number().int().min(0),
    /** Null once it is finished. */
    waitsFor: ReturnWaitSchema.nullable(),
    createdAt: z.iso.datetime(),
    /** When it reached its state: received, closed, sent or cancelled. */
    stateChangedAt: z.iso.datetime(),
  })
  .strict();
export type ReturnWorkRowDto = z.infer<typeof ReturnWorkRowDto>;

export const ReturnWorkPageDto = z
  .object({ items: z.array(ReturnWorkRowDto), nextCursor: z.string().nullable() })
  .strict();
export type ReturnWorkPageDto = z.infer<typeof ReturnWorkPageDto>;

/** The numbers beside the page's three tabs, without a filter. */
export const ReadReturnTabsInput = z.object({ entityId: EntityIdSchema.optional() }).strict();
export type ReadReturnTabsInput = z.input<typeof ReadReturnTabsInput>;

export const ReturnTabsDto = z
  .object({ toDo: TabCountSchema, leftovers: TabCountSchema, finished: TabCountSchema })
  .strict();
export type ReturnTabsDto = z.infer<typeof ReturnTabsDto>;

// --- Start a return, or log leftovers -------------------------------------------------------------

/** At most this many deliveries or receipts a search answers. */
export const RETURN_SOURCE_FIND_LIMIT = 50;

/**
 * The last deliveries a customer's return or leftovers can be started from, or the last receipts
 * goods can go back to a vendor from; with a text, those it finds.
 */
export const ListReturnSourcesInput = z
  .object({
    entityId: EntityIdSchema.optional(),
    kind: ReturnKindSchema,
    q: z.string().trim().min(1).max(80).optional(),
    cursor: z.string().max(512).optional(),
    limit: z.number().int().min(1).max(RETURN_SOURCE_FIND_LIMIT).default(20),
  })
  .strict()
  .refine((v) => v.q === undefined || v.cursor === undefined, { path: ['cursor'] });
export type ListReturnSourcesInput = z.input<typeof ListReturnSourcesInput>;

export const ReturnSourceRowDto = z
  .object({
    kind: ReturnKindSchema,
    sourceId: IdSchema,
    entityId: EntityIdSchema,
    /** The dispatch's number, or the receipt's. */
    sourceNo: z.string(),
    /** The sales order's number, or the purchase order's; null where the reader may not know. */
    orderNo: z.string().nullable(),
    /** The customer, or the vendor; null where the reader may not know. */
    party: z.string().nullable(),
    /** The site's village and district (a delivery alone). */
    place: z.string().nullable(),
    hubName: z.string(),
    /** When it was delivered, or received. */
    at: z.iso.datetime(),
    firstItem: z.string(),
    lines: z.number().int().min(0),
    /** Whether everything on it came back or went back already. */
    nothingLeft: z.boolean(),
    /**
     * Whether its order still takes a return: a sales order not yet invoiced or closed, a purchase
     * order not closed. Null where the reader may not know. Leftovers are logged either way.
     */
    orderTakesReturn: z.boolean().nullable(),
  })
  .strict();
export type ReturnSourceRowDto = z.infer<typeof ReturnSourceRowDto>;

export const ReturnSourcePageDto = z
  .object({
    items: z.array(ReturnSourceRowDto),
    /** Null for the answer to a search, which has no next page. */
    nextCursor: z.string().nullable(),
    /** More match than a search shows: the person types more of it. */
    more: z.boolean(),
  })
  .strict();
export type ReturnSourcePageDto = z.infer<typeof ReturnSourcePageDto>;

// --- A return's lines ------------------------------------------------------------------------------

export const ReadReturnWaitersInput = z
  .object({ entityId: EntityIdSchema, returnId: IdSchema })
  .strict();
export type ReadReturnWaitersInput = z.input<typeof ReadReturnWaitersInput>;

/**
 * The items still to decide on a customer's return that other orders of the company wait for. An
 * order waits for an item in the company, not at a hub: its stock may come from any.
 */
export const ReturnWaitersDto = z
  .object({
    returnId: IdSchema,
    items: z.array(
      z
        .object({
          itemId: IdSchema,
          /** How many orders wait for it, and for how much in all. */
          orders: z.number().int().min(1),
          qty: StockTotalSchema,
        })
        .strict(),
    ),
  })
  .strict();
export type ReturnWaitersDto = z.infer<typeof ReturnWaitersDto>;

// --- Leftovers -------------------------------------------------------------------------------------

export const ListLeftoversInput = z
  .object({
    entityId: EntityIdSchema.optional(),
    state: SurplusStateSchema.default('available'),
    hubId: IdSchema.optional(),
    itemId: IdSchema.optional(),
    /** The item, its serial number, the customer it came back from, or their return's number. */
    q: WorkSearchSchema.optional(),
    cursor: z.string().max(512).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export type ListLeftoversInput = z.input<typeof ListLeftoversInput>;

/** At most this many dispatches a leftover names. */
export const LEFTOVER_USES_SHOWN = 3;

export const LeftoverUseDto = z
  .object({
    dispatchId: IdSchema,
    dispatchNo: z.number().int().min(1),
    customerName: z.string().nullable(),
    /** How much of the leftover its line may take now. */
    qty: StockQtySchema,
  })
  .strict();
export type LeftoverUseDto = z.infer<typeof LeftoverUseDto>;

export const LeftoverRowDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    itemId: IdSchema,
    sku: z.string(),
    itemName: z.string(),
    serialNo: z.string().nullable(),
    hubId: IdSchema,
    hubName: z.string(),
    binCode: z.string(),
    /** What is left of it, or what was held, used or written off. */
    qty: StockQtySchema,
    state: SurplusStateSchema,
    note: z.string().nullable(),
    createdAt: z.iso.datetime(),
    /** Where it came from; the number and the customer are null where there is none to tell. */
    source: z
      .object({
        kind: SurplusSourceKindSchema,
        id: IdSchema.nullable(),
        no: z.string().nullable(),
        customerName: z.string().nullable(),
      })
      .strict(),
    /** The dispatches being picked at its hub that could use it, the longest waiting first. */
    uses: z.array(LeftoverUseDto).max(LEFTOVER_USES_SHOWN),
    moreUses: z.boolean(),
    /** The dispatch it is held for or left with. */
    takenBy: z
      .object({ dispatchId: IdSchema, dispatchNo: z.number().int().min(1) })
      .strict()
      .nullable(),
  })
  .strict();
export type LeftoverRowDto = z.infer<typeof LeftoverRowDto>;

export const LeftoverPageDto = z
  .object({
    items: z.array(LeftoverRowDto),
    nextCursor: z.string().nullable(),
    /** The hubs whose stock a live count hides from this reader. */
    hiddenHubs: z.array(HiddenHubDto),
  })
  .strict();
export type LeftoverPageDto = z.infer<typeof LeftoverPageDto>;
