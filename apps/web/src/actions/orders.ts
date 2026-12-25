'use server';

import {
  AcceptQuoteInput,
  CancelSalesOrderInput,
  CreateSalesOrderInput,
  DealerCreditHistoryInput,
  DealerOrderCreditInput,
  ListDealerCreditInput,
  ListOrderDealersInput,
  ListOrderViewInput,
  RecordDealerOutstandingInput,
  ReleaseCreditInput,
  SalesOrderBuilderInput,
  SalesOrderDraftInput,
  SalesOrderRefInput,
  SearchOrderItemsInput,
  SetDealerTermsInput,
  type ConfirmSalesOrderDto,
  type DealerCreditHistoryDto,
  type DealerCreditPageDto,
  type DealerOrderCreditDto,
  type DealerOutstandingDto,
  type DealerTermsDto,
  type OrderCancelEndsDto,
  type OrderWithoutPricesDto,
  type OrderDealersDto,
  type OrderHistoryDto,
  type OrderPaidDto,
  type OrderContactDto,
  type OrderPapersDto,
  type OrderViewSizesDto,
  type OrderViewPageDto,
  type OrderViewPageWithoutPricesDto,
  type OrderWaitDto,
  type QuoteDto,
  type PricedSearchDto,
  type SalesOrderBuilderDto,
  type SalesOrderDto,
  type SalesOrderPreviewDto,
  type SalespersonDto,
} from '@shakti/contracts';
import {
  acceptQuote as acceptQuoteCommand,
  cancelSalesOrder as cancelSalesOrderCommand,
  confirmSalesOrder as confirmSalesOrderCommand,
  createSalesOrder as createSalesOrderCommand,
  dealerCreditHistory as dealerCreditHistoryQuery,
  executeCommand,
  executeQuery,
  getOrderWithoutPrices as getOrderWithoutPricesQuery,
  getSalesOrder as getSalesOrderQuery,
  listDealerCredit as listDealerCreditQuery,
  listOrderDealers as listOrderDealersAcross,
  listOrderView as listOrderViewAcross,
  listOrderViewWithoutPrices as listOrderViewWithoutPricesQuery,
  listSalespeople as listSalespeopleQuery,
  loadSalesOrderForm as loadSalesOrderFormQuery,
  previewSalesOrder as previewSalesOrderQuery,
  readDealerOrderCredit,
  readOrderCancelEnds,
  readOrderHistory,
  readOrderHistoryWithoutPrices,
  readOrderPaid,
  readOrderContact,
  readOrderPapers,
  readOrderViewSizes,
  readOrderWait,
  recordDealerOutstanding as recordDealerOutstandingCommand,
  releaseCredit as releaseCreditCommand,
  searchOrderItems as searchOrderItemsQuery,
  setDealerTerms as setDealerTermsCommand,
  type AnyCommand,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn, type Schema } from './support';

/** An order or dealer credit command, in a request narrowed to its company. */
async function companyCommand<T>(
  action: string,
  schema: Schema<{ entityId: number }>,
  command: AnyCommand,
  rawInput: unknown,
  idempotencyKey: unknown,
): Promise<ActionResult<T>> {
  return toResult(action, async () => {
    const principal = await signedIn();
    const input = parseInput(schema, rawInput);
    const meta = await requestMeta();
    return (await executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      command,
      input,
      commandOptions(meta, idempotencyKey),
    )) as T;
  });
}

/** Records the customer's signed copy, which accepts the quote and makes its order. */
export async function acceptQuote(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<QuoteDto>> {
  return companyCommand(
    'acceptQuote',
    AcceptQuoteInput,
    acceptQuoteCommand,
    rawInput,
    idempotencyKey,
  );
}

/** Who a dealer's order may be for: the dealers the person may order for. */
export async function listOrderDealers(rawInput: unknown): Promise<ActionResult<OrderDealersDto>> {
  return toResult('listOrderDealers', async () => {
    const principal = await signedIn();
    const input = parseInput(ListOrderDealersInput, rawInput);
    const { requestId } = await requestMeta();
    return listOrderDealersAcross(
      principal,
      (scope, read) =>
        executeQuery(principal, { ...scope, requestId }, read, { name: 'listOrderDealers' }),
      input,
    );
  });
}

/** What the dealer's order form opens with (docs/03-roadmap-appendix/phase1.md §8.3). */
export async function loadOrderForm(
  rawInput: unknown,
): Promise<ActionResult<SalesOrderBuilderDto>> {
  return toResult('loadOrderForm', async () => {
    const principal = await signedIn();
    const input = parseInput(SalesOrderBuilderInput, rawInput);
    const { requestId } = await requestMeta();
    // Where orders are written: a copy a moment behind would not name the one just made.
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => loadSalesOrderFormQuery(context, input),
      { name: 'loadOrderForm', pool: 'app_user' },
    );
  });
}

/** The first items of the dealer's price list whose name or code holds the words. */
export async function searchOrderItems(rawInput: unknown): Promise<ActionResult<PricedSearchDto>> {
  return toResult('searchOrderItems', async () => {
    const principal = await signedIn();
    const input = parseInput(SearchOrderItemsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => searchOrderItemsQuery(context, input),
      { name: 'searchOrderItems' },
    );
  });
}

/**
 * The dealer's credit before a line is typed, or with a draft order counted (`orderId`), for whoever
 * may make the dealer's order; null when there is none to show.
 */
export async function dealerOrderCredit(
  rawInput: unknown,
): Promise<ActionResult<DealerOrderCreditDto | null>> {
  return toResult('dealerOrderCredit', async () => {
    const principal = await signedIn();
    const input = parseInput(DealerOrderCreditInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readDealerOrderCredit(context, input),
      { name: 'dealerOrderCredit' },
    );
  });
}

/** The dealer's order the lines would make today, worked out on the server and not saved. */
export async function previewOrder(rawInput: unknown): Promise<ActionResult<SalesOrderPreviewDto>> {
  return toResult('previewOrder', async () => {
    const principal = await signedIn();
    const input = parseInput(SalesOrderDraftInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => previewSalesOrderQuery(context, input),
      { name: 'previewOrder' },
    );
  });
}

/** Makes a dealer's order without a quote (`sales.order.create`). */
export async function createOrder(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SalesOrderDto>> {
  return companyCommand(
    'createOrder',
    CreateSalesOrderInput,
    createSalesOrderCommand,
    rawInput,
    idempotencyKey,
  );
}

/** One order with its lines, for the order page. */
export async function getOrder(rawInput: unknown): Promise<ActionResult<SalesOrderDto>> {
  return toResult('getOrder', async () => {
    const principal = await signedIn();
    const input = parseInput(SalesOrderRefInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => getSalesOrderQuery(context, input),
      { name: 'getOrder' },
    );
  });
}

/** What one order waits for and since when, as the lists say it. */
export async function orderWait(rawInput: unknown): Promise<ActionResult<OrderWaitDto>> {
  return toResult('orderWait', async () => {
    const principal = await signedIn();
    const input = parseInput(SalesOrderRefInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readOrderWait(context, input),
      { name: 'orderWait' },
    );
  });
}

/** What happened to one order, by its own rows. */
export async function orderHistory(rawInput: unknown): Promise<ActionResult<OrderHistoryDto>> {
  return toResult('orderHistory', async () => {
    const principal = await signedIn();
    const input = parseInput(SalesOrderRefInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readOrderHistory(context, input),
      { name: 'orderHistory' },
    );
  });
}

/** The same for whoever sends its goods, without the reasons people typed. */
export async function orderHistoryWithoutPrices(
  rawInput: unknown,
): Promise<ActionResult<OrderHistoryDto>> {
  return toResult('orderHistoryWithoutPrices', async () => {
    const principal = await signedIn();
    const input = parseInput(SalesOrderRefInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readOrderHistoryWithoutPrices(context, input),
      { name: 'orderHistoryWithoutPrices' },
    );
  });
}

/** What is paid of one order and still to pay, for whoever reads its payments. */
export async function orderPaid(rawInput: unknown): Promise<ActionResult<OrderPaidDto>> {
  return toResult('orderPaid', async () => {
    const principal = await signedIn();
    const input = parseInput(SalesOrderRefInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readOrderPaid(context, input),
      { name: 'orderPaid' },
    );
  });
}

/** The papers one order has, of those the caller may open. */
export async function orderPapers(rawInput: unknown): Promise<ActionResult<OrderPapersDto>> {
  return toResult('orderPapers', async () => {
    const principal = await signedIn();
    const input = parseInput(SalesOrderRefInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readOrderPapers(context, input),
      { name: 'orderPapers' },
    );
  });
}

/** The customer's main contact, for calling about the order; null for who does not read them. */
export async function orderContact(rawInput: unknown): Promise<ActionResult<OrderContactDto>> {
  return toResult('orderContact', async () => {
    const principal = await signedIn();
    const input = parseInput(SalesOrderRefInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readOrderContact(context, input),
      { name: 'orderContact' },
    );
  });
}

/** What ends with an order when it is cancelled, for the question before it. */
export async function orderCancelEnds(
  rawInput: unknown,
): Promise<ActionResult<OrderCancelEndsDto>> {
  return toResult('orderCancelEnds', async () => {
    const principal = await signedIn();
    const input = parseInput(SalesOrderRefInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readOrderCancelEnds(context, input),
      { name: 'orderCancelEnds' },
    );
  });
}

/** The counts beside the views of one order. */
export async function orderViewSizes(rawInput: unknown): Promise<ActionResult<OrderViewSizesDto>> {
  return toResult('orderViewSizes', async () => {
    const principal = await signedIn();
    const input = parseInput(SalesOrderRefInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readOrderViewSizes(context, input),
      { name: 'orderViewSizes' },
    );
  });
}

/** A page of a view of `/orders`, with the views' counts beside the first, in the companies viewed. */
export async function listOrderView(rawInput: unknown): Promise<ActionResult<OrderViewPageDto>> {
  return toResult('listOrderView', async () => {
    const principal = await signedIn();
    const input = parseInput(ListOrderViewInput, rawInput);
    const { requestId } = await requestMeta();
    return listOrderViewAcross(
      principal,
      (scope, read) =>
        executeQuery(principal, { ...scope, requestId }, read, { name: 'listOrderView' }),
      input,
    );
  });
}

/** Whose quotes and orders the lists may be kept to, for a reader of more than their own. */
export async function listSalespeople(): Promise<ActionResult<SalespersonDto[]>> {
  return toResult('listSalespeople', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, listSalespeopleQuery, {
      name: 'listSalespeople',
    });
  });
}

/** One order without its prices, for whoever sends its goods and may not read it in full. */
export async function getOrderWithoutPrices(
  rawInput: unknown,
): Promise<ActionResult<OrderWithoutPricesDto>> {
  return toResult('getOrderWithoutPrices', async () => {
    const principal = await signedIn();
    const input = parseInput(SalesOrderRefInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => getOrderWithoutPricesQuery(context, input),
      { name: 'getOrderWithoutPrices' },
    );
  });
}

/** The same views without a price (`seesOrdersWithoutPrices()`), in the companies being viewed. */
export async function listOrderViewWithoutPrices(
  rawInput: unknown,
): Promise<ActionResult<OrderViewPageWithoutPricesDto>> {
  return toResult('listOrderViewWithoutPrices', async () => {
    const principal = await signedIn();
    const input = parseInput(ListOrderViewInput.omit({ madeBy: true }), rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (context) => listOrderViewWithoutPricesQuery(context, input),
      { name: 'listOrderViewWithoutPrices' },
    );
  });
}

/** Confirms an order after the dealer credit check; a block holds it instead. */
export async function confirmOrder(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<ConfirmSalesOrderDto>> {
  return companyCommand(
    'confirmOrder',
    SalesOrderRefInput,
    confirmSalesOrderCommand,
    rawInput,
    idempotencyKey,
  );
}

/** The Executive releases an order's credit hold, with the reason, at the figures the question said. */
export async function releaseOrderCredit(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SalesOrderDto>> {
  return companyCommand(
    'releaseOrderCredit',
    ReleaseCreditInput,
    releaseCreditCommand,
    rawInput,
    idempotencyKey,
  );
}

/** Cancels an order that stands where the person read it, with the reason. */
export async function cancelOrder(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<SalesOrderDto>> {
  return companyCommand(
    'cancelOrder',
    CancelSalesOrderInput,
    cancelSalesOrderCommand,
    rawInput,
    idempotencyKey,
  );
}

/** A page of `/dealer-credit` for one company. */
export async function listDealerCredit(
  rawInput: unknown,
): Promise<ActionResult<DealerCreditPageDto>> {
  return toResult('listDealerCredit', async () => {
    const principal = await signedIn();
    const input = parseInput(ListDealerCreditInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => listDealerCreditQuery(context, input),
      { name: 'listDealerCredit' },
    );
  });
}

/** One dealer's terms and outstanding entries in one company, newest first. */
export async function dealerCreditHistory(
  rawInput: unknown,
): Promise<ActionResult<DealerCreditHistoryDto>> {
  return toResult('dealerCreditHistory', async () => {
    const principal = await signedIn();
    const input = parseInput(DealerCreditHistoryInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => dealerCreditHistoryQuery(context, input),
      { name: 'dealerCreditHistory' },
    );
  });
}

/** Accounts enter a dealer's credit limit and days. */
export async function setDealerTerms(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<DealerTermsDto>> {
  return companyCommand(
    'setDealerTerms',
    SetDealerTermsInput,
    setDealerTermsCommand,
    rawInput,
    idempotencyKey,
  );
}

/** Accounts enter a dealer's outstanding as of a date. */
export async function recordDealerOutstanding(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<DealerOutstandingDto>> {
  return companyCommand(
    'recordDealerOutstanding',
    RecordDealerOutstandingInput,
    recordDealerOutstandingCommand,
    rawInput,
    idempotencyKey,
  );
}
