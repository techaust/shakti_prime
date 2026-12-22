import {
  ArriveDispatchInput,
  DispatchChangedDto,
  DomainError,
  hasGrant,
  type DispatchState,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { readJobDispatches } from '../../queries/inventory/job-dispatches';
import { transition } from '../../state-machines/define-machine';
import { dispatchMachine, type DispatchRecord } from '../../state-machines/machines/dispatch';
import { requireEntity } from '../crm/opportunity-shared';
import { advanceOrder } from './dispatch';
import { dispatchCall, readDispatch } from './dispatch-shared';

/** A dispatch as the arrival reads it: never a value or a cost. */
interface ArrivalFacts {
  id: string;
  entityId: number;
  dispatchNo: number;
  challanNo: string | null;
  state: DispatchState;
  kind: string;
  salesOrderId: string | null;
}

/**
 * The dispatch as the caller may record its arrival: a delivery of their own job's order
 * (`app.job_dispatches()`, which an engineer reads without reading any dispatch row), or, for a
 * holder of the grant for the company, the dispatch as D2's policies show it.
 */
async function arrivalFacts(
  ctx: CommandContext,
  input: { entityId: number; projectId: string; dispatchId: string },
): Promise<ArrivalFacts> {
  const mine = (await readJobDispatches(ctx.tx, [input.projectId])).find(
    (d) => d.id === input.dispatchId && d.entityId === input.entityId,
  );
  if (mine) {
    // A dispatch of a job's order that has left the hub, so it carries one.
    const [order] = (await ctx.tx.execute(
      sql`select sales_order_id from projects where id = ${input.projectId}::uuid`,
    )) as unknown as { sales_order_id: string }[];
    return {
      id: mine.id,
      entityId: mine.entityId,
      dispatchNo: mine.dispatchNo,
      challanNo: mine.challanNo,
      state: mine.state,
      kind: 'delivery',
      salesOrderId: order?.sales_order_id ?? null,
    };
  }
  if (hasGrant(ctx.principal.permissions, 'inventory.dispatch.arrive', 'entity')) {
    const d = await readDispatch(ctx, input.entityId, input.dispatchId);
    return {
      id: d.id,
      entityId: d.entityId,
      dispatchNo: d.dispatchNo,
      challanNo: d.challanNo,
      state: d.state,
      kind: d.kind,
      salesOrderId: d.salesOrderId,
    };
  }
  throw new DomainError('not_found', `dispatch ${input.dispatchId} is not visible`, {
    reason: 'dispatch_missing',
  });
}

/** The machine's record of the arrival: only the state and the photo decide it. */
function arrivalRecord(state: DispatchState, photo: string): DispatchRecord {
  return {
    state,
    consignmentValue: '0.00',
    ewayRequired: false,
    ewayBillNo: null,
    ewayValidFrom: null,
    ewayValidUntil: null,
    vehicleNo: null,
    paymentGateOpen: false,
    loanGateRequired: false,
    loanGateMet: true,
    dcrSerialsRequired: false,
    dcrSerialsValidated: true,
    arrivalPhotoFileId: photo,
  };
}

/**
 * `inventory.dispatch.arrive` (F3, docs/03-roadmap-appendix/phase4.md §4 and §8.4; Phase 3's
 * question 7): the field engineer records that the material of a delivery for their own job
 * arrived, with the photo they took at the site (their own `arrival_photo`, its upload completed and not refused by its checks). The
 * dispatch machine's `arrive`, a field engineer's `deliver`: `app.dispatch_arrive()` checks the
 * grant and the own-scope rule again (a direct call included), refuses a transfer or a collection
 * and a dispatch not in transit, and runs the delivery body D2's deliver runs, so the order moves
 * once and the serials go to the customer under warranty. People only; an agent holds no grant.
 * Audit rows and the event carry ids and states, never a value or a cost.
 */
export const arriveDispatch = defineCommand({
  name: 'inventory.dispatch.arrive',
  permission: 'inventory.dispatch.arrive',
  minScope: 'own',
  peopleOnly: true,
  input: ArriveDispatchInput,
  output: DispatchChangedDto,
  auditFields: ['dispatchState', 'orderState'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const d = await arrivalFacts(ctx, input);
    if (d.kind !== 'delivery') {
      throw new DomainError('validation_failed', 'only a delivery arrives at a job', {
        reason: 'dispatch_arrive_delivery_only',
      });
    }
    const arrived = transition(
      dispatchMachine,
      arrivalRecord(d.state, input.arrivalPhotoFileId),
      'arrive',
      {
        actor: { kind: 'principal', principal: ctx.principal },
        now: ctx.now,
        params: {},
      },
    );
    const [row] = await dispatchCall<{
      result: {
        orderEvent: 'dispatch.partial' | 'dispatch.complete' | null;
        orderFrom: string | null;
      };
    }>(
      ctx.tx,
      sql`select app.dispatch_arrive(${d.id}::uuid, ${input.arrivalPhotoFileId}::uuid) as result`,
    );
    // A delivery posts no movement on arrival (its stock left the hub when it departed), so no
    // `inventory.stock.moved` follows; only a transfer's arrival posts, and a transfer never arrives
    // here.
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
      after: { dispatchState: arrived.to },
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
    return {
      dispatchId: d.id,
      dispatchNo: d.dispatchNo,
      state: arrived.to,
      challanNo: d.challanNo,
      orderState,
    };
  },
});
