'use server';

// TC3 the review queue (`/finance/reconciliation`, docs/03-roadmap-appendix/phase5.md §7.1). Thin
// wrappers (docs/06-api.md §4): parse → request context → command or query → DTO.

import {
  LinkRestInput,
  LinkVoucherInput,
  ListCreditNotesDueInput,
  ListMoneyToGiveBackInput,
  NeverInvoicedInput,
  ReadOrderGoodsCreditedInput,
  ReadOrderMoneyInput,
  ReadReceiptRestInput,
  SettleOrderMoneyInput,
  UnsettleOrderMoneyInput,
  type CreditNotesDuePageDto,
  type MoneyToGiveBackPageDto,
  type NeverInvoicedDto,
  type OrderGoodsCreditedDto,
  type OrderMoneyDto,
  type OrderMoneyLeftDto,
  type ReceiptRestDto,
  ReconQueueInput,
  UnlinkVoucherInput,
  type LinkedVoucherPageDto,
  type ReconQueuePageDto,
  type VoucherLinkDto,
  type TallyWorkCountsDto,
  TallyWorkCountsInput,
  TallyWorkInput,
  type TallyLastReadDto,
  ReadReconVoucherInput,
  type ReconVoucherDto,
  SearchReconOrdersInput,
  type ReconOrderSearchDto,
} from '@shakti/contracts';
import {
  executeCommand,
  executeQuery,
  linkRest as linkRestCommand,
  linkVoucher as linkVoucherCommand,
  listCreditNotesDue as listCreditNotesDueQuery,
  listMoneyToGiveBack as listMoneyToGiveBackQuery,
  neverInvoicedGoods as neverInvoicedGoodsCommand,
  readOrderGoodsCredited as readOrderGoodsCreditedQuery,
  readOrderMoney as readOrderMoneyQuery,
  readReceiptRest as readReceiptRestQuery,
  settleOrderMoney as settleOrderMoneyCommand,
  unsettleOrderMoney as unsettleOrderMoneyCommand,
  listLinkedVouchers as listLinkedVouchersQuery,
  listReconQueue as listReconQueueQuery,
  unlinkVoucher as unlinkVoucherCommand,
  readTallyWorkCounts as readTallyWorkCountsQuery,
  readTallyLastRead as readTallyLastReadQuery,
  readReconVoucher as readReconVoucherQuery,
  searchReconOrders as searchReconOrdersQuery,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn } from './support';

/** The vouchers of one company the platform could not match, with what each could belong to. */
export async function listReconQueue(rawInput: unknown): Promise<ActionResult<ReconQueuePageDto>> {
  return toResult('listReconQueue', async () => {
    const principal = await signedIn();
    const input = parseInput(ReconQueueInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (ctx) => listReconQueueQuery(ctx, input),
      { name: 'listReconQueue' },
    );
  });
}

/** The vouchers of one company linked to an order, newest first. */
export async function listLinkedVouchers(
  rawInput: unknown,
): Promise<ActionResult<LinkedVoucherPageDto>> {
  return toResult('listLinkedVouchers', async () => {
    const principal = await signedIn();
    const input = parseInput(ReconQueueInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (ctx) => listLinkedVouchersQuery(ctx, input),
      { name: 'listLinkedVouchers' },
    );
  });
}

/** Accounts link a waiting voucher to an order, one of its proformas or its project. */
export async function linkVoucher(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<VoucherLinkDto>> {
  return toResult('linkVoucher', async () => {
    const principal = await signedIn();
    const input = parseInput(LinkVoucherInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      linkVoucherCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** Accounts undo a voucher's link; it waits in the review queue again. */
export async function unlinkVoucher(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<VoucherLinkDto>> {
  return toResult('unlinkVoucher', async () => {
    const principal = await signedIn();
    const input = parseInput(UnlinkVoucherInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      unlinkVoucherCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** How many wait on each of the four screens of Tally work. */
export async function readTallyWorkCounts(
  rawInput: unknown,
): Promise<ActionResult<TallyWorkCountsDto>> {
  return toResult('readTallyWorkCounts', async () => {
    const principal = await signedIn();
    const input = parseInput(TallyWorkCountsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readTallyWorkCountsQuery(context, input),
      { name: 'readTallyWorkCounts' },
    );
  });
}

/** When one company's records were last read from Tally. */
export async function readTallyLastRead(
  rawInput: unknown,
): Promise<ActionResult<TallyLastReadDto>> {
  return toResult('readTallyLastRead', async () => {
    const principal = await signedIn();
    const input = parseInput(TallyWorkInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readTallyLastReadQuery(context, input),
      { name: 'readTallyLastRead' },
    );
  });
}

/** One waiting record, with the orders that owe about its sum. */
export async function readReconVoucher(rawInput: unknown): Promise<ActionResult<ReconVoucherDto>> {
  return toResult('readReconVoucher', async () => {
    const principal = await signedIn();
    const input = parseInput(ReadReconVoucherInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => readReconVoucherQuery(context, input),
      { name: 'readReconVoucher' },
    );
  });
}

/** The orders a record may belong to, by a customer's name or a number. */
export async function searchReconOrders(
  rawInput: unknown,
): Promise<ActionResult<ReconOrderSearchDto>> {
  return toResult('searchReconOrders', async () => {
    const principal = await signedIn();
    const input = parseInput(SearchReconOrdersInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (context) => searchReconOrdersQuery(context, input),
      { name: 'searchReconOrders' },
    );
  });
}

/** The orders of one company with money to give back, the longest waiting first. */
export async function listMoneyToGiveBack(
  rawInput: unknown,
): Promise<ActionResult<MoneyToGiveBackPageDto>> {
  return toResult('listMoneyToGiveBack', async () => {
    const principal = await signedIn();
    const input = parseInput(ListMoneyToGiveBackInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (ctx) => listMoneyToGiveBackQuery(ctx, input),
      { name: 'listMoneyToGiveBack' },
    );
  });
}

/** What is to be given back of one order, and what was settled of it. */
export async function readOrderMoney(rawInput: unknown): Promise<ActionResult<OrderMoneyDto>> {
  return toResult('readOrderMoney', async () => {
    const principal = await signedIn();
    const input = parseInput(ReadOrderMoneyInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (ctx) => readOrderMoneyQuery(ctx, input),
      { name: 'readOrderMoney' },
    );
  });
}

/** What one receipt left over, and the orders of its customer that could take it. */
export async function readReceiptRest(rawInput: unknown): Promise<ActionResult<ReceiptRestDto>> {
  return toResult('readReceiptRest', async () => {
    const principal = await signedIn();
    const input = parseInput(ReadReceiptRestInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (ctx) => readReceiptRestQuery(ctx, input),
      { name: 'readReceiptRest' },
    );
  });
}

/** Accounts record that money to give back is settled, and how. */
export async function settleOrderMoney(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<OrderMoneyLeftDto>> {
  return toResult('settleOrderMoney', async () => {
    const principal = await signedIn();
    const input = parseInput(SettleOrderMoneyInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      settleOrderMoneyCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** Accounts take a settlement back that was recorded by mistake. */
export async function unsettleOrderMoney(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<OrderMoneyLeftDto>> {
  return toResult('unsettleOrderMoney', async () => {
    const principal = await signedIn();
    const input = parseInput(UnsettleOrderMoneyInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      unsettleOrderMoneyCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** Accounts use what a receipt left over for another order of the customer. */
export async function linkRest(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<VoucherLinkDto>> {
  return toResult('linkRest', async () => {
    const principal = await signedIn();
    const input = parseInput(LinkRestInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      linkRestCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** The credit notes of one company still to write in Tally, the longest waiting first. */
export async function listCreditNotesDue(
  rawInput: unknown,
): Promise<ActionResult<CreditNotesDuePageDto>> {
  return toResult('listCreditNotesDue', async () => {
    const principal = await signedIn();
    const input = parseInput(ListCreditNotesDueInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (ctx) => listCreditNotesDueQuery(ctx, input),
      { name: 'listCreditNotesDue' },
    );
  });
}

/** One order's goods that came back and were credited, and what was said of their credit notes. */
export async function readOrderGoodsCredited(
  rawInput: unknown,
): Promise<ActionResult<OrderGoodsCreditedDto>> {
  return toResult('readOrderGoodsCredited', async () => {
    const principal = await signedIn();
    const input = parseInput(ReadOrderGoodsCreditedInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (ctx) => readOrderGoodsCreditedQuery(ctx, input),
      { name: 'readOrderGoodsCredited' },
    );
  });
}

/** Accounts say of credited goods that they were never invoiced, so no credit note is to come. */
export async function neverInvoicedGoods(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<NeverInvoicedDto>> {
  return toResult('neverInvoicedGoods', async () => {
    const principal = await signedIn();
    const input = parseInput(NeverInvoicedInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      neverInvoicedGoodsCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}
