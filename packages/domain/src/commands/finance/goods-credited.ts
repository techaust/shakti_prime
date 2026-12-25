import {
  DomainError,
  GoodsCreditedAsRead,
  NeverInvoicedDto,
  NeverInvoicedInput,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { assertAsRead } from '../../command/as-read';
import { defineCommand } from '../../command/define-command';
import { takeOff } from '../../finance/reconcile';
import { moneyFromPaise, toPaise } from '../../money/paise';
import { transition, type Actor } from '../../state-machines/define-machine';
import { paymentMilestoneMachine } from '../../state-machines/machines/payment-milestone';
import { requireEntity } from '../crm/opportunity-shared';
import { readFollowedOrder, settleOrder } from './order-follow';

/** Who lowers the payments and moves the order for the person who answered: the platform. */
const EFFECTS: Actor = { kind: 'system', job: 'finance.order.never_invoiced' };

/**
 * `finance.order.never_invoiced` (docs/runs/phase7/fu-goods-and-money.md, point 3): Accounts say of
 * goods that came back and were credited that no invoice was ever made for them, so no credit note is to
 * come. Their value is taken off what the order still pays, what no invoice asks for first
 * (`takeOff()`); what of it the customer had paid is owed back. The order then moves as it now stands: it
 * closes when nothing is owed and nothing of it is left to invoice. `finance.recon.write` too, since the
 * order moves as a match would move it. People only; nothing is written to Tally.
 */
export const neverInvoicedGoods = defineCommand({
  name: 'finance.order.never_invoiced',
  permission: 'finance.payment.write',
  minScope: 'entity',
  alsoRequires: [{ permission: 'finance.recon.write', minScope: 'entity' }],
  peopleOnly: true,
  input: NeverInvoicedInput,
  output: NeverInvoicedDto,
  auditFields: [
    'state',
    'dueOn',
    'milestoneAmount',
    'creditedAmount',
    'leftOver',
    'neverInvoicedNote',
    'released',
  ],
  constraintReasons: { order_goods_credited_answered: 'credited_goods_answered' },
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const read = async () => {
      const [row] = (await ctx.tx.execute(sql`
        select c.sales_order_id as "orderId", c.amount::text as amount,
               exists (select 1 from order_credit_notes_due d where d.credited_id = c.id) as waits
          from order_goods_credited c
         where c.id = ${input.creditedId} and c.entity_id = ${input.entityId}`)) as unknown as {
        orderId: string;
        amount: string;
        waits: boolean;
      }[];
      if (row === undefined) {
        throw new DomainError('not_found', `goods ${input.creditedId} are not visible`, {
          reason: 'credited_goods_missing',
        });
      }
      return row;
    };
    // The order's lock first: a match, another return and its answer wait, or are seen here.
    const order = await readFollowedOrder(ctx, (await read()).orderId);
    const goods = await read();
    await assertAsRead(ctx, {
      seen: input.seen,
      now: { amount: goods.amount },
      dto: GoodsCreditedAsRead,
      by: {},
    });
    if (!goods.waits) {
      throw new DomainError('conflict', 'no credit note waits for these goods', {
        reason: 'credited_goods_answered',
      });
    }
    const { rows, over } = takeOff(order.milestones, goods.amount, order.paidKept);
    for (const row of rows) {
      if (row.event !== null) {
        transition(
          paymentMilestoneMachine,
          { state: row.from, ruleMet: false, loanGate: 'none' },
          row.event,
          { actor: EFFECTS, now: ctx.now, params: {} },
        );
      }
    }
    await ctx.tx.execute(
      sql`select app.order_goods_never_invoiced(${input.creditedId}::uuid, ${input.note}, ${JSON.stringify(
        rows.map((r) => ({ id: r.id, amount: r.amount, state: r.to })),
      )}::jsonb, ${over}::numeric)`,
    );
    const was = new Map(order.milestones.map((m) => [m.id, m]));
    let takenOff = 0n;
    for (const row of rows) {
      const before = was.get(row.id)?.amount ?? row.amount;
      takenOff += toPaise(before) - (row.to === 'cancelled' ? 0n : toPaise(row.amount));
      ctx.audit({
        aggregateType: 'payment_milestone',
        aggregateId: row.id,
        entityId: input.entityId,
        before: { state: row.from, milestoneAmount: before },
        after: { state: row.to, milestoneAmount: row.amount },
      });
    }
    ctx.audit({
      aggregateType: 'order_goods_credited',
      aggregateId: input.creditedId,
      entityId: input.entityId,
      after: { creditedAmount: goods.amount, leftOver: over, neverInvoicedNote: input.note },
    });
    await settleOrder(ctx, order.orderId, EFFECTS, null, null);
    return { orderId: order.orderId, takenOff: moneyFromPaise(takenOff), owedBack: over };
  },
});
