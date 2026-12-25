import {
  CreditHoldReasonSchema,
  DealerOrderCreditDto,
  DealerOrderCreditInput,
  DomainError,
  hasGrant,
  type Money,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, sql } from 'drizzle-orm';
import { checkPermission, checkPerson, isPerson } from '../../command/run-command';
import { fromPaise, toPaise } from '../../money/paise';
import { creditCheck, creditStanding, type CreditFacts } from '../../sales/credit-check';
import { creditFactsOf } from '../../sales/credit-facts';
import { parseQueryInput } from '../parse-input';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** An order of no value: the dealer as they stand before a line is typed. */
const NO_ORDER: Money = '0.00';

/**
 * How a dealer's order stands against the dealer's terms, from the facts the confirmation reads:
 * the exposure is `creditStanding()`'s and the hold is `creditCheck()`'s, so what the form says and
 * what the confirmation does cannot differ.
 */
export function orderCredit(facts: CreditFacts, now: Date): DealerOrderCreditDto {
  const before = creditStanding(facts, NO_ORDER, now);
  const after = creditStanding(facts, facts.orderValue, now);
  const checked = creditCheck(facts, null, now);
  const room =
    facts.creditLimit === null ? null : toPaise(facts.creditLimit) - toPaise(after.exposure);
  return DealerOrderCreditDto.parse({
    limit: facts.creditLimit,
    creditDays: facts.creditDays,
    owes: before.exposure,
    owesWithOrder: after.exposure,
    left: room === null || room < 0n ? null : fromPaise(room),
    over: room === null || room >= 0n ? null : fromPaise(-room),
    oldestInvoiceNo: facts.oldestUnpaidInvoiceNo,
    oldestInvoiceAgeDays: after.oldestUnpaidAgeDays,
    hold: checked.blocked ? CreditHoldReasonSchema.parse(checked.failure.reason) : null,
  });
}

/**
 * The credit box of a dealer's order of `orderValue`, worked out on the server with its total; null
 * for a caller who may not read the figures: an agent or a voice session, someone who does not make
 * orders, and one who sees the dealer but may not order for them (`app.dealer_order_credit()`).
 */
export async function dealerCreditWith(
  ctx: Ctx & { now: Date },
  dealer: { entityId: number; accountId: string },
  orderValue: Money,
): Promise<DealerOrderCreditDto | null> {
  const { principal } = ctx;
  if (
    !isPerson(principal) ||
    !hasGrant(principal.permissions, 'sales.order.create', 'own') ||
    !hasGrant(principal.permissions, 'crm.account.read', 'own')
  ) {
    return null;
  }
  const [row] = (await ctx.tx.execute(sql`
    select c.credit_limit::numeric(14, 2)::text as "creditLimit", c.credit_days as "creditDays",
           c.outstanding::numeric(14, 2)::text as "outstanding",
           c.confirmed_unpaid::numeric(14, 2)::text as "confirmedUnpaid",
           c.oldest_unpaid_invoice_date::text as "oldestUnpaidInvoiceDate",
           c.oldest_unpaid_invoice_no as "oldestUnpaidInvoiceNo"
      from app.dealer_order_credit(${dealer.entityId}::smallint, ${dealer.accountId}::uuid) c`)) as unknown as Omit<
    CreditFacts,
    'accountType' | 'orderValue'
  >[];
  return row === undefined
    ? null
    : orderCredit({ ...row, accountType: 'dealer', orderValue }, ctx.now);
}

/**
 * The same of an order held for credit, for whoever decides its release: `sales.credit.release` over
 * the order, from the figures the confirmation reads. The question, and the command that holds the
 * press to it, both take them here.
 */
export async function heldOrderCredit(
  ctx: Pick<RequestContext, 'tx'> & { now: Date },
  order: { id: string; entityId: number; accountId: string; grandTotal: string },
): Promise<DealerOrderCreditDto> {
  return orderCredit(await creditFactsOf(ctx.tx, order, 'dealer'), ctx.now);
}

/** Whether the caller decides credit releases, in person. */
export const decidesRelease = (principal: Ctx['principal']) =>
  isPerson(principal) && hasGrant(principal.permissions, 'sales.credit.release', 'all');

/**
 * How a held order stands with the dealer's credit of today, for whoever may read why it waits:
 * whoever reads the dealer's credit box, by the box's own rule, and whoever decides a release. Null
 * for everybody else (docs/07-security.md §4).
 */
export async function holdToday(
  ctx: Ctx & { now: Date },
  order: { id: string; entityId: number; accountId: string; grandTotal: string },
): Promise<DealerOrderCreditDto | null> {
  return decidesRelease(ctx.principal)
    ? heldOrderCredit(ctx, order)
    : dealerCreditWith(ctx, order, order.grandTotal);
}

/**
 * A dealer's credit for the order form before a line is typed, and for the page of an order still a
 * draft, whose value is then counted; the form's own total comes with its credit from
 * `previewSalesOrder()`. For whoever decides a release, the figures of a held order are the ones the
 * release is held to (`heldOrderCredit()`), whether or not they make orders themselves. Null for a
 * dealer the caller may not order for, and for an order that is no longer a draft, whose figures the
 * confirmation has settled. People only.
 */
export async function readDealerOrderCredit(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<DealerOrderCreditDto | null> {
  const query = 'sales.order.credit';
  const input = parseQueryInput(DealerOrderCreditInput, rawInput, query);
  checkPerson(ctx.principal, query);
  const mayOrder = () => {
    checkPermission(ctx.principal, 'sales.order.create', 'own');
    checkPermission(ctx.principal, 'crm.account.read', 'own');
  };
  const decides = input.orderId !== undefined && decidesRelease(ctx.principal);
  if (!decides) mayOrder();
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  let value = NO_ORDER;
  if (input.orderId !== undefined) {
    const so = schema.salesOrders;
    const [order] = await ctx.tx
      .select({ state: so.state, grandTotal: so.grandTotal, heldAt: so.creditHeldAt })
      .from(so)
      .where(
        and(
          eq(so.id, input.orderId),
          eq(so.entityId, input.entityId),
          eq(so.accountId, input.accountId),
        ),
      )
      .limit(1);
    if (order === undefined) {
      throw new DomainError('not_found', `order ${input.orderId} is not visible`, {
        reason: 'order_missing',
      });
    }
    if (order.state !== 'draft') return null;
    if (order.heldAt !== null && decides) {
      const { orderId: id, entityId, accountId } = input;
      return heldOrderCredit({ ...ctx, now }, { ...order, id, entityId, accountId });
    }
    if (decides) mayOrder();
    value = order.grandTotal;
  }
  return dealerCreditWith({ ...ctx, now }, input, value);
}
