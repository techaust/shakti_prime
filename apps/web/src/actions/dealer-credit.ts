'use server';

import type { DealerStandingDto, DealerStandingPageDto } from '@shakti/contracts';
import {
  executeQuery,
  listDealerStandings as listDealerStandingsQuery,
  readDealerStanding as readDealerStandingQuery,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { requestMeta, signedIn } from './support';

/** Dealer credit: the dealers of one view with how each stands, a page at a time. */
export async function listDealerStandings(
  rawInput: unknown,
): Promise<ActionResult<DealerStandingPageDto>> {
  return toResult('listDealerStandings', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (context) => listDealerStandingsQuery(context, rawInput),
      { name: 'listDealerStandings' },
    );
  });
}

/** One dealer in one company: how they stand, and the orders that wait on it. */
export async function readDealerStanding(
  rawInput: unknown,
): Promise<ActionResult<DealerStandingDto>> {
  return toResult('readDealerStanding', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (context) => readDealerStandingQuery(context, rawInput),
      { name: 'readDealerStanding' },
    );
  });
}
