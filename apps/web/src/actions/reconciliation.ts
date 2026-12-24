'use server';

// TC3 the review queue (`/finance/reconciliation`, docs/03-roadmap-appendix/phase5.md §7.1). Thin
// wrappers (docs/06-api.md §4): parse → request context → command or query → DTO.

import {
  SearchReconTargetsInput,
  LinkVoucherInput,
  ReconQueueInput,
  UnlinkVoucherInput,
  type LinkedVoucherPageDto,
  type ReconCandidateDto,
  type ReconQueuePageDto,
  type VoucherLinkDto,
  TallyWorkInput,
  type TallyWorkCountsDto,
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
  searchReconTargets as searchReconTargetsQuery,
  linkVoucher as linkVoucherCommand,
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

/** The orders and proformas of one company with the number typed. */
export async function searchReconTargets(
  rawInput: unknown,
): Promise<ActionResult<ReconCandidateDto[]>> {
  return toResult('searchReconTargets', async () => {
    const principal = await signedIn();
    const input = parseInput(SearchReconTargetsInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (ctx) => searchReconTargetsQuery(ctx, input),
      { name: 'searchReconTargets' },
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
    const input = parseInput(TallyWorkInput, rawInput);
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
