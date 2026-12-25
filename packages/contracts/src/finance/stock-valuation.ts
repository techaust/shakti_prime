import { z } from 'zod';
import { MoneySchema, SignedMoneySchema } from '../catalogue/enums';
import { EntityIdSchema, IdSchema } from '../ids';
import { CalendarDateSchema } from '../tax/engine';

/**
 * The monthly stock valuation check (docs/03-roadmap-appendix/phase5.md §7.3, FIN-06): per company
 * and month, the BOS's stock value at the close of the month's last day beside Tally's closing
 * stock value, with the difference and a note. Read and written only with `finance.cost.read`;
 * the values never leave these DTOs (no event, audit value, notification or agent input carries
 * them). A correction is a new version with its reason; the BOS value stays as first recorded.
 */

/** A calendar month, `2026-10`. */
export const StockCheckMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export type StockCheckMonth = z.infer<typeof StockCheckMonthSchema>;

/** Where Tally's figure came from: typed in by Accounts, or the connector's stock summary. */
export const STOCK_CHECK_TALLY_SOURCES = ['entered', 'connector'] as const;
export const StockCheckTallySourceSchema = z.enum(STOCK_CHECK_TALLY_SOURCES);
export type StockCheckTallySource = z.infer<typeof StockCheckTallySourceSchema>;

export const STOCK_CHECK_NOTE_MAX = 500;
export const STOCK_CHECK_REASON_MAX = 300;

const NoteSchema = z.string().trim().min(1).max(STOCK_CHECK_NOTE_MAX);

/**
 * `finance.stock_valuation.record`: the first check of a company's month, once the month is over.
 * `shownValue` is the stock's value here as the person compared it: the command works out its own,
 * and records nothing when the two differ (`stock_value_changed`).
 */
export const RecordStockValuationInput = z
  .object({
    entityId: EntityIdSchema,
    month: StockCheckMonthSchema,
    shownValue: MoneySchema,
    /** Tally's closing stock value for the month's last day. */
    tallyValue: MoneySchema,
    note: NoteSchema.optional(),
  })
  .strict();
export type RecordStockValuationInput = z.input<typeof RecordStockValuationInput>;

/**
 * `finance.stock_valuation.revise`: a corrected Tally figure or note for a month already checked,
 * as the next version after `version` (the one the person corrected), with the reason.
 */
export const ReviseStockValuationInput = z
  .object({
    entityId: EntityIdSchema,
    month: StockCheckMonthSchema,
    version: z.number().int().min(1),
    tallyValue: MoneySchema,
    note: NoteSchema.optional(),
    reason: z.string().trim().min(1).max(STOCK_CHECK_REASON_MAX),
  })
  .strict();
export type ReviseStockValuationInput = z.input<typeof ReviseStockValuationInput>;

/** One version of a company's check for a month. */
export const StockValuationCheckDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    month: StockCheckMonthSchema,
    monthEnd: CalendarDateSchema,
    version: z.number().int().min(1),
    bosValue: MoneySchema,
    tallyValue: MoneySchema,
    tallySource: StockCheckTallySourceSchema,
    /** The BOS value less Tally's. */
    difference: SignedMoneySchema,
    note: z.string().nullable(),
    reviseReason: z.string().nullable(),
    recordedAt: z.iso.datetime(),
    recordedByName: z.string().nullable(),
  })
  .strict();
export type StockValuationCheckDto = z.infer<typeof StockValuationCheckDto>;

/** `/finance/stock-valuation`: a company's months, newest first, each at its current version. */
export const ListStockValuationChecksInput = z
  .object({
    entityId: EntityIdSchema,
    cursor: z.string().max(512).optional(),
    limit: z.number().int().min(1).max(60).default(24),
  })
  .strict();
export type ListStockValuationChecksInput = z.input<typeof ListStockValuationChecksInput>;

export const StockValuationCheckPageDto = z
  .object({
    items: z.array(StockValuationCheckDto),
    nextCursor: z.string().nullable(),
  })
  .strict();
export type StockValuationCheckPageDto = z.infer<typeof StockValuationCheckPageDto>;

/** A company's month: every version, newest first. */
export const ReadStockValuationHistoryInput = z
  .object({ entityId: EntityIdSchema, month: StockCheckMonthSchema })
  .strict();
export type ReadStockValuationHistoryInput = z.input<typeof ReadStockValuationHistoryInput>;

export const StockValuationHistoryDto = z
  .object({
    entityId: EntityIdSchema,
    month: StockCheckMonthSchema,
    versions: z.array(StockValuationCheckDto),
  })
  .strict();
export type StockValuationHistoryDto = z.infer<typeof StockValuationHistoryDto>;

/** `/finance/stock-valuation/new`: the stock's value here at the close of a month that is over. */
export const ReadMonthStockValueInput = z
  .object({ entityId: EntityIdSchema, month: StockCheckMonthSchema })
  .strict();
export type ReadMonthStockValueInput = z.input<typeof ReadMonthStockValueInput>;

/**
 * What `finance.stock_valuation.record` would store as the BOS value if it ran now; the command
 * works it out again and stores its own. `recorded` says the month already has its check.
 */
export const MonthStockValueDto = z
  .object({
    entityId: EntityIdSchema,
    month: StockCheckMonthSchema,
    monthEnd: CalendarDateSchema,
    bosValue: MoneySchema,
    recorded: z.boolean(),
  })
  .strict();
export type MonthStockValueDto = z.infer<typeof MonthStockValueDto>;
