'use server';

import {
  type ClaimBinsDto,
  type ClaimLogDto,
  type ClaimTabsDto,
  type ClaimVendorsDto,
  type ClaimWorkPageDto,
  type CustomerPageDto,
  type CustomerProductsDto,
  CUSTOMER_PRODUCT_LIMIT,
  DomainError,
  hasGrant,
  type HubNamesDto,
  type LeftoverPageDto,
  ListCustomerProductsInput,
  ListCustomersInput,
  type PermissionKey,
  type Principal,
  ReadClaimBinsInput,
  ReadClaimChoicesInput,
  type ReturnSourcePageDto,
  type ReturnTabsDto,
  type ReturnWaitersDto,
  type ReturnWorkPageDto,
  type StockBalancePageDto,
} from '@shakti/contracts';
import {
  executeQuery,
  getHub,
  listClaimWork as listClaimWorkQuery,
  listCustomerProducts as listCustomerProductsQuery,
  listCustomersAcross,
  listHubNames,
  listLeftovers as listLeftoversQuery,
  listReturnSources as listReturnSourcesQuery,
  listReturnWork as listReturnWorkQuery,
  listStockBalances,
  listVendors,
  readClaimLog as readClaimLogQuery,
  readClaimTabs as readClaimTabsQuery,
  readReturnTabs as readReturnTabsQuery,
  readReturnWaiters as readReturnWaitersQuery,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import {
  companyRead,
  parseInput,
  readAsHeld as read,
  requestMeta,
  signedIn,
  signedInIn,
} from './support';

// Thin wrappers (docs/06-api.md §4) for the reads of the returns, leftovers and warranty claims
// screens (vs-returns): request context → query → DTO. A read that names a company runs in a request
// narrowed to it, with the rights the person holds there; a list without one reads every company of
// the caller's request. Each query checks its input and the caller's rights, and no answer carries a
// rate, a value or a cost.

/** What a person needs in a company to start a claim there. */
const STARTS_CLAIMS: readonly PermissionKey[] = [
  'inventory.stock.read',
  'inventory.warranty.write',
];

/**
 * Runs a read of what a claim is started from for each company the person starts claims in, as they
 * act there: one read over all of them while they may in every company they view, so that a person
 * with another role beside it finds in each what they find with that company chosen.
 */
async function whereClaimsStart<T>(read: (who: Principal) => Promise<T>): Promise<T[]> {
  const everywhere = await signedIn();
  const may = (who: Principal) =>
    STARTS_CLAIMS.every((right) => hasGrant(who.permissions, right, 'entity'));
  if (may(everywhere)) return [await read(everywhere)];
  const each = await Promise.all(everywhere.entityIds.map((id) => signedInIn(id)));
  const held = each.filter(may);
  if (held.length === 0) throw new DomainError('forbidden', 'starts no claim in any company');
  return Promise.all(held.map((who) => read(who)));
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

/** The customers a claim may be started for, the closest first. */
export async function findClaimCustomers(
  rawInput: unknown,
): Promise<ActionResult<CustomerPageDto>> {
  return toResult('findClaimCustomers', async () => {
    const input = parseInput(ListCustomersInput, rawInput);
    const { requestId } = await requestMeta();
    const pages = await whereClaimsStart((who) =>
      listCustomersAcross(who, companyRead(who, requestId, 'findClaimCustomers'), input),
    );
    const [only] = pages;
    if (only !== undefined && pages.length === 1) return only;
    // The closest of each company first, then the next of each.
    const longest = Math.max(...pages.map((page) => page.items.length));
    const items = Array.from({ length: longest }, (_, n) =>
      pages.flatMap((page) => page.items.slice(n, n + 1)),
    ).flat();
    return {
      items: items.slice(0, input.limit),
      nextCursor: null,
      truncated: items.length > input.limit || pages.some((page) => page.truncated),
    };
  });
}

/** What a customer has by serial number, for the claim to be started on. */
export async function listCustomerProducts(
  rawInput: unknown,
): Promise<ActionResult<CustomerProductsDto>> {
  return toResult('listCustomerProducts', async () => {
    const input = parseInput(ListCustomerProductsInput, rawInput);
    const { requestId } = await requestMeta();
    const readAs = (who: Principal) =>
      executeQuery(
        who,
        { requestId, ...(input.entityId === undefined ? {} : { entityIds: [input.entityId] }) },
        (ctx) => listCustomerProductsQuery(ctx, input),
        { name: 'listCustomerProducts' },
      );
    if (input.entityId !== undefined) return readAs(await signedInIn(input.entityId));
    // A company the customer does not deal with has nothing of theirs.
    const found = (
      await whereClaimsStart(async (who) => {
        try {
          return await readAs(who);
        } catch (error) {
          if (error instanceof DomainError && error.code === 'not_found') return undefined;
          throw error;
        }
      })
    ).filter((each) => each !== undefined);
    if (found.length === 0) {
      throw new DomainError('not_found', 'customer not found', { reason: 'account_missing' });
    }
    const products = found
      .flatMap((each) => each.products)
      .sort((a, b) => Number(a.refusal !== null) - Number(b.refusal !== null));
    return {
      accountId: input.accountId,
      entityIds: found.flatMap((each) => each.entityIds),
      products: products.slice(0, CUSTOMER_PRODUCT_LIMIT),
      more: products.length > CUSTOMER_PRODUCT_LIMIT || found.some((each) => each.more),
    };
  });
}

/** The hubs a claim's products leave and come back to, by name. */
export async function readCompanyHubs(rawInput: unknown): Promise<ActionResult<HubNamesDto>> {
  return read('readCompanyHubs', rawInput, (who, within) => {
    parseInput(ReadClaimChoicesInput, rawInput);
    return executeQuery(who, within, (ctx) => listHubNames(ctx), { name: 'readCompanyHubs' });
  });
}

/** A hub's bins and the vendors come in pages; no one has this many times a page. */
const PAGES_MOST = 20;

/** The bins of the hub that was chosen, every page of them. */
export async function readClaimBins(rawInput: unknown): Promise<ActionResult<ClaimBinsDto>> {
  return read('readClaimBins', rawInput, (who, within) => {
    const { hubId } = parseInput(ReadClaimBinsInput, rawInput);
    return executeQuery(
      who,
      within,
      async (ctx) => {
        const bins: ClaimBinsDto['bins'] = [];
        let cursor: string | null | undefined;
        for (let page = 0; page < PAGES_MOST && cursor !== null; page += 1) {
          const answer = await getHub(ctx, { hubId, limit: 100, cursor });
          bins.push(
            ...answer.bins
              .filter((bin) => bin.kind !== 'transit')
              .map(({ id, code, kind }) => ({ id, code, kind })),
          );
          cursor = answer.nextCursor;
        }
        return { bins };
      },
      { name: 'readClaimBins' },
    );
  });
}

/** The vendors a faulty product may go to, every one that is in use. */
export async function readClaimVendors(rawInput: unknown): Promise<ActionResult<ClaimVendorsDto>> {
  return read('readClaimVendors', rawInput, (who, within) => {
    parseInput(ReadClaimChoicesInput, rawInput);
    return executeQuery(
      who,
      within,
      async (ctx) => {
        const vendors: ClaimVendorsDto['vendors'] = [];
        let cursor: string | null | undefined;
        for (let page = 0; page < PAGES_MOST && cursor !== null; page += 1) {
          const answer = await listVendors(ctx, { limit: 200, cursor });
          vendors.push(...answer.items.map(({ id, name }) => ({ id, name })));
          cursor = answer.nextCursor;
        }
        return { vendors };
      },
      { name: 'readClaimVendors' },
    );
  });
}

/** Where one item stands in the company's bins, for the bin a returned one goes back to. */
export async function readReturnedItemBins(
  rawInput: unknown,
): Promise<ActionResult<StockBalancePageDto>> {
  return read('readReturnedItemBins', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => listStockBalances(ctx, rawInput), {
      name: 'readReturnedItemBins',
    }),
  );
}

/** What is recorded of one claim, and the delivery its product came with. */
export async function readClaimLog(rawInput: unknown): Promise<ActionResult<ClaimLogDto>> {
  return read('readClaimLog', rawInput, (who, within) =>
    executeQuery(who, within, (ctx) => readClaimLogQuery(ctx, rawInput), { name: 'readClaimLog' }),
  );
}
