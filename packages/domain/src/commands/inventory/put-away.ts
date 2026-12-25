import { DomainError, PutAwayReceiptInput, StockMovedDto } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { lockSetting } from '../../command/changed-meanwhile';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { transition } from '../../state-machines/define-machine';
import { serialMachine, type SerialRecord } from '../../state-machines/machines/serial';
import { TRANSFER, type StockMoveLine } from '../../stock/move';
import { postStockMoves, type AuditedMove } from '../../stock/post';
import {
  RECEIPT_LINE_REF,
  receiptLinesInReceiving,
  type ReceiptLineInReceiving,
} from '../../stock/put-away';
import { assertEntityInScope } from '../imports/shared';

/** The receipt's lines with something still in the receiving bin, once no other press moves them. */
async function linesWaiting(
  ctx: CommandContext,
  input: { entityId: number; receiptId: string },
): Promise<Map<string, ReceiptLineInReceiving>> {
  // Two people at one receipt: the second waits here, then finds what the first left.
  await lockSetting(ctx, 'inventory.receipt.put_away', input.receiptId);
  const lines = await receiptLinesInReceiving(
    ctx.tx,
    input.entityId,
    sql`r.id = ${input.receiptId}::uuid`,
  );
  if (lines.length === 0) {
    throw new DomainError('conflict', 'nothing of the receipt is in receiving', {
      reason: 'receipt_nothing_to_put_away',
    });
  }
  return new Map(lines.map((line) => [line.receiptLineId, line]));
}

/** The bins chosen, each a shelf in use at the hub the receipt came into. */
async function assertShelves(
  ctx: CommandContext,
  receiptId: string,
  binIds: readonly string[],
): Promise<void> {
  const chosen = [...new Set(binIds)];
  const b = schema.bins;
  const r = schema.goodsReceipts;
  const usable = await ctx.tx
    .select({ id: b.id })
    .from(b)
    .innerJoin(r, eq(r.warehouseId, b.warehouseId))
    .where(
      and(
        eq(r.id, receiptId),
        inArray(b.id, chosen),
        eq(b.kind, 'storage'),
        sql`${b.archivedAt} is null`,
      ),
    );
  if (usable.length !== chosen.length) {
    throw new DomainError('validation_failed', 'not a shelf of the hub', {
      reason: 'receipt_shelf_unusable',
    });
  }
}

/** The units of the lines still in their receiving bins, by line. */
async function unitsOf(ctx: CommandContext, lines: readonly ReceiptLineInReceiving[]) {
  const s = schema.serials;
  const tracked = lines.filter((line) => line.tracked);
  if (tracked.length === 0) return [];
  return ctx.tx
    .select({
      id: s.id,
      serialNo: s.serialNo,
      state: s.state,
      binId: s.binId,
      receiptLineId: s.receiptLineId,
    })
    .from(s)
    .where(
      and(
        inArray(
          s.receiptLineId,
          tracked.map((line) => line.receiptLineId),
        ),
        inArray(
          s.binId,
          tracked.map((line) => line.binId),
        ),
        eq(s.state, 'in_stock'),
      ),
    )
    .orderBy(s.serialNo, s.id);
}

/**
 * `inventory.receipt.put_away` (W8): what a goods receipt left in the receiving bin goes onto the
 * shelves chosen, a shelf a line, all of it or nothing, where it is free for the orders that wait.
 * The movements are those of `inventory.stock.transfer`, one for a quantity and one for each unit
 * with a serial number, through the ledger; each names its receipt line, so a second press, or a
 * second person's, finds nothing left to move. `inventory.stock.move`.
 */
export const putAwayReceipt = defineCommand({
  name: 'inventory.receipt.put_away',
  permission: 'inventory.stock.move',
  minScope: 'entity',
  peopleOnly: true,
  input: PutAwayReceiptInput,
  output: StockMovedDto,
  auditFields: ['stockReason', 'quantity', 'serialNo', 'adjustNote'],
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const waiting = await linesWaiting(ctx, input);
    const asked = input.lines.map((line) => {
      const here = waiting.get(line.receiptLineId);
      if (here?.qty !== line.qty) {
        throw new DomainError('conflict', 'the receipt line holds another quantity now', {
          reason: 'receipt_put_away_changed',
        });
      }
      return { ...here, toBinId: line.binId };
    });
    await assertShelves(
      ctx,
      input.receiptId,
      asked.map((line) => line.toBinId),
    );
    const units = await unitsOf(ctx, asked);
    const moves = asked.flatMap((line): { move: StockMoveLine; audited: AuditedMove }[] => {
      const base = {
        reason: TRANSFER,
        entityId: input.entityId,
        itemId: line.itemId,
        fromBinId: line.binId,
        toBinId: line.toBinId,
        refType: RECEIPT_LINE_REF,
        refId: line.receiptLineId,
      };
      const audited = { stockReason: TRANSFER, serialNo: null } as const;
      if (!line.tracked) {
        return [{ move: { ...base, qty: line.qty }, audited: { ...audited, quantity: line.qty } }];
      }
      return units
        .filter((unit) => unit.receiptLineId === line.receiptLineId)
        .map((unit) => {
          const record: SerialRecord = {
            state: unit.state as SerialRecord['state'],
            binId: unit.binId,
          };
          transition(serialMachine, record, 'transfer', {
            actor: { kind: 'principal', principal: ctx.principal },
            now: ctx.now,
            params: { fromBinId: line.binId },
          });
          return {
            move: { ...base, qty: '1', serialId: unit.id },
            audited: { ...audited, quantity: '1', serialNo: unit.serialNo },
          };
        });
    });
    return postStockMoves(
      ctx,
      input.entityId,
      moves.map((m) => m.move),
      moves.map((m) => m.audited),
      null,
    );
  },
});
