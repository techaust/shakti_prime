import {
  CancelDispatchInput,
  CHALLAN_PDF_AS_READY,
  CHALLAN_PDF_CANCELLED,
  CreateDispatchInput,
  DeliverDispatchInput,
  DepartDispatchInput,
  DispatchAsRead,
  DispatchStateAsRead,
  DispatchChangedDto,
  DispatchPickedDto,
  DomainError,
  type DispatchLeft,
  EwayBillRecordedDto,
  newId,
  PickDispatchInput,
  ReadyDispatchInput,
  RecordEwayBillInput,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, lt, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { assertAsRead } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { nextDocumentNo } from '../../numbering/next-document-no';
import { dispatchGateFacts } from '../../queries/inventory/dispatch-gates';
import { salesOrderRecordOf } from '../../queries/sales/order-dto';
import { transition, type Actor } from '../../state-machines/define-machine';
import { dispatchMachine, type DispatchRecord } from '../../state-machines/machines/dispatch';
import { salesOrderMachine } from '../../state-machines/machines/sales-order';
import { requestChallanPrint } from '../../stock/challan-print';
import { emitDispatchMoves } from '../../stock/dispatch-moves';
import { assertWholePieces } from '../../stock/whole-pieces';
import { requireEntity } from '../crm/opportunity-shared';
import { dispatchShares } from './dispatch-consignment';
import {
  dispatchCall,
  dispatchRecord,
  paymentGateOpen,
  readDispatch,
  type DispatchFacts,
} from './dispatch-shared';

/**
 * Dispatch, challans and the e-way bill gate (D2, docs/03-roadmap-appendix/phase3.md §8.1): each
 * command is an event of the `dispatch` machine, fired first, then applied by its definer, which
 * locks the order and the dispatch, checks the grant and the state again and writes the rows and
 * the stock movements. The e-way bill and payment gate are checked by the machine here and again
 * by `app.dispatch_depart()`, so a direct call of the definer cannot pass them. Audit rows and
 * events carry ids, states, numbers and quantities, never a value or a cost. People only.
 */

function personOf(ctx: CommandContext): Actor {
  return { kind: 'principal', principal: ctx.principal };
}

/** The record of a dispatch not yet made, for the machine's `create`. */
function newRecord(): DispatchRecord {
  return {
    state: null,
    consignmentValue: '0.00',
    ewayRequired: null,
    ewayBillNo: null,
    ewayValidFrom: null,
    ewayValidUntil: null,
    vehicleNo: null,
    paymentGateOpen: false,
    loanGateRequired: false,
    loanGateMet: true,
    dcrSerialsRequired: false,
    dcrSerialsValidated: true,
    arrivalPhotoFileId: null,
  };
}

/** The answer every dispatch command gives, read again after its definer ran. */
async function changed(
  ctx: CommandContext,
  d: DispatchFacts,
  orderState: DispatchChangedDto['orderState'] = null,
): Promise<DispatchChangedDto> {
  const after = await readDispatch(ctx, d.entityId, d.id);
  return {
    dispatchId: after.id,
    dispatchNo: after.dispatchNo,
    state: after.state,
    challanNo: after.challanNo,
    orderState,
  };
}

/**
 * `inventory.dispatch.create`: a delivery or a collection of a confirmed order from one hub's
 * reserved stock, or a transfer of items between two hubs (which needs `inventory.stock.move`
 * too, checked by the definer). `inventory.dispatch.write`.
 */
export const createDispatch = defineCommand({
  name: 'inventory.dispatch.create',
  permission: 'inventory.dispatch.write',
  minScope: 'entity',
  peopleOnly: true,
  input: CreateDispatchInput,
  output: DispatchChangedDto,
  auditFields: ['dispatchState', 'dispatchKind', 'dispatchNo'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const made = transition(dispatchMachine, newRecord(), 'create', {
      actor: personOf(ctx),
      now: ctx.now,
      params: {},
    });
    const id = newId();
    const transfer = input.kind === 'transfer';
    const lines = transfer
      ? JSON.stringify(input.lines.map((l) => ({ item_id: l.itemId, qty: l.qty })))
      : null;
    const [row] = await dispatchCall<{ no: number }>(
      ctx.tx,
      sql`select app.dispatch_create(${id}::uuid, ${input.entityId}::smallint, ${input.kind},
                 ${transfer ? null : input.salesOrderId}::uuid, ${input.hubId}::uuid,
                 ${transfer ? input.toHubId : null}::uuid, ${lines}::jsonb) as no`,
    );
    if (!row) throw new DomainError('internal', 'the dispatch answered no number');
    ctx.audit({
      aggregateType: 'dispatch',
      aggregateId: id,
      entityId: input.entityId,
      before: null,
      after: { dispatchState: made.to, dispatchKind: input.kind, dispatchNo: row.no },
    });
    return {
      dispatchId: id,
      dispatchNo: row.no,
      state: made.to,
      challanNo: null,
      orderState: null,
    };
  },
});

/**
 * `inventory.dispatch.pick`: part or all of a draft dispatch's line picked into the hub's dispatch
 * bin, by quantity, whole where the item is counted in pieces, or by serial; a delivery's only from its order line's reservations at the hub.
 * Each movement is audited with its quantity and serial. `inventory.dispatch.write`.
 */
export const pickDispatch = defineCommand({
  name: 'inventory.dispatch.pick',
  permission: 'inventory.dispatch.write',
  minScope: 'entity',
  peopleOnly: true,
  input: PickDispatchInput,
  output: DispatchPickedDto,
  auditFields: ['stockReason', 'quantity', 'serialNo'],
  async handler(ctx, input) {
    const d = await readDispatch(ctx, input.entityId, input.dispatchId);
    transition(dispatchMachine, dispatchRecord(d, {}), 'pick', {
      actor: personOf(ctx),
      now: ctx.now,
      params: {},
    });
    if (input.qty !== undefined) await assertPickable(ctx, input.lineId, input.qty);
    const serials =
      input.serialNos === undefined ? null : `{${input.serialNos.map(arrayItem).join(',')}}`;
    const [row] = await dispatchCall<{ ids: string[] }>(
      ctx.tx,
      sql`select app.dispatch_pick(${d.id}::uuid, ${input.lineId}::uuid,
                 ${input.qty ?? null}::numeric, ${serials}::text[]) as ids`,
    );
    const movementIds = row?.ids ?? [];
    const moved = (await ctx.tx.execute(sql`
      select m.id, m.qty::text as qty, s.serial_no as "serialNo"
        from stock_movements m
        left join serials s on s.id = m.serial_id
       where m.id = any (${`{${movementIds.join(',')}}`}::uuid[])
       order by m.id`)) as unknown as { id: string; qty: string; serialNo: string | null }[];
    for (const m of moved) {
      ctx.audit({
        aggregateType: 'stock_movement',
        aggregateId: m.id,
        entityId: d.entityId,
        before: null,
        after: { stockReason: 'pick', quantity: Number(m.qty), serialNo: m.serialNo },
      });
    }
    await emitDispatchMoves(ctx, d.entityId, movementIds);
    const l = schema.dispatchLines;
    const [line] = await ctx.tx
      .select({ qty: l.qty, qtyPicked: l.qtyPicked })
      .from(l)
      .where(eq(l.id, input.lineId))
      .limit(1);
    if (!line) throw new DomainError('internal', 'the picked line is not readable');
    return { dispatchId: d.id, lineId: input.lineId, qtyPicked: line.qtyPicked, qty: line.qty };
  },
});

/**
 * Refuses a part of a piece, unless it is all the line has left: an order made before pieces were
 * checked may hold an odd part. More than is left, or a line that is not there, is the definer's to
 * refuse.
 */
async function assertPickable(ctx: CommandContext, lineId: string, qty: string): Promise<void> {
  const l = schema.dispatchLines;
  const [line] = await ctx.tx
    .select({ unit: schema.items.unit, left: sql<string>`(${l.qty} - ${l.qtyPicked})::text` })
    .from(l)
    .innerJoin(schema.items, eq(schema.items.id, l.itemId))
    .where(eq(l.id, lineId))
    .limit(1);
  if (line !== undefined && Number(qty) < Number(line.left)) assertWholePieces(line.unit, qty);
}

/** A serial number as one element of a Postgres text array literal. */
function arrayItem(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/** The company's code, for its series' prefix. */
async function companyCode(ctx: CommandContext, entityId: number): Promise<string> {
  const [row] = await ctx.tx
    .select({ code: schema.entities.code })
    .from(schema.entities)
    .where(eq(schema.entities.id, entityId))
    .limit(1);
  if (!row) throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  return row.code;
}

/**
 * Holds the readied dispatch to the picks its page showed. Only `app.dispatch_ready()` may lock a
 * dispatch, so they are read after it, while it keeps every other pick waiting; a refusal takes back
 * the number and all it wrote. Nobody is named: leftovers freed from a line leave no row of who did.
 */
async function assertPicksAsRead(
  ctx: CommandContext,
  dispatchId: string,
  seen: z.input<typeof DispatchAsRead>,
): Promise<void> {
  const l = schema.dispatchLines;
  const lines = await ctx.tx
    .select({ lineId: l.id, qtyPicked: l.qtyPicked })
    .from(l)
    .where(eq(l.dispatchId, dispatchId))
    .orderBy(l.position);
  await assertAsRead(ctx, { seen, now: { lines }, dto: DispatchAsRead, by: {} });
}

/**
 * Refuses a dispatch that leaves goods behind unless the person was asked about exactly these
 * (`without`): what is not picked stays with its order, and a list half picked by a slip would
 * leave with a challan (W21). Read under the lock `app.dispatch_ready()` holds.
 */
async function assertLeftAsAsked(
  ctx: CommandContext,
  dispatchId: string,
  without: readonly DispatchLeft[],
): Promise<void> {
  const l = schema.dispatchLines;
  const left = await ctx.tx
    .select({ lineId: l.id, qty: sql<string>`(${l.qty} - ${l.qtyPicked})::text` })
    .from(l)
    .where(and(eq(l.dispatchId, dispatchId), lt(l.qtyPicked, l.qty)));
  const asked = new Map(without.map((line) => [line.lineId, line.qty]));
  if (left.length === asked.size && left.every((line) => asked.get(line.lineId) === line.qty)) {
    return;
  }
  throw new DomainError('conflict', 'not picked as the question said', {
    reason: 'dispatch_not_all_picked',
  });
}

/**
 * `inventory.dispatch.ready`: picked and packed. The challan is numbered from the company's
 * `challan` series in this transaction (no gaps), the packages recorded, and each line given what
 * it is worth (`dispatchShares()`), which decides whether an e-way bill is needed; the challan's PDF prints from `print.document.requested`. The packages' labels are
 * printed on their own, with `inventory.label.print`. The page sends what it showed picked
 * (`seen`), since the challan names what is picked by then, and names what is not picked
 * (`without`), which stays with the order.
 * `inventory.dispatch.write`.
 */
export const readyDispatch = defineCommand({
  name: 'inventory.dispatch.ready',
  permission: 'inventory.dispatch.write',
  minScope: 'entity',
  peopleOnly: true,
  input: ReadyDispatchInput,
  output: DispatchChangedDto,
  auditFields: ['dispatchState', 'challanNo', 'vehicleNo', 'packageCount'],
  async handler(ctx, input) {
    const d = await readDispatch(ctx, input.entityId, input.dispatchId);
    const readied = transition(dispatchMachine, dispatchRecord(d, {}), 'ready', {
      actor: personOf(ctx),
      now: ctx.now,
      params: {},
    });
    // The order's lock first, for the values and all that follows, then the number's.
    const shares = await dispatchShares(ctx, d.id);
    const number = await nextDocumentNo(
      ctx,
      d.entityId,
      await companyCode(ctx, d.entityId),
      'challan',
    );
    const packages = JSON.stringify(
      input.packages.map((p) => ({
        weight_kg: p.weightKg ?? null,
        lines: p.lines.map((l) => ({ line_id: l.lineId, qty: l.qty })),
      })),
    );
    const [row] = await dispatchCall<{ challanId: string }>(
      ctx.tx,
      sql`select app.dispatch_ready(${d.id}::uuid, ${number.fy}, ${number.no}::integer,
                 ${number.formatted}, ${packages}::jsonb, ${input.vehicleNo ?? null},
                 ${input.driverName ?? null}, ${input.driverPhone ?? null},
                 ${JSON.stringify(shares)}::jsonb) as "challanId"`,
    );
    if (!row) throw new DomainError('internal', 'the dispatch answered no challan');
    if (input.seen !== undefined) await assertPicksAsRead(ctx, d.id, input.seen);
    await assertLeftAsAsked(ctx, d.id, input.without);
    ctx.audit({
      aggregateType: 'dispatch',
      aggregateId: d.id,
      entityId: d.entityId,
      before: { dispatchState: d.state },
      after: {
        dispatchState: readied.to,
        challanNo: number.formatted,
        vehicleNo: input.vehicleNo ?? d.vehicleNo,
        packageCount: input.packages.length,
      },
    });
    requestChallanPrint(ctx, d, row.challanId, CHALLAN_PDF_AS_READY);
    return changed(ctx, d);
  },
});

/**
 * `inventory.dispatch.eway_record`: an e-way bill generated in Tally or on the portal, recorded by
 * Accounts or the Inventory Manager; a new row for an extension. `inventory.eway.write`.
 */
export const recordEwayBill = defineCommand({
  name: 'inventory.dispatch.eway_record',
  permission: 'inventory.eway.write',
  minScope: 'entity',
  peopleOnly: true,
  input: RecordEwayBillInput,
  output: EwayBillRecordedDto,
  auditFields: ['ewayBillNo', 'ewayValidUntil', 'vehicleNo'],
  // An e-way bill number is twelve digits by law, and the invoice or challan it names may be a
  // long number too.
  unmaskedFields: ['ewbNo', 'linkedRef'],
  async handler(ctx, input) {
    const d = await readDispatch(ctx, input.entityId, input.dispatchId);
    transition(dispatchMachine, dispatchRecord(d, {}), 'eway.record', {
      actor: personOf(ctx),
      now: ctx.now,
      params: {},
    });
    const [row] = await dispatchCall<{ id: string }>(
      ctx.tx,
      sql`select app.dispatch_record_eway(${d.id}::uuid, ${input.ewbNo},
                 ${input.validFrom}::timestamptz, ${input.validUntil}::timestamptz,
                 ${input.vehicleNo ?? null}, ${input.linkedRefType}, ${input.linkedRef}) as id`,
    );
    if (!row) throw new DomainError('internal', 'the e-way bill answered no id');
    const validUntil = new Date(input.validUntil);
    ctx.audit({
      aggregateType: 'eway_bill',
      aggregateId: row.id,
      entityId: d.entityId,
      before: null,
      after: {
        ewayBillNo: input.ewbNo,
        ewayValidUntil: validUntil.toISOString(),
        vehicleNo: input.vehicleNo ?? null,
      },
    });
    return { dispatchId: d.id, ewayBillId: row.id, validUntil };
  },
});

/**
 * `inventory.dispatch.depart`: the dispatch leaves through the gate (NFR-07, INV-05): above the
 * threshold, an e-way bill naming the vehicle and not lapsed; FN1's payment gate for an order; J8's
 * loan gate and DCR serial check. Its stock is issued. `inventory.dispatch.write`.
 */
export const departDispatch = defineCommand({
  name: 'inventory.dispatch.depart',
  permission: 'inventory.dispatch.write',
  minScope: 'entity',
  peopleOnly: true,
  input: DepartDispatchInput,
  output: DispatchChangedDto,
  auditFields: ['dispatchState', 'vehicleNo'],
  async handler(ctx, input) {
    const d = await readDispatch(ctx, input.entityId, input.dispatchId);
    const departed = transition(
      dispatchMachine,
      dispatchRecord(d, {
        vehicleNo: input.vehicleNo ?? null,
        paymentGateOpen: await paymentGateOpen(ctx.tx, d.salesOrderId),
        // J8: the order's loan gate and the DCR serials.
        gates: await dispatchGateFacts(ctx, d),
      }),
      'depart',
      { actor: personOf(ctx), now: ctx.now, params: {} },
    );
    const [row] = await dispatchCall<{ ids: string[] }>(
      ctx.tx,
      sql`select app.dispatch_depart(${d.id}::uuid, ${input.vehicleNo ?? null},
                 ${input.driverName ?? null}, ${input.driverPhone ?? null}) as ids`,
    );
    ctx.audit({
      aggregateType: 'dispatch',
      aggregateId: d.id,
      entityId: d.entityId,
      before: { dispatchState: d.state },
      after: { dispatchState: departed.to, vehicleNo: input.vehicleNo ?? d.vehicleNo },
    });
    ctx.emit({
      type: 'inventory.dispatch.departed',
      entityId: d.entityId,
      aggregateType: 'dispatch',
      aggregateId: d.id,
      payload: { dispatchId: d.id, kind: d.kind, salesOrderId: d.salesOrderId },
    });
    await emitDispatchMoves(ctx, d.entityId, row?.ids ?? []);
    return changed(ctx, d);
  },
});

/**
 * The order's `dispatch.partial` or `dispatch.complete`, fired by the platform on a delivery from
 * the state the definer moved the order from. Neither transition has a guard, so the record's
 * other facts are the neutral ones `salesOrderRecordOf()` gives.
 */
export function advanceOrder(
  from: string,
  event: 'dispatch.partial' | 'dispatch.complete',
  now: Date,
): 'partially_dispatched' | 'dispatched' {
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
    { actor: { kind: 'system', job: 'inventory.dispatch.deliver' }, now, params: {} },
  );
  return result.to === 'dispatched' ? 'dispatched' : 'partially_dispatched';
}

/**
 * `inventory.dispatch.deliver`: the material arrived, with its photo (question 7 (a)). A
 * delivery's serials go to the customer under warranty from today, and its order is partly or
 * wholly dispatched; a transfer's stock moves into the receiving hub. `inventory.dispatch.write`.
 */
export const deliverDispatch = defineCommand({
  name: 'inventory.dispatch.deliver',
  permission: 'inventory.dispatch.write',
  minScope: 'entity',
  peopleOnly: true,
  input: DeliverDispatchInput,
  output: DispatchChangedDto,
  auditFields: ['dispatchState', 'orderState'],
  async handler(ctx, input) {
    const d = await readDispatch(ctx, input.entityId, input.dispatchId);
    const delivered = transition(
      dispatchMachine,
      dispatchRecord(d, { arrivalPhotoFileId: input.arrivalPhotoFileId }),
      'deliver',
      { actor: personOf(ctx), now: ctx.now, params: {} },
    );
    const [row] = await dispatchCall<{
      result: {
        movementIds: string[];
        orderEvent: 'dispatch.partial' | 'dispatch.complete' | null;
        orderFrom: string | null;
      };
    }>(
      ctx.tx,
      sql`select app.dispatch_deliver(${d.id}::uuid, ${input.arrivalPhotoFileId}::uuid) as result`,
    );
    const result = row?.result;
    let orderState: DispatchChangedDto['orderState'] = null;
    if (result?.orderEvent && result.orderFrom !== null && d.salesOrderId !== null) {
      orderState = advanceOrder(result.orderFrom, result.orderEvent, ctx.now);
      ctx.audit({
        aggregateType: 'sales_order',
        aggregateId: d.salesOrderId,
        entityId: d.entityId,
        before: { orderState: result.orderFrom },
        after: { orderState },
      });
    }
    ctx.audit({
      aggregateType: 'dispatch',
      aggregateId: d.id,
      entityId: d.entityId,
      before: { dispatchState: d.state },
      after: { dispatchState: delivered.to },
    });
    ctx.emit({
      type: 'inventory.dispatch.delivered',
      entityId: d.entityId,
      aggregateType: 'dispatch',
      aggregateId: d.id,
      payload: {
        dispatchId: d.id,
        salesOrderId: d.salesOrderId,
        orderComplete: orderState === 'dispatched',
      },
    });
    await emitDispatchMoves(ctx, d.entityId, result?.movementIds ?? []);
    return changed(ctx, d, orderState);
  },
});

/**
 * `inventory.dispatch.cancel`: a dispatch not yet gone is cancelled with a reason; its picks go
 * back to their bins and their reservations hold the stock again. A challan it had is printed once
 * more, marked cancelled, since the driver may hold the first. The page sends how far it showed the
 * dispatch (`seen`). `inventory.dispatch.write`.
 */
export const cancelDispatch = defineCommand({
  name: 'inventory.dispatch.cancel',
  permission: 'inventory.dispatch.write',
  minScope: 'entity',
  peopleOnly: true,
  input: CancelDispatchInput,
  output: DispatchChangedDto,
  auditFields: ['dispatchState', 'cancelReason'],
  async handler(ctx, input) {
    const d = await readDispatch(ctx, input.entityId, input.dispatchId);
    const cancelled = transition(dispatchMachine, dispatchRecord(d, {}), 'cancel', {
      actor: personOf(ctx),
      now: ctx.now,
      params: { reason: input.reason },
    });
    const [row] = await dispatchCall<{ ids: string[] }>(
      ctx.tx,
      sql`select app.dispatch_cancel(${d.id}::uuid, ${input.reason}) as ids`,
    );
    // The definer waited for whoever held the dispatch, and a `ready` that went first numbered a
    // challan which `d`, read before that, does not know.
    const { challanId } = await readDispatch(ctx, d.entityId, d.id);
    // A challan is numbered at `ready`, so a dispatch that has one was ready.
    const was = challanId === null ? d.state : 'ready';
    if (input.seen !== undefined) {
      await assertAsRead(ctx, {
        seen: input.seen,
        now: { state: was },
        dto: DispatchStateAsRead,
        by: {},
      });
    }
    ctx.audit({
      aggregateType: 'dispatch',
      aggregateId: d.id,
      entityId: d.entityId,
      before: { dispatchState: was },
      after: { dispatchState: cancelled.to, cancelReason: input.reason },
    });
    ctx.emit({
      type: 'inventory.dispatch.cancelled',
      entityId: d.entityId,
      aggregateType: 'dispatch',
      aggregateId: d.id,
      payload: { dispatchId: d.id, salesOrderId: d.salesOrderId },
    });
    if (challanId !== null) requestChallanPrint(ctx, d, challanId, CHALLAN_PDF_CANCELLED);
    await emitDispatchMoves(ctx, d.entityId, row?.ids ?? []);
    return changed(ctx, d);
  },
});
