import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../ids';
import {
  LIVE_STOCK_COUNT_STATES,
  StockCountProgressDto,
  StockCountRowDto,
  StockCountStateSchema,
} from './counts';
import { TabCountSchema } from './stock-work';

/**
 * The Stock counts list and its tabs (vs-stock). The list says how far a count has come and what a
 * posted one corrected. It has no field for what the ledger expects or for how many items differ:
 * before posting, that number comes from `readCountDifferences()` alone, for
 * `inventory.stock.adjust`.
 */

export const COUNT_WORK_VIEWS = ['open', 'finished'] as const;
export const CountWorkViewSchema = z.enum(COUNT_WORK_VIEWS);
export type CountWorkView = z.infer<typeof CountWorkViewSchema>;

const isLive = (state: string): boolean =>
  (LIVE_STOCK_COUNT_STATES as readonly string[]).includes(state);

export const ListCountWorkInput = z
  .object({
    /** One company; left out, every company of the request. */
    entityId: EntityIdSchema.optional(),
    view: CountWorkViewSchema,
    /** Only the counts of the view in this state. */
    state: StockCountStateSchema.optional(),
    cursor: z.string().max(512).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict()
  .refine((v) => v.state === undefined || isLive(v.state) === (v.view === 'open'), {
    path: ['state'],
  });
export type ListCountWorkInput = z.input<typeof ListCountWorkInput>;

export const CountWorkRowDto = StockCountRowDto.extend({
  /** A live count's progress, for those who count or review; null for anyone else. */
  progress: StockCountProgressDto.nullable(),
  /**
   * How many items a posted count corrected, as its movements in the ledger say, an item in two
   * bins being two. Null for a count
   * that is not posted, and while another count hides those movements from this reader.
   */
  itemsCorrected: z.number().int().min(0).nullable(),
}).strict();
export type CountWorkRowDto = z.infer<typeof CountWorkRowDto>;

export const CountWorkPageDto = z
  .object({ items: z.array(CountWorkRowDto), nextCursor: z.string().nullable() })
  .strict();
export type CountWorkPageDto = z.infer<typeof CountWorkPageDto>;

export const ReadCountTabsInput = z.object({ entityId: EntityIdSchema.optional() }).strict();
export type ReadCountTabsInput = z.input<typeof ReadCountTabsInput>;

export const CountTabsDto = z.object({ open: TabCountSchema, finished: TabCountSchema }).strict();
export type CountTabsDto = z.infer<typeof CountTabsDto>;

/** How many items differ in counts waiting for review (`inventory.stock.adjust`). */
export const ReadCountDifferencesInput = z
  .object({ countIds: z.array(IdSchema).min(1).max(100) })
  .strict();
export type ReadCountDifferencesInput = z.input<typeof ReadCountDifferencesInput>;

export const CountDifferencesDto = z
  .object({
    counts: z.array(z.object({ countId: IdSchema, itemsDiffer: z.number().int().min(0) }).strict()),
  })
  .strict();
export type CountDifferencesDto = z.infer<typeof CountDifferencesDto>;
