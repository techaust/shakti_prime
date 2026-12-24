import { DomainError, type AccountType } from '@shakti/contracts';
import type { schema, RequestTx } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { numericMoney } from './commission-accrual';
import { creditCheck, type CreditFacts } from './credit-check';

type CreditOrder = Pick<
  typeof schema.salesOrders.$inferSelect,
  'id' | 'entityId' | 'accountId' | 'grandTotal'
>;

/**
 * The credit facts of the order's customer in the order's company (SAL-07): for a dealer, the
 * newest terms, the newest outstanding entry and the confirmed unpaid orders since that entry's
 * date (`app.dealer_credit_position()`, which reads every order of the dealer, not only those the
 * caller reads, and refuses a caller who may not confirm this order); a customer who is not a
 * dealer is never checked.
 */
export async function creditFactsOf(
  tx: RequestTx,
  order: CreditOrder,
  accountType: AccountType,
): Promise<CreditFacts> {
  const facts: CreditFacts = {
    accountType,
    creditLimit: null,
    creditDays: null,
    outstanding: '0.00',
    confirmedUnpaid: '0.00',
    orderValue: order.grandTotal,
    oldestUnpaidInvoiceDate: null,
    oldestUnpaidInvoiceNo: null,
  };
  if (accountType !== 'dealer') return facts;
  const [position] = (await tx.execute(
    sql`select credit_limit::numeric(14, 2)::text as "creditLimit", credit_days as "creditDays",
               outstanding::numeric(14, 2)::text as "outstanding",
               oldest_unpaid_invoice_date::text as "oldestUnpaidInvoiceDate",
               oldest_unpaid_invoice_no as "oldestUnpaidInvoiceNo",
               confirmed_unpaid::numeric(14, 2)::text as "confirmedUnpaid"
          from app.dealer_credit_position(${order.entityId}::smallint, ${order.accountId}::uuid, ${order.id}::uuid)`,
  )) as unknown as {
    creditLimit: string | null;
    creditDays: number | null;
    outstanding: string;
    oldestUnpaidInvoiceDate: string | null;
    oldestUnpaidInvoiceNo: string | null;
    confirmedUnpaid: string;
  }[];
  if (!position) throw new DomainError('internal', 'the dealer credit position answered nothing');
  return {
    ...facts,
    creditLimit: numericMoney(position.creditLimit),
    creditDays: position.creditDays,
    outstanding: numericMoney(position.outstanding) ?? '0.00',
    confirmedUnpaid: numericMoney(position.confirmedUnpaid) ?? '0.00',
    oldestUnpaidInvoiceDate: position.oldestUnpaidInvoiceDate,
    oldestUnpaidInvoiceNo: position.oldestUnpaidInvoiceNo,
  };
}

/**
 * Whether the caller may confirm this order, and so read its dealer's credit: the same rule as
 * `app.may_confirm_order()`, which `creditFactsOf()` refuses with an error.
 */
export async function mayReadOrderCredit(tx: RequestTx, orderId: string): Promise<boolean> {
  const [caller] = (await tx.execute(
    sql`select case when so.opportunity_id is not null
                    then (select app.scope_ok('sales.order.confirm', o.owner_id, o.team_id)
                            from public.opportunities o where o.id = so.opportunity_id)
                    else (select app.scope_ok('sales.order.confirm', ae.owner_id, ae.team_id)
                            from public.account_entities ae
                           where ae.account_id = so.account_id and ae.entity_id = so.entity_id)
               end as may
          from public.sales_orders so where so.id = ${orderId}::uuid`,
  )) as unknown as { may: boolean | null }[];
  return caller?.may === true;
}

/**
 * Whether what a held order waited for has come in since (the dealer paid, or has a higher limit):
 * the same check the confirmation runs, asked without confirming, so the order page offers Confirm
 * again only when it would pass. Answers false for a caller who may not confirm this order.
 */
export async function creditHoldLifted(
  tx: RequestTx,
  order: CreditOrder,
  accountType: AccountType,
  now: Date,
): Promise<boolean> {
  if (!(await mayReadOrderCredit(tx, order.id))) return false;
  return !creditCheck(await creditFactsOf(tx, order, accountType), null, now).blocked;
}
