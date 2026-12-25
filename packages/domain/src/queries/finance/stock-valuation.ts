import {
  DomainError,
  ListStockValuationChecksInput,
  MonthStockValueDto,
  ReadMonthStockValueInput,
  ReadStockValuationHistoryInput,
  StockValuationCheckDto,
  StockValuationCheckPageDto,
  StockValuationHistoryDto,
  type Principal,
} from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { and, desc, eq, getTableColumns, lt } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import { istCalendarDate } from '../../numbering/financial-year';
import { readStockValuation } from '../inventory/stock';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';

/**
 * The monthly stock valuation checks (docs/03-roadmap-appendix/phase5.md §7.3): a company's months
 * at their current version, and one month's every version. Only with `finance.cost.read` for the
 * company, which the read policy asks too; the rows carry values, so nothing else reads them.
 */

export interface StockValuationReadContext {
  tx: RequestTx;
  principal: Principal;
  entityIds: readonly number[];
}

/** The last day of a calendar month, `2026-02` → `2026-02-28`. */
export function monthEndOf(month: string): string {
  const [year, mon] = month.split('-').map(Number);
  if (year === undefined || mon === undefined) throw new DomainError('internal', 'bad month');
  const last = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return `${month}-${String(last).padStart(2, '0')}`;
}

function readGuard(ctx: StockValuationReadContext, entityId: number): void {
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
  checkPermission(ctx.principal, 'finance.cost.read', 'entity');
}

const t = schema.stockValuationChecks;
const recorder = alias(schema.principals, 'recorder');
const columns = { ...getTableColumns(t), recordedByName: recorder.displayName };
type CheckRow = typeof t.$inferSelect & { recordedByName: string | null };

function toDto(row: CheckRow): StockValuationCheckDto {
  return StockValuationCheckDto.parse({
    id: row.id,
    entityId: row.entityId,
    month: row.monthEnd.slice(0, 7),
    monthEnd: row.monthEnd,
    version: row.version,
    bosValue: row.bosValue,
    tallyValue: row.tallyValue,
    tallySource: row.tallySource,
    difference: row.difference,
    note: row.note,
    reviseReason: row.reviseReason,
    recordedAt: row.createdAt.toISOString(),
    recordedByName: row.recordedByName,
  });
}

const MonthCursor = z.iso.date();

/**
 * `/finance/stock-valuation`: a company's checked months, newest first, each at its current
 * version (keyset on the month, over the unique key of company, month and version).
 */
export async function listStockValuationChecks(
  ctx: StockValuationReadContext,
  rawInput: unknown,
): Promise<StockValuationCheckPageDto> {
  const input = parseQueryInput(
    ListStockValuationChecksInput,
    rawInput,
    'finance.stock_valuation.list',
  );
  readGuard(ctx, input.entityId);
  const after = input.cursor === undefined ? undefined : decodeCursor(MonthCursor, input.cursor);
  const rows = await ctx.tx
    .selectDistinctOn([t.monthEnd], columns)
    .from(t)
    .leftJoin(recorder, eq(recorder.id, t.createdBy))
    .where(
      and(eq(t.entityId, input.entityId), after === undefined ? undefined : lt(t.monthEnd, after)),
    )
    .orderBy(desc(t.monthEnd), desc(t.version))
    .limit(input.limit + 1);
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return StockValuationCheckPageDto.parse({
    items: page.map(toDto),
    nextCursor:
      rows.length > input.limit && last !== undefined ? encodeCursor(last.monthEnd) : null,
  });
}

/** A company's month: every version of its check, newest first; empty when not yet checked. */
export async function readStockValuationHistory(
  ctx: StockValuationReadContext,
  rawInput: unknown,
): Promise<StockValuationHistoryDto> {
  const input = parseQueryInput(
    ReadStockValuationHistoryInput,
    rawInput,
    'finance.stock_valuation.history',
  );
  readGuard(ctx, input.entityId);
  const rows = await ctx.tx
    .select(columns)
    .from(t)
    .leftJoin(recorder, eq(recorder.id, t.createdBy))
    .where(and(eq(t.entityId, input.entityId), eq(t.monthEnd, monthEndOf(input.month))))
    .orderBy(desc(t.version));
  return StockValuationHistoryDto.parse({
    entityId: input.entityId,
    month: input.month,
    versions: rows.map(toDto),
  });
}

/**
 * `/finance/stock-valuation/new`: the stock's value here at the close of a month that is over,
 * worked out as `finance.stock_valuation.record` works it out (`readStockValuation`), so the
 * difference shows as Tally's figure is typed; the command works it out again and stores its own.
 * With the grants the command asks for besides `finance.recon.write`: the values, and the
 * company's movements they are added up from. `at` is the clock.
 */
export async function readMonthStockValue(
  ctx: StockValuationReadContext,
  rawInput: unknown,
  at: Date = new Date(),
): Promise<MonthStockValueDto> {
  const input = parseQueryInput(
    ReadMonthStockValueInput,
    rawInput,
    'finance.stock_valuation.month_value',
  );
  readGuard(ctx, input.entityId);
  checkPermission(ctx.principal, 'inventory.stock.read', 'entity');
  const monthEnd = monthEndOf(input.month);
  if (monthEnd >= istCalendarDate(at)) {
    throw new DomainError('validation_failed', `month ${input.month} is not over`, {
      reason: 'stock_check_month_open',
    });
  }
  const { total } = await readStockValuation(ctx, { entityId: input.entityId, asOf: monthEnd });
  const recorded = await ctx.tx
    .select({ id: t.id })
    .from(t)
    .where(and(eq(t.entityId, input.entityId), eq(t.monthEnd, monthEnd)))
    .limit(1);
  return MonthStockValueDto.parse({
    entityId: input.entityId,
    month: input.month,
    monthEnd,
    bosValue: total,
    recorded: recorded.length > 0,
  });
}
