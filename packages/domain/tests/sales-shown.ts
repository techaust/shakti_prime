import {
  DomainError,
  type CancelSalesOrderSeen,
  type CreditReleaseSeen,
  type Principal,
  type ShownTotal,
} from '@shakti/contracts';
import type { RequestContext, RequestScope } from '@shakti/db';
import type { z } from 'zod';
import type { Command } from '../src/command/define-command';
import { executeQuery } from '../src/command/execute';
import { isAgent } from '../src/command/run-command';
import { getSalesOrder } from '../src/queries/sales/list-orders';
import { previewSalesOrder } from '../src/queries/sales/order-facts';
import { readDealerOrderCredit } from '../src/queries/sales/order-credit';
import { previewQuote } from '../src/queries/sales/quote-builder';

/** What the page of each command shows before the press, read as its page reads it. */
const PAGES: Record<
  string,
  (ctx: RequestContext, input: Record<string, unknown>) => Promise<unknown>
> = {
  'sales.quote.create': async (ctx, input): Promise<ShownTotal> => ({
    grandTotal: (await previewQuote(ctx, input)).totals.grandTotal,
  }),
  'sales.order.create': async (ctx, input): Promise<ShownTotal> => ({
    grandTotal: (await previewSalesOrder(ctx, input)).totals.grandTotal,
  }),
  'sales.order.cancel': async (ctx, { entityId, orderId }): Promise<CancelSalesOrderSeen> => ({
    state: (await getSalesOrder(ctx, { entityId, orderId })).state,
  }),
  'sales.credit.release': async (
    ctx,
    { entityId, orderId },
  ): Promise<CreditReleaseSeen | undefined> => {
    const { accountId } = await getSalesOrder(ctx, { entityId, orderId });
    const credit = await readDealerOrderCredit(ctx, { entityId, accountId, orderId });
    if (credit === null) return undefined;
    const { owesWithOrder, limit, creditDays, oldestInvoiceNo } = credit;
    return { owesWithOrder, limit, creditDays, oldestInvoiceNo };
  },
};

/** What stands in a press whose page refused the reader: the command refuses them by itself. */
const NOTHING_SHOWN: Record<string, unknown> = {
  'sales.quote.create': { grandTotal: '0.00' },
  'sales.order.create': { grandTotal: '0.00' },
  'sales.order.cancel': { state: 'draft' },
  'sales.credit.release': {
    owesWithOrder: '0.00',
    limit: null,
    creditDays: null,
    oldestInvoiceNo: null,
  },
};

/**
 * A press as its page sends it, for a test or a journey's set-up: the input with what this person
 * reads there now (`seen`), for the four commands of the sales pages that are held to it. Every
 * other command's input, an assistant's and one that brings its own `seen`, comes back as it is.
 */
export async function asShown<I extends z.ZodType, O extends z.ZodType>(
  principal: Principal,
  scope: RequestScope,
  command: Command<I, O>,
  input: unknown,
): Promise<z.input<I>> {
  const page = PAGES[command.name];
  if (
    page === undefined ||
    isAgent(principal) ||
    typeof input !== 'object' ||
    input === null ||
    'seen' in input
  ) {
    return input as z.input<I>;
  }
  const seen = await executeQuery(principal, scope, (ctx) =>
    page(ctx, input as Record<string, unknown>),
  ).catch((e: unknown) => {
    if (e instanceof DomainError) return undefined;
    throw e;
  });
  return { ...input, seen: seen ?? NOTHING_SHOWN[command.name] } as z.input<I>;
}
