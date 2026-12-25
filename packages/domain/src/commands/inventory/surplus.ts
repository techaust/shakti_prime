import {
  DomainError,
  HeldLeftoversAsRead,
  LogSurplusInput,
  ReuseSurplusInput,
  ScrapSurplusInput,
  SurplusChangedDto,
  UnholdSurplusInput,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { assertAsRead } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { transition } from '../../state-machines/define-machine';
import { dispatchMachine } from '../../state-machines/machines/dispatch';
import { emitDispatchMoves } from '../../stock/dispatch-moves';
import { requireEntity } from '../crm/opportunity-shared';
import { dispatchRecord, readDispatch } from './dispatch-shared';
import { auditMoves, linesJson, returnCall } from './returns-shared';

/**
 * Leftover stock, the surplus pool (R2, docs/03-roadmap-appendix/phase3.md §9.1, question 11 (a)):
 * leftovers enter a hub's surplus bin at zero value, apart from free stock; a draft dispatch takes
 * them for a line (they leave with it past the e-way bill gate); a lot is written off with a
 * reason. Nothing here moves the moving average, and no audit value or event carries a cost.
 * People only.
 */

/** A quantity with three decimals, as the ledger keeps it. */
function qty3(value: string | number): string {
  return Number(value).toFixed(3);
}

/** The total quantity of a batch's movements. */
async function movedQty(ctx: CommandContext, ids: readonly string[]): Promise<string> {
  if (ids.length === 0) return '0.000';
  const [row] = (await ctx.tx.execute(sql`
    select coalesce(sum(qty), 0)::numeric(12, 3)::text as qty from stock_movements
     where id = any (${`{${ids.join(',')}}`}::uuid[])`)) as unknown as { qty: string }[];
  return row?.qty ?? '0.000';
}

/**
 * `inventory.surplus.log`: leftovers back from a delivered dispatch, or from an order past its
 * draft (brought to the hub named), into the hub's surplus bin at zero value; the order's delivered
 * quantity does not change. `inventory.stock.adjust`.
 */
export const logSurplus = defineCommand({
  name: 'inventory.surplus.log',
  permission: 'inventory.stock.adjust',
  minScope: 'entity',
  peopleOnly: true,
  input: LogSurplusInput,
  output: SurplusChangedDto,
  auditFields: ['stockReason', 'quantity', 'serialNo'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const source = input.source === 'dispatch' ? input.dispatchId : input.salesOrderId;
    const hub = input.source === 'order' ? input.hubId : null;
    const [row] = await returnCall<{ ids: string[] }>(
      ctx.tx,
      sql`select app.surplus_log(${input.entityId}::smallint, ${input.source}, ${source}::uuid,
                 ${hub}::uuid, ${linesJson(input.lines)}::jsonb, ${input.note ?? null}) as ids`,
    );
    const ids = row?.ids ?? [];
    await auditMoves(ctx, input.entityId, ids);
    const qty = await movedQty(ctx, ids);
    ctx.emit({
      type: 'inventory.surplus.logged',
      entityId: input.entityId,
      aggregateType: input.source === 'dispatch' ? 'dispatch' : 'sales_order',
      aggregateId: source,
      payload: { source: input.source, sourceId: source, qty },
    });
    await emitDispatchMoves(ctx, input.entityId, ids);
    return { entityId: input.entityId, qty, movementCount: ids.length };
  },
});

/**
 * `inventory.surplus.reuse`: a draft dispatch's line takes available lots of its item in the
 * dispatch's hub; they are held for the line and leave with it on departure at zero value, and
 * the same quantity of the line's reservation is freed for other backorders. `inventory.dispatch.write`.
 */
export const reuseSurplus = defineCommand({
  name: 'inventory.surplus.reuse',
  permission: 'inventory.dispatch.write',
  minScope: 'entity',
  peopleOnly: true,
  input: ReuseSurplusInput,
  output: SurplusChangedDto,
  auditFields: ['surplusState', 'quantity'],
  async handler(ctx, input) {
    const d = await readDispatch(ctx, input.entityId, input.dispatchId);
    // Taking leftovers is part of the dispatch's picking.
    transition(dispatchMachine, dispatchRecord(d, {}), 'pick', {
      actor: { kind: 'principal', principal: ctx.principal },
      now: ctx.now,
      params: {},
    });
    const lots = JSON.stringify(input.lots.map((l) => ({ lot_id: l.lotId, qty: l.qty })));
    const [row] = await returnCall<{
      result: {
        qty: string | number;
        released: { reservationId: string; salesOrderId: string; itemId: string }[];
      };
    }>(
      ctx.tx,
      sql`select app.surplus_reuse(${d.id}::uuid, ${input.lineId}::uuid, ${lots}::jsonb) as result`,
    );
    const result = row?.result;
    if (!result) throw new DomainError('internal', 'the reuse answered nothing');
    const qty = qty3(result.qty);
    ctx.audit({
      aggregateType: 'dispatch_line',
      aggregateId: input.lineId,
      entityId: d.entityId,
      before: null,
      after: { surplusState: 'held', quantity: Number(qty) },
    });
    ctx.emit({
      type: 'inventory.surplus.reused',
      entityId: d.entityId,
      aggregateType: 'dispatch',
      aggregateId: d.id,
      payload: { dispatchId: d.id, lineId: input.lineId, qty },
    });
    // Each freed hold goes to the fill, so the next backorder of its item takes the stock.
    for (const r of result.released) {
      ctx.emit({
        type: 'inventory.reservation.released',
        entityId: d.entityId,
        aggregateType: 'reservation',
        aggregateId: r.reservationId,
        payload: { reservationId: r.reservationId, salesOrderId: r.salesOrderId, itemId: r.itemId },
      });
    }
    return { entityId: d.entityId, qty, movementCount: 0 };
  },
});

/**
 * `inventory.surplus.unhold`: the leftovers held for a draft dispatch's line (or every line's) are
 * available again and the need they covered is back on order. The page sends how many it showed as
 * held (`seen`). `inventory.dispatch.write`.
 */
export const unholdSurplus = defineCommand({
  name: 'inventory.surplus.unhold',
  permission: 'inventory.dispatch.write',
  minScope: 'entity',
  peopleOnly: true,
  input: UnholdSurplusInput,
  output: SurplusChangedDto,
  auditFields: ['surplusState', 'quantity'],
  async handler(ctx, input) {
    const d = await readDispatch(ctx, input.entityId, input.dispatchId);
    transition(dispatchMachine, dispatchRecord(d, {}), 'pick', {
      actor: { kind: 'principal', principal: ctx.principal },
      now: ctx.now,
      params: {},
    });
    const [row] = await returnCall<{ qty: string | number }>(
      ctx.tx,
      sql`select app.surplus_unhold(${d.id}::uuid, ${input.lineId ?? null}::uuid) as qty`,
    );
    const qty = qty3(row?.qty ?? 0);
    // Only the definer may lock the dispatch; what it freed is what was held under that lock.
    if (input.seen !== undefined) {
      await assertAsRead(ctx, {
        seen: input.seen,
        now: { qty },
        dto: HeldLeftoversAsRead,
        by: {},
      });
    }
    ctx.audit({
      aggregateType: input.lineId === undefined ? 'dispatch' : 'dispatch_line',
      aggregateId: input.lineId ?? d.id,
      entityId: d.entityId,
      before: { surplusState: 'held' },
      after: { surplusState: 'available', quantity: Number(qty) },
    });
    return { entityId: d.entityId, qty, movementCount: 0 };
  },
});

/**
 * `inventory.surplus.scrap`: part or all of an available lot written off out of its surplus bin,
 * at zero value, with why. `inventory.stock.adjust`.
 */
export const scrapSurplus = defineCommand({
  name: 'inventory.surplus.scrap',
  permission: 'inventory.stock.adjust',
  minScope: 'entity',
  peopleOnly: true,
  input: ScrapSurplusInput,
  output: SurplusChangedDto,
  auditFields: ['stockReason', 'quantity', 'serialNo', 'scrapReason'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const [lot] = (await ctx.tx.execute(
      sql`select entity_id as "entityId" from surplus_pool where id = ${input.lotId}`,
    )) as unknown as { entityId: number }[];
    if (lot?.entityId !== input.entityId) {
      throw new DomainError('not_found', `lot ${input.lotId} is not visible`, {
        reason: 'surplus_lot_missing',
      });
    }
    const [row] = await returnCall<{ id: string }>(
      ctx.tx,
      sql`select app.surplus_scrap(${input.lotId}::uuid, ${input.qty}::numeric, ${input.reason}) as id`,
    );
    if (!row) throw new DomainError('internal', 'the write-off answered nothing');
    await auditMoves(ctx, input.entityId, [row.id]);
    ctx.audit({
      aggregateType: 'surplus_lot',
      aggregateId: input.lotId,
      entityId: input.entityId,
      before: null,
      after: { quantity: Number(input.qty), scrapReason: input.reason },
    });
    const qty = qty3(input.qty);
    ctx.emit({
      type: 'inventory.surplus.scrapped',
      entityId: input.entityId,
      aggregateType: 'surplus_lot',
      aggregateId: input.lotId,
      payload: { lotId: input.lotId, qty },
    });
    await emitDispatchMoves(ctx, input.entityId, [row.id]);
    return { entityId: input.entityId, qty, movementCount: 1 };
  },
});
