'use server';

import {
  EntityIdSchema,
  type ClaimLogDto,
  type ClaimTabsDto,
  type ClaimWorkPageDto,
  type CustomerProductsDto,
  type LeftoverPageDto,
  type ReturnSourcePageDto,
  type ReturnTabsDto,
  type ReturnWaitersDto,
  type ReturnWorkPageDto,
} from '@shakti/contracts';
import {
  executeQuery,
  listClaimWork as listClaimWorkQuery,
  listCustomerProducts as listCustomerProductsQuery,
  listLeftovers as listLeftoversQuery,
  listReturnSources as listReturnSourcesQuery,
  listReturnWork as listReturnWorkQuery,
  readClaimLog as readClaimLogQuery,
  readClaimTabs as readClaimTabsQuery,
  readReturnTabs as readReturnTabsQuery,
  readReturnWaiters as readReturnWaitersQuery,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { parseInput, requestMeta, signedIn } from './support';

// Thin wrappers (docs/06-api.md §4) for the reads of the returns, leftovers and warranty claims
// screens (vs-returns): request context → query → DTO. A read that names a company runs in a request
// narrowed to it; a list without one reads every company of the caller's request. Each query checks
// its input and the caller's rights, and no answer carries a rate, a value or a cost.

type Request = Parameters<typeof executeQuery>;

/** The company an input names, which narrows the request; a list may leave it out. */
function companyOf(rawInput: unknown): number | undefined {
  if (typeof rawInput !== 'object' || rawInput === null || !('entityId' in rawInput)) {
    return undefined;
  }
  return parseInput(EntityIdSchema.optional(), rawInput.entityId);
}

/** Runs one read for the signed-in person, in a request narrowed to the company its input names. */
async function read<T>(
  name: string,
  rawInput: unknown,
  run: (who: Request[0], within: Request[1]) => Promise<T>,
): Promise<ActionResult<T>> {
  return toResult(name, async () => {
    const principal = await signedIn();
    const entityId = companyOf(rawInput);
    const { requestId } = await requestMeta();
    return run(principal, {
      requestId,
      ...(entityId === undefined ? {} : { entityIds: [entityId] }),
    });
  });
}

/** The returns of the To do or the Finished tab, with what each waits for. */
export async function listReturnWork(rawInput: unknown): Promise<ActionResult<ReturnWorkPageDto>> {
  return read('listReturnWork', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => listReturnWorkQuery(ctx, rawInput), {
      name: 'listReturnWork',
    }),
  );
}

/** The numbers beside the tabs of Returns and leftovers. */
export async function readReturnTabs(rawInput: unknown): Promise<ActionResult<ReturnTabsDto>> {
  return read('readReturnTabs', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => readReturnTabsQuery(ctx, rawInput), {
      name: 'readReturnTabs',
    }),
  );
}

/** The deliveries or receipts a return can be started from. */
export async function listReturnSources(
  rawInput: unknown,
): Promise<ActionResult<ReturnSourcePageDto>> {
  return read('listReturnSources', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => listReturnSourcesQuery(ctx, rawInput), {
      name: 'listReturnSources',
    }),
  );
}

/** The orders that wait for the items of one return. */
export async function readReturnWaiters(
  rawInput: unknown,
): Promise<ActionResult<ReturnWaitersDto>> {
  return read('readReturnWaiters', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => readReturnWaitersQuery(ctx, rawInput), {
      name: 'readReturnWaiters',
    }),
  );
}

/** The leftover stock in one state, with the dispatches that could use it. */
export async function listLeftovers(rawInput: unknown): Promise<ActionResult<LeftoverPageDto>> {
  return read('listLeftovers', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => listLeftoversQuery(ctx, rawInput), {
      name: 'listLeftovers',
    }),
  );
}

/** The warranty claims of one tab, with who has the next move and since when. */
export async function listClaimWork(rawInput: unknown): Promise<ActionResult<ClaimWorkPageDto>> {
  return read('listClaimWork', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => listClaimWorkQuery(ctx, rawInput), {
      name: 'listClaimWork',
    }),
  );
}

/** The numbers beside the tabs of Warranty claims. */
export async function readClaimTabs(rawInput: unknown): Promise<ActionResult<ClaimTabsDto>> {
  return read('readClaimTabs', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => readClaimTabsQuery(ctx, rawInput), {
      name: 'readClaimTabs',
    }),
  );
}

/** What a customer has by serial number, for the claim to be started on. */
export async function listCustomerProducts(
  rawInput: unknown,
): Promise<ActionResult<CustomerProductsDto>> {
  return read('listCustomerProducts', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => listCustomerProductsQuery(ctx, rawInput), {
      name: 'listCustomerProducts',
    }),
  );
}

/** What is recorded of one claim, and the delivery its product came with. */
export async function readClaimLog(rawInput: unknown): Promise<ActionResult<ClaimLogDto>> {
  return read('readClaimLog', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => readClaimLogQuery(ctx, rawInput), { name: 'readClaimLog' }),
  );
}
