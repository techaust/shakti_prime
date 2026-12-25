import {
  CancelReturnInput,
  CreateReturnInput,
  DisposeReturnInput,
  DomainError,
  newId,
  ReceiveReturnInput,
  ReturnAsRead,
  ReturnChangedDto,
  ReturnLinesAsRead,
  SendReturnInput,
  UpdateReturnInput,
  type ReturnState,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { assertAsRead, lastChangeOf } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { readReturnSheet } from '../../queries/inventory/returns';
import { salesOrderRecordOf } from '../../queries/sales/order-dto';
import { transition, type Actor } from '../../state-machines/define-machine';
import { salesOrderMachine } from '../../state-machines/machines/sales-order';
import { stockReturnMachine } from '../../state-machines/machines/stock-return';
import { emitDispatchMoves } from '../../stock/dispatch-moves';
import { requireEntity } from '../crm/opportunity-shared';
import { orderTransition } from '../procurement/po-shared';
import {
  auditMoves,
  linesJson,
  readReturn,
  RETURN_GRANT,
  returnCall,
  returnQty,
  textArray,
  type ReturnFacts,
} from './returns-shared';

/**
 * Returns after dispatch and after receipt (R2, docs/03-roadmap-appendix/phase3.md §9.1, PRD
 * INV-06, BLUEPRINT §16): each command is an event of the `stock_return` machine, fired first, then
 * applied by its definer, which locks the order and the return, checks the grant and the state
 * again and writes the rows and the stock movements. Audit rows and events carry ids, states,
 * numbers and quantities, never a cost or a rate. People only.
 */

function personOf(ctx: CommandContext): Actor {
  return { kind: 'principal', principal: ctx.principal };
}

/** The answer every return command gives. */
async function changed(
  ctx: CommandContext,
  r: ReturnFacts,
  orderState: ReturnChangedDto['orderState'] = null,
): Promise<ReturnChangedDto> {
  const after = await readReturn(ctx, r.entityId, r.id);
  return {
    returnId: after.id,
    returnNo: after.returnNo,
    kind: after.kind,
    state: after.state,
    orderState,
  };
}

/**
 * `inventory.return.create`: a customer return from a delivered dispatch (`inventory.stock.adjust`)
 * or a supplier return from a posted receipt (`procurement.grn.write`), named by its kind.
 */
export const createReturn = defineCommand({
  name: 'inventory.return.create',
  permission: {
    keys: ['inventory.stock.adjust', 'procurement.grn.write'],
    of: (input: CreateReturnInput) => RETURN_GRANT[input.kind],
  },
  peopleOnly: true,
  input: CreateReturnInput,
  output: ReturnChangedDto,
  auditFields: ['returnState', 'returnKind', 'returnNo', 'returnReason', 'quantity'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const made = transition(
      stockReturnMachine,
      { state: null, kind: input.kind, undecidedAfter: 0 },
      'create',
      { actor: personOf(ctx), now: ctx.now, params: {}, requirement: RETURN_GRANT[input.kind] },
    );
    const id = newId();
    const source = input.kind === 'customer' ? input.dispatchId : input.goodsReceiptId;
    const [row] = await returnCall<{ no: number }>(
      ctx.tx,
      sql`select app.stock_return_create(${id}::uuid, ${input.entityId}::smallint, ${input.kind},
                 ${source}::uuid, ${input.reason}, ${linesJson(input.lines)}::jsonb) as no`,
    );
    if (!row) throw new DomainError('internal', 'the return answered no number');
    ctx.audit({
      aggregateType: 'stock_return',
      aggregateId: id,
      entityId: input.entityId,
      before: null,
      after: {
        returnState: made.to,
        returnKind: input.kind,
        returnNo: row.no,
        returnReason: input.reason,
        quantity: Number(await returnQty(ctx.tx, id)),
      },
    });
    return { returnId: id, returnNo: row.no, kind: input.kind, state: made.to, orderState: null };
  },
});

/**
 * Holds a press to the return its page showed, by the lines alone or with the reason. Only the
 * definers may lock a return, so what changes its lines and what rests on them take turns by name.
 */
async function assertReturnAsRead<D extends typeof ReturnAsRead | typeof ReturnLinesAsRead>(
  ctx: CommandContext,
  r: ReturnFacts,
  dto: D,
  seen: NoInfer<z.input<D>> | undefined,
): Promise<void> {
  await ctx.tx.execute(
    sql`select pg_advisory_xact_lock(
          pg_catalog.hashtextextended('stock-return:' || ${r.id}::text, 0))`,
  );
  if (seen === undefined) return;
  const sheet = await readReturnSheet(ctx, { entityId: r.entityId, returnId: r.id });
  const row = schema.stockReturns;
  const rows = await ctx.tx.select().from(row).where(eq(row.id, r.id)).limit(1);
  await assertAsRead(ctx, {
    seen,
    now: {
      reason: sheet.reason,
      lines: sheet.lines.map((l) => ({ ...l, serialNos: l.serials.map((s) => s.serialNo) })),
    },
    dto,
    // Every change of its lines writes the return too.
    by: lastChangeOf(rows),
  });
}

/**
 * `inventory.return.update`: a draft return's reason and lines, by the grant of its kind. The lines
 * are replaced as a whole, so the form sends the return it opened with (`seen`).
 */
export const updateReturn = defineCommand({
  name: 'inventory.return.update',
  permission: {
    keys: ['inventory.stock.adjust', 'procurement.grn.write'],
    of: (input: UpdateReturnInput) => RETURN_GRANT[input.kind],
  },
  peopleOnly: true,
  input: UpdateReturnInput,
  output: ReturnChangedDto,
  auditFields: ['returnReason', 'quantity'],
  unmaskedFields: [
    // The serials a page showed, matched whole against the ones in stock; one may be twelve digits.
    'seen.lines.serialNos',
  ],
  // The reason is people's own words: the one the form opened with stays out of the trail.
  auditInput: (input) => ({ ...input, seen: undefined }),
  async handler(ctx, input) {
    const r = await readReturn(ctx, input.entityId, input.returnId);
    if (r.kind !== input.kind) {
      throw new DomainError('conflict', 'the return is of another kind', {
        reason: 'stock_return_transition_not_allowed',
      });
    }
    transition(stockReturnMachine, { state: r.state, kind: r.kind, undecidedAfter: 0 }, 'update', {
      actor: personOf(ctx),
      now: ctx.now,
      params: {},
      requirement: RETURN_GRANT[r.kind],
    });
    await assertReturnAsRead(ctx, r, ReturnAsRead, input.seen);
    const before = await returnQty(ctx.tx, r.id);
    await returnCall(
      ctx.tx,
      sql`select app.stock_return_update(${r.id}::uuid, ${input.reason ?? null},
                 ${input.lines === undefined ? null : linesJson(input.lines)}::jsonb)`,
    );
    ctx.audit({
      aggregateType: 'stock_return',
      aggregateId: r.id,
      entityId: r.entityId,
      before: { quantity: Number(before) },
      after: {
        returnReason: input.reason ?? null,
        quantity: Number(await returnQty(ctx.tx, r.id)),
      },
    });
    return changed(ctx, r);
  },
});

/**
 * The order's `return` or `return_all`, fired by the platform on a received return from the state
 * the definer moved the order from. Neither transition has a guard.
 */
function returnOrder(
  from: string,
  event: 'return' | 'return_all',
  now: Date,
): 'partially_dispatched' | 'confirmed' {
  const result = transition(
    salesOrderMachine,
    salesOrderRecordOf(
      {
        state: from,
        quoteId: null,
        grandTotal: '0.00',
        creditHeldAt: null,
        creditReleaseBy: null,
        creditReleaseReason: null,
      },
      'business',
    ),
    event,
    { actor: { kind: 'system', job: 'inventory.return.receive' }, now, params: {} },
  );
  return result.to === 'confirmed' ? 'confirmed' : 'partially_dispatched';
}

interface Totals {
  toStorage: string;
  toSurplus: string;
  scrapped: string;
}

/** What a closed return's lines were decided to, for `inventory.return.closed`. */
async function closedTotals(
  ctx: CommandContext,
  r: ReturnFacts,
): Promise<{ returnId: string; qtyToStorage: string; qtyToSurplus: string; qtyScrapped: string }> {
  const [totals] = (await ctx.tx.execute(sql`
    select sum(qty_to_storage)::numeric(12, 3)::text as "toStorage",
           sum(qty_to_surplus)::numeric(12, 3)::text as "toSurplus",
           sum(qty_scrapped)::numeric(12, 3)::text as scrapped
      from stock_return_lines where return_id = ${r.id}`)) as unknown as Totals[];
  return {
    returnId: r.id,
    qtyToStorage: totals?.toStorage ?? '0.000',
    qtyToSurplus: totals?.toSurplus ?? '0.000',
    qtyScrapped: totals?.scrapped ?? '0.000',
  };
}

/**
 * `inventory.return.receive`: a customer's goods back, each part at the cost rule it left under:
 * what left at a cost into the hub's quarantine bin at the cost its issue left with, what left as
 * leftover stock back into the hub's surplus bin at zero (decided at once, so a return that is all
 * leftover stock closes); the order's delivered quantity falls, the quantity is back on order and
 * the order moves back. The page sends the lines it showed (`seen`). `inventory.stock.adjust`, and `inventory.warranty.write` for the ledger's
 * `return_customer`.
 */
export const receiveReturn = defineCommand({
  name: 'inventory.return.receive',
  permission: 'inventory.stock.adjust',
  minScope: 'entity',
  alsoRequires: [{ permission: 'inventory.warranty.write', minScope: 'entity' }],
  peopleOnly: true,
  input: ReceiveReturnInput,
  output: ReturnChangedDto,
  auditFields: ['returnState', 'orderState', 'stockReason', 'quantity', 'serialNo'],
  unmaskedFields: [
    // The serials a page showed, matched whole against the ones in stock; one may be twelve digits.
    'seen.lines.serialNos',
  ],
  async handler(ctx, input) {
    const r = await readReturn(ctx, input.entityId, input.returnId);
    await assertReturnAsRead(ctx, r, ReturnLinesAsRead, input.seen);
    const received = transition(
      stockReturnMachine,
      { state: r.state, kind: r.kind, undecidedAfter: 0 },
      'receive',
      { actor: personOf(ctx), now: ctx.now, params: {} },
    );
    const [row] = await returnCall<{
      result: {
        movementIds: string[];
        leftoverQty: string;
        closed: boolean;
        orderId: string;
        orderEvent: 'return' | 'return_all';
        orderFrom: string;
      };
    }>(ctx.tx, sql`select app.stock_return_receive(${r.id}::uuid) as result`);
    const result = row?.result;
    if (!result || r.dispatchId === null) {
      throw new DomainError('internal', 'the return answered nothing');
    }
    // Wholly back as leftover stock: nothing is left to decide, so the return closes too.
    const state: ReturnState = result.closed
      ? transition(
          stockReturnMachine,
          { state: received.to, kind: r.kind, undecidedAfter: 0 },
          'close',
          { actor: personOf(ctx), now: ctx.now, params: {} },
        ).to
      : received.to;
    const orderState = returnOrder(result.orderFrom, result.orderEvent, ctx.now);
    await auditMoves(ctx, r.entityId, result.movementIds);
    ctx.audit({
      aggregateType: 'sales_order',
      aggregateId: result.orderId,
      entityId: r.entityId,
      before: { orderState: result.orderFrom },
      after: { orderState },
    });
    ctx.audit({
      aggregateType: 'stock_return',
      aggregateId: r.id,
      entityId: r.entityId,
      before: { returnState: r.state },
      after: { returnState: state },
    });
    ctx.emit({
      type: 'inventory.return.received',
      entityId: r.entityId,
      aggregateType: 'stock_return',
      aggregateId: r.id,
      payload: {
        returnId: r.id,
        dispatchId: r.dispatchId,
        salesOrderId: result.orderId,
        qty: await returnQty(ctx.tx, r.id),
      },
    });
    if (Number(result.leftoverQty) > 0) {
      ctx.emit({
        type: 'inventory.surplus.logged',
        entityId: r.entityId,
        aggregateType: 'stock_return',
        aggregateId: r.id,
        payload: { source: 'return', sourceId: r.id, qty: result.leftoverQty },
      });
    }
    if (result.closed) {
      ctx.emit({
        type: 'inventory.return.closed',
        entityId: r.entityId,
        aggregateType: 'stock_return',
        aggregateId: r.id,
        payload: await closedTotals(ctx, r),
      });
    }
    await emitDispatchMoves(ctx, r.entityId, result.movementIds);
    return changed(ctx, r, orderState);
  },
});

interface LineFacts {
  open: string;
  totalOpen: string;
}

/**
 * `inventory.return.dispose`: part or all of a received line decided: to a storage bin of the hub,
 * to leftover stock at zero value, or written off with a reason; the return closes when every line
 * is decided. `inventory.stock.adjust`, and `inventory.warranty.write` for the ledger's
 * `return_customer`.
 */
export const disposeReturn = defineCommand({
  name: 'inventory.return.dispose',
  permission: 'inventory.stock.adjust',
  minScope: 'entity',
  alsoRequires: [{ permission: 'inventory.warranty.write', minScope: 'entity' }],
  peopleOnly: true,
  input: DisposeReturnInput,
  output: ReturnChangedDto,
  auditFields: ['returnState', 'returnDecision', 'stockReason', 'quantity', 'serialNo'],
  async handler(ctx, input) {
    const r = await readReturn(ctx, input.entityId, input.returnId);
    const [line] = (await ctx.tx.execute(sql`
      select (l.qty - l.qty_to_storage - l.qty_to_surplus - l.qty_scrapped)::text as open,
             (select sum(x.qty - x.qty_to_storage - x.qty_to_surplus - x.qty_scrapped)
                from stock_return_lines x where x.return_id = l.return_id)::text as "totalOpen"
        from stock_return_lines l
       where l.id = ${input.lineId} and l.return_id = ${r.id}`)) as unknown as LineFacts[];
    if (!line) {
      throw new DomainError('not_found', 'the line is not on the return', {
        reason: 'return_line_invalid',
      });
    }
    const qty = input.serialNos === undefined ? Number(input.qty) : input.serialNos.length;
    const undecidedAfter = Math.max(0, Number(line.totalOpen) - Math.min(qty, Number(line.open)));
    transition(
      stockReturnMachine,
      { state: r.state, kind: r.kind, undecidedAfter },
      undecidedAfter > 0 ? 'dispose' : 'close',
      { actor: personOf(ctx), now: ctx.now, params: {} },
    );
    const [row] = await returnCall<{ result: { movementIds: string[]; closed: boolean } }>(
      ctx.tx,
      sql`select app.stock_return_dispose(${r.id}::uuid, ${input.lineId}::uuid, ${input.decision},
                 ${input.qty ?? null}::numeric,
                 ${input.serialNos === undefined ? null : textArray(input.serialNos)}::text[],
                 ${input.binId ?? null}::uuid, ${input.note ?? null}) as result`,
    );
    const result = row?.result;
    if (!result) throw new DomainError('internal', 'the decision answered nothing');
    await auditMoves(ctx, r.entityId, result.movementIds);
    const state: ReturnState = result.closed ? 'closed' : 'received';
    ctx.audit({
      aggregateType: 'stock_return',
      aggregateId: r.id,
      entityId: r.entityId,
      before: { returnState: r.state },
      after: { returnState: state, returnDecision: input.decision, quantity: qty },
    });
    if (input.decision === 'surplus') {
      const [moved] = (await ctx.tx.execute(sql`
        select coalesce(sum(m.qty), 0)::numeric(12, 3)::text as qty from stock_movements m
         where m.id = any (${`{${result.movementIds.join(',')}}`}::uuid[]) and m.reason = 'surplus_in'`)) as unknown as {
        qty: string;
      }[];
      ctx.emit({
        type: 'inventory.surplus.logged',
        entityId: r.entityId,
        aggregateType: 'stock_return',
        aggregateId: r.id,
        payload: { source: 'return', sourceId: r.id, qty: moved?.qty ?? '0.000' },
      });
    }
    if (result.closed) {
      ctx.emit({
        type: 'inventory.return.closed',
        entityId: r.entityId,
        aggregateType: 'stock_return',
        aggregateId: r.id,
        payload: await closedTotals(ctx, r),
      });
    }
    await emitDispatchMoves(ctx, r.entityId, result.movementIds);
    return changed(ctx, r);
  },
});

/**
 * `inventory.return.send`: a supplier return leaves for the supplier, above the e-way bill
 * threshold with its vehicle and e-way bill; each purchase order line's received quantity falls
 * and the order is partly received again. The page sends the lines it showed (`seen`).
 * `procurement.grn.write`, and `procurement.po.write` for
 * the ledger's `return_supplier`.
 */
export const sendReturn = defineCommand({
  name: 'inventory.return.send',
  permission: 'procurement.grn.write',
  minScope: 'entity',
  alsoRequires: [{ permission: 'procurement.po.write', minScope: 'entity' }],
  peopleOnly: true,
  input: SendReturnInput,
  output: ReturnChangedDto,
  auditFields: [
    'returnState',
    'vehicleNo',
    'ewayBillNo',
    'state',
    'stockReason',
    'quantity',
    'serialNo',
  ],
  unmaskedFields: [
    // An e-way bill number is twelve digits by law.
    'ewbNo',
    // The serials a page showed, matched whole against the ones in stock; one may be twelve digits.
    'seen.lines.serialNos',
  ],
  async handler(ctx, input) {
    const r = await readReturn(ctx, input.entityId, input.returnId);
    await assertReturnAsRead(ctx, r, ReturnLinesAsRead, input.seen);
    const sent = transition(
      stockReturnMachine,
      { state: r.state, kind: r.kind, undecidedAfter: 0 },
      'send',
      { actor: personOf(ctx), now: ctx.now, params: {} },
    );
    const [row] = await returnCall<{
      result: { movementIds: string[]; poId: string; poFrom: string };
    }>(
      ctx.tx,
      sql`select app.stock_return_send(${r.id}::uuid, ${input.vehicleNo ?? null},
                 ${input.ewbNo ?? null}, ${input.ewbValidUntil ?? null}::timestamptz) as result`,
    );
    const result = row?.result;
    if (!result || r.goodsReceiptId === null) {
      throw new DomainError('internal', 'the return answered nothing');
    }
    const poState = orderTransition(
      ctx,
      {
        state: result.poFrom as 'partially_received' | 'received',
        lineCount: 1,
        linesComplete: true,
        grandTotalPaise: null,
        vendorActive: true,
        draftedBy: '',
      },
      'return_goods',
    );
    await auditMoves(ctx, r.entityId, result.movementIds);
    ctx.audit({
      aggregateType: 'purchase_order',
      aggregateId: result.poId,
      entityId: r.entityId,
      before: { state: result.poFrom },
      after: { state: poState },
    });
    ctx.audit({
      aggregateType: 'stock_return',
      aggregateId: r.id,
      entityId: r.entityId,
      before: { returnState: r.state },
      after: {
        returnState: sent.to,
        vehicleNo: input.vehicleNo ?? null,
        ewayBillNo: input.ewbNo ?? null,
      },
    });
    ctx.emit({
      type: 'inventory.return.sent',
      entityId: r.entityId,
      aggregateType: 'stock_return',
      aggregateId: r.id,
      payload: {
        returnId: r.id,
        goodsReceiptId: r.goodsReceiptId,
        purchaseOrderId: result.poId,
        qty: await returnQty(ctx.tx, r.id),
      },
    });
    await emitDispatchMoves(ctx, r.entityId, result.movementIds);
    return changed(ctx, r);
  },
});

/** `inventory.return.cancel`: a draft return cancelled with why, by the grant of its kind. */
export const cancelReturn = defineCommand({
  name: 'inventory.return.cancel',
  permission: {
    keys: ['inventory.stock.adjust', 'procurement.grn.write'],
    of: (input: CancelReturnInput) => RETURN_GRANT[input.kind],
  },
  peopleOnly: true,
  input: CancelReturnInput,
  output: ReturnChangedDto,
  auditFields: ['returnState', 'cancelReason'],
  async handler(ctx, input) {
    const r = await readReturn(ctx, input.entityId, input.returnId);
    if (r.kind !== input.kind) {
      throw new DomainError('conflict', 'the return is of another kind', {
        reason: 'stock_return_transition_not_allowed',
      });
    }
    const cancelled = transition(
      stockReturnMachine,
      { state: r.state, kind: r.kind, undecidedAfter: 0 },
      'cancel',
      {
        actor: personOf(ctx),
        now: ctx.now,
        params: { reason: input.reason },
        requirement: RETURN_GRANT[r.kind],
      },
    );
    await returnCall(ctx.tx, sql`select app.stock_return_cancel(${r.id}::uuid, ${input.reason})`);
    ctx.audit({
      aggregateType: 'stock_return',
      aggregateId: r.id,
      entityId: r.entityId,
      before: { returnState: r.state },
      after: { returnState: cancelled.to, cancelReason: input.reason },
    });
    ctx.emit({
      type: 'inventory.return.cancelled',
      entityId: r.entityId,
      aggregateType: 'stock_return',
      aggregateId: r.id,
      payload: { returnId: r.id, kind: r.kind },
    });
    return changed(ctx, r);
  },
});
