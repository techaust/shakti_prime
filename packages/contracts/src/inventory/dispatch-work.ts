import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../ids';
import { DispatchHoldSchema, DispatchRowDto, DispatchStateSchema } from './dispatch';
import { StockQtySchema } from './stock';
import { TabCountSchema } from './stock-work';

/**
 * The Dispatch screens' list, tabs and search, and the bins a picker walks to (vs-stock). A list
 * reads the company it is given, or every company of the request when it is given none. No DTO
 * here carries a value or a cost, and what a dispatch waits for comes as reasons only.
 */

/** The tabs: to pick and ready to leave, on the road, and delivered on any day. */
export const DISPATCH_WORK_VIEWS = ['to_do', 'on_the_road', 'delivered'] as const;
export const DispatchWorkViewSchema = z.enum(DISPATCH_WORK_VIEWS);
export type DispatchWorkView = z.infer<typeof DispatchWorkViewSchema>;

/** The two kinds of work *To do* holds, as Home's lines name them. */
export const DISPATCH_TO_DO_KINDS = ['to_pick', 'ready'] as const;
export const DispatchToDoKindSchema = z.enum(DISPATCH_TO_DO_KINDS);
export type DispatchToDoKind = z.infer<typeof DispatchToDoKindSchema>;

export const ListDispatchWorkInput = z
  .object({
    /** One company; left out, every company of the request. */
    entityId: EntityIdSchema.optional(),
    view: DispatchWorkViewSchema,
    /** Only what is to be picked, or only what is ready (*To do* alone). */
    kind: DispatchToDoKindSchema.optional(),
    /** Only an e-way bill that has run out or is about to (*On the road* alone). */
    billEnds: z.boolean().optional(),
    /** The hub it leaves from. */
    hubId: IdSchema.optional(),
    /** Days in India it was delivered on, both included (*Delivered* alone). */
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    cursor: z.string().max(1024).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict()
  .refine((v) => v.kind === undefined || v.view === 'to_do', { path: ['kind'] })
  .refine((v) => v.billEnds !== true || v.view === 'on_the_road', { path: ['billEnds'] })
  .refine((v) => (v.from === undefined && v.to === undefined) || v.view === 'delivered', {
    path: ['from'],
  })
  .refine((v) => v.from === undefined || v.to === undefined || v.from <= v.to, { path: ['to'] });
export type ListDispatchWorkInput = z.input<typeof ListDispatchWorkInput>;

export const DispatchWorkRowDto = DispatchRowDto.extend({
  /** The lines it carries, and how many are picked whole. */
  lines: z.number().int().min(0),
  linesPicked: z.number().int().min(0),
  /**
   * What keeps a ready dispatch from leaving, as `readDispatchHolds()` answers the same reader;
   * empty in any other state.
   */
  holds: z.array(DispatchHoldSchema),
  /** On the road with an e-way bill that has lapsed or is about to. */
  ewayLapsing: z.boolean(),
}).strict();
export type DispatchWorkRowDto = z.infer<typeof DispatchWorkRowDto>;

export const DispatchWorkPageDto = z
  .object({ items: z.array(DispatchWorkRowDto), nextCursor: z.string().nullable() })
  .strict();
export type DispatchWorkPageDto = z.infer<typeof DispatchWorkPageDto>;

/** The numbers beside Dispatch's tabs, without a filter. */
export const ReadDispatchTabsInput = z.object({ entityId: EntityIdSchema.optional() }).strict();
export type ReadDispatchTabsInput = z.input<typeof ReadDispatchTabsInput>;

export const DispatchTabsDto = z
  .object({ toDo: TabCountSchema, onTheRoad: TabCountSchema, delivered: TabCountSchema })
  .strict();
export type DispatchTabsDto = z.infer<typeof DispatchTabsDto>;

/** At most this many dispatches a search answers. */
export const DISPATCH_FIND_LIMIT = 50;

/** Finds a dispatch by its number, its challan's, its order's or its customer's name. */
export const FindDispatchesInput = z
  .object({
    entityId: EntityIdSchema.optional(),
    q: z.string().trim().min(1).max(80),
    /** Only dispatches in these states; left out, in any. */
    states: z.array(DispatchStateSchema).min(1).max(5).optional(),
    limit: z.number().int().min(1).max(DISPATCH_FIND_LIMIT).default(20),
  })
  .strict();
export type FindDispatchesInput = z.input<typeof FindDispatchesInput>;

export const DispatchFoundDto = z
  .object({
    /** The closest first. */
    items: z.array(DispatchWorkRowDto),
    /** More match than are shown: the person types more of it. */
    more: z.boolean(),
  })
  .strict();
export type DispatchFoundDto = z.infer<typeof DispatchFoundDto>;

export const ReadPickBinsInput = z
  .object({ entityId: EntityIdSchema, dispatchId: IdSchema })
  .strict();
export type ReadPickBinsInput = z.input<typeof ReadPickBinsInput>;

/**
 * The bins each line of a dispatch is picked from at its hub: those its order's holds are in, or
 * for a transfer, which has no holds, the storage bins with free stock of the item.
 */
export const PickBinsDto = z
  .object({
    dispatchId: IdSchema,
    lines: z.array(
      z
        .object({
          lineId: IdSchema,
          bins: z.array(
            z.object({ binId: IdSchema, code: z.string(), qty: StockQtySchema }).strict(),
          ),
          /**
           * Whether a live count of the hub covers the item and hides its bins from this reader, so
           * that no bin here does not mean that none holds it.
           */
          counted: z.boolean(),
        })
        .strict(),
    ),
  })
  .strict();
export type PickBinsDto = z.infer<typeof PickBinsDto>;
