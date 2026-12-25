import {
  DomainError,
  newId,
  OrderMoneyAsRead,
  OrderMoneyLeftDto,
  SettleOrderMoneyInput,
  UnsettleOrderMoneyInput,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { assertAsRead } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { requireEntity } from '../crm/opportunity-shared';

// Money to give back (docs/runs/phase7/fu-goods-and-money.md, point 4): what a customer paid that no
// order has a use for, settled by Accounts in their own words. The commands name no way of settling
// it, since that is the CA's to say, and write nothing to Tally. The definers lock the order, so a
// match, its undoing and a cancellation wait, and hold the sum to what is owed back.

async function answer(ctx: CommandContext, query: ReturnType<typeof sql>): Promise<string | null> {
  const [row] = (await ctx.tx.execute(query)) as unknown as { v: string | null }[];
  return row?.v ?? null;
}

const MONEY_AUDIT_FIELDS = ['settledAmount', 'settlementNote'];

/**
 * `finance.order.money.settle`: Accounts record that money owed back of an order is settled, all or
 * part of it, and how. The page sends what it showed as owed back (`seen`): a receipt matched or a
 * colleague's settlement meanwhile makes it another sum. People only.
 */
export const settleOrderMoney = defineCommand({
  name: 'finance.order.money.settle',
  permission: 'finance.payment.write',
  minScope: 'entity',
  peopleOnly: true,
  input: SettleOrderMoneyInput,
  output: OrderMoneyLeftDto,
  auditFields: MONEY_AUDIT_FIELDS,
  constraintReasons: { order_money_over_owed: 'order_money_over_owed' },
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const owed = await answer(
      ctx,
      sql`select app.order_money_owed(${input.orderId}::uuid)::numeric(14, 2)::text as v`,
    );
    if (owed === null) {
      throw new DomainError('not_found', `order ${input.orderId} is not visible`, {
        reason: 'order_missing',
      });
    }
    await assertAsRead(ctx, {
      seen: input.seen,
      now: { owed },
      dto: OrderMoneyAsRead,
      // It rests on matches and settlements together, some made by the platform.
      by: {},
    });
    const id = newId();
    const left = await answer(
      ctx,
      sql`select app.order_money_settle(${input.orderId}::uuid, ${id}::uuid, ${input.amount}::numeric,
                                        ${input.note})::numeric(14, 2)::text as v`,
    );
    ctx.audit({
      aggregateType: 'order_money_settlement',
      aggregateId: id,
      entityId: input.entityId,
      after: { orderId: input.orderId, settledAmount: input.amount, settlementNote: input.note },
    });
    return { orderId: input.orderId, owed: left ?? '0.00' };
  },
});

/**
 * `finance.order.money.unsettle`: a settlement recorded by mistake, taken back whole by a row that
 * names it, with why. The money stands before Accounts again. People only.
 */
export const unsettleOrderMoney = defineCommand({
  name: 'finance.order.money.unsettle',
  permission: 'finance.payment.write',
  minScope: 'entity',
  peopleOnly: true,
  input: UnsettleOrderMoneyInput,
  output: OrderMoneyLeftDto,
  auditFields: MONEY_AUDIT_FIELDS,
  constraintReasons: { order_money_settlements_reverses_unique: 'order_money_taken_back' },
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const [row] = (await ctx.tx.execute(sql`
      select sales_order_id as "orderId", amount::text as amount from order_money_settlements
       where id = ${input.settlementId} and entity_id = ${input.entityId}
         and reverses_id is null`)) as unknown as { orderId: string; amount: string }[];
    if (row === undefined) {
      throw new DomainError('not_found', `settlement ${input.settlementId} is not visible`, {
        reason: 'order_money_missing',
      });
    }
    const left = await answer(
      ctx,
      sql`select app.order_money_unsettle(${input.settlementId}::uuid, ${newId()}::uuid,
                                          ${input.note})::numeric(14, 2)::text as v`,
    );
    ctx.audit({
      aggregateType: 'order_money_settlement',
      aggregateId: input.settlementId,
      entityId: input.entityId,
      before: { orderId: row.orderId, settledAmount: row.amount },
      after: { settledAmount: '0.00', settlementNote: input.note },
    });
    return { orderId: row.orderId, owed: left ?? '0.00' };
  },
});
