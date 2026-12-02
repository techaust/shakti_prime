import {
  CopyPartnerAccrualInput,
  IncentiveMoveOutcome,
  IncentiveOrderEventInput,
  newId,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { transition } from '../../state-machines/define-machine';
import { incentiveAccrualMachine } from '../../state-machines/machines/incentive-accrual';
import { requireEntity } from '../crm/opportunity-shared';
import {
  moveThroughMachine,
  one,
  OrderIncentiveFacts,
  platformActor,
  recordMoves,
  type Movement,
} from './incentives-shared';

// HR3: the platform moves the ledger as an accrual's confirming event arrives
// (docs/03-roadmap-appendix/phase5.md §8.3), as `system:workers` with the platform-only
// `hr.incentives.process`. Each command reads the order as it stands now
// (`app.incentive_order_facts()`) and moves only what that confirms, so events delivered twice or
// out of order end where the order is; `app.incentive_move()` checks every move again, and an
// event moves an accrual once (`released_on_event`). The definers lock the order against TC3's
// links and undoing before reading its payment, so a payment linked or undone meanwhile either
// waits for the move or is read as it committed. Audited with ids and states, never an amount.

const MOVE_REASONS = { incentive_accrual_moved: 'concurrent_change' };

async function orderFacts(
  ctx: CommandContext,
  entityId: number,
  orderId: string,
): Promise<OrderIncentiveFacts | null> {
  requireEntity(ctx, entityId);
  const v = await one<unknown>(
    ctx,
    sql`select app.incentive_order_facts(${entityId}::smallint, ${orderId}::uuid) as v`,
  );
  return v === null ? null : OrderIncentiveFacts.parse(v);
}

type Accrual = OrderIncentiveFacts['accruals'][number];

/** An order's accruals that `pick` moves by `kind`, recorded as the platform's job `job`. */
async function moveOrder(
  ctx: CommandContext,
  input: { entityId: number; orderId: string; eventId: string },
  job: string,
  kind: Movement['kind'],
  pick: (facts: OrderIncentiveFacts, a: Accrual) => boolean,
): Promise<IncentiveMoveOutcome> {
  const facts = await orderFacts(ctx, input.entityId, input.orderId);
  if (facts === null) return { moved: 0 };
  const moves = moveThroughMachine(
    ctx,
    platformActor(job),
    input.entityId,
    facts.accruals
      // An event moves an accrual once: one it moved already is left as it is, even when the
      // accrual has moved on since (`incentive_accruals_event_unique`).
      .filter((a) => !a.events.includes(input.eventId) && pick(facts, a))
      .map((a) => ({
        accrualId: a.id,
        kind,
        from: a.state,
        ...(kind === 'cancel' ? {} : { eventId: input.eventId }),
      })),
  );
  return { moved: await recordMoves(ctx, input.entityId, moves) };
}

const waiting = (a: Accrual): boolean => a.state === 'accrued' || a.state === 'withdrawn';

/**
 * `hr.incentive.release` (`finance.order.paid`): the order's parts of rules released on payment,
 * once its Tally receipts have paid it in full (a credit note alone never does), and its referral
 * partner's copy once TC3 has released the commission (the owner's rule of 01-12-2026 stays
 * TC3's).
 */
export const releaseOrderIncentives = defineCommand({
  name: 'hr.incentive.release',
  permission: 'hr.incentives.process',
  minScope: 'all',
  input: IncentiveOrderEventInput,
  output: IncentiveMoveOutcome,
  auditFields: ['state'],
  auditWhen: 'changed',
  constraintReasons: MOVE_REASONS,
  handler: (ctx, input) =>
    moveOrder(
      ctx,
      input,
      'hr.incentive.release',
      'release',
      (facts, a) =>
        waiting(a) &&
        (a.partner ? a.commissionReleased : a.releaseOn === 'order_paid' && facts.paid),
    ),
});

/**
 * `hr.incentive.withdraw` (`finance.order.unpaid`): the order's released parts of rules released on
 * payment once an undone receipt leaves it owing again, and its partner's copy once TC3 has
 * withdrawn the commission's release. Each is released again by the next payment in full.
 */
export const withdrawOrderIncentives = defineCommand({
  name: 'hr.incentive.withdraw',
  permission: 'hr.incentives.process',
  minScope: 'all',
  input: IncentiveOrderEventInput,
  output: IncentiveMoveOutcome,
  auditFields: ['state'],
  auditWhen: 'changed',
  constraintReasons: MOVE_REASONS,
  handler: (ctx, input) =>
    moveOrder(
      ctx,
      input,
      'hr.incentive.withdraw',
      'withdraw',
      (facts, a) =>
        a.state === 'released' &&
        (a.partner ? !a.commissionReleased : a.releaseOn === 'order_paid' && !facts.paid),
    ),
});

/**
 * `hr.incentive.cancel_order` (`sales.order.cancelled`): a cancelled order's parts not released,
 * staff and partner alike. The month's slab is not worked out again: an order cancelled after the
 * close cancels its own part only.
 */
export const cancelOrderIncentives = defineCommand({
  name: 'hr.incentive.cancel_order',
  permission: 'hr.incentives.process',
  minScope: 'all',
  input: IncentiveOrderEventInput,
  output: IncentiveMoveOutcome,
  auditFields: ['state'],
  auditWhen: 'changed',
  constraintReasons: MOVE_REASONS,
  handler: (ctx, input) =>
    moveOrder(
      ctx,
      input,
      'hr.incentive.cancel_order',
      'cancel',
      (facts, a) => waiting(a) && (facts.state === 'cancelled' || a.commissionCancelled),
    ),
});

/** What `app.incentive_commission_facts()` answers. */
const CommissionFacts = z.object({
  id: z.string(),
  orderId: z.string(),
  released: z.boolean(),
  cancelled: z.boolean(),
  copyId: z.string().nullable(),
});

/**
 * `hr.incentive.copy_partner` (`sales.commission.accrued`): a referral partner's commission copied
 * into the ledger once, from `commission_accruals` as S2 recorded it, so a release later undone
 * keeps its history here while TC3 sets and clears `released_at` in place. A commission TC3 has
 * released already, or S2 cancelled, before the copy arrived is released or cancelled with it.
 */
export const copyPartnerIncentive = defineCommand({
  name: 'hr.incentive.copy_partner',
  permission: 'hr.incentives.process',
  minScope: 'all',
  input: CopyPartnerAccrualInput,
  output: IncentiveMoveOutcome,
  auditFields: ['state'],
  auditWhen: 'changed',
  constraintReasons: MOVE_REASONS,
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const v = await one<unknown>(
      ctx,
      sql`select app.incentive_commission_facts(${input.entityId}::smallint,
                                                ${input.commissionAccrualId}::uuid) as v`,
    );
    if (v === null) return { moved: 0 };
    const commission = CommissionFacts.parse(v);
    if (commission.copyId !== null) return { moved: 0 };
    const actor = platformActor('hr.incentive.copy_partner');
    transition(
      incentiveAccrualMachine,
      { state: null, partner: true, settledByCreditNote: false },
      'accrue',
      { actor, now: ctx.now, params: {} },
    );
    const id = newId();
    const copied = await one<boolean>(
      ctx,
      sql`select app.incentive_copy_partner(${JSON.stringify({
        id,
        entityId: input.entityId,
        commissionAccrualId: commission.id,
      })}::jsonb) as v`,
    );
    if (copied !== true) return { moved: 0 };
    const then: Movement | null = commission.cancelled
      ? { id: newId(), accrualId: id, kind: 'cancel', from: 'accrued' }
      : commission.released
        ? { id: newId(), accrualId: id, kind: 'release', from: 'accrued', eventId: input.eventId }
        : null;
    const { to } =
      then === null
        ? { to: 'accrued' }
        : transition(
            incentiveAccrualMachine,
            { state: 'accrued', partner: true, settledByCreditNote: false },
            then.kind,
            { actor, now: ctx.now, params: {} },
          );
    if (then !== null) await recordMoves(ctx, input.entityId, [then]);
    ctx.audit({
      aggregateType: 'incentive_accrual',
      aggregateId: id,
      entityId: input.entityId,
      after: { state: to },
    });
    return { moved: 1 };
  },
});
