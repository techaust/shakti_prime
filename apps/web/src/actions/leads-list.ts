'use server';

import {
  CountBoardKindsInput,
  CountLeadViewsInput,
  hasGrant,
  ListLeadRowsInput,
  type BoardKindsDto,
  type LeadRowsPageDto,
  type LeadViewCountsDto,
} from '@shakti/contracts';
import {
  countBoardKindsAcross,
  countLeadViewsAcross,
  executeQuery,
  listLeadAssignees,
  listLeadRowsAcross,
} from '@shakti/domain';
import { toResult, type ActionResult } from './result';
import { companyRead, parseInput, requestMeta, signedIn, testNow } from './support';

/**
 * The leads list and the views of its board (docs/06-api.md §4). Each is read company by company
 * for a team lead of several, so a view holds what the lists of their companies hold.
 */

/** One view of the leads list, 25 at a time. */
export async function listLeadRows(rawInput: unknown): Promise<ActionResult<LeadRowsPageDto>> {
  return toResult('listLeadRows', async () => {
    const principal = await signedIn();
    const input = parseInput(ListLeadRowsInput, rawInput);
    const { requestId } = await requestMeta();
    const now = await testNow();
    return listLeadRowsAcross(
      principal,
      companyRead(principal, requestId, 'listLeadRows'),
      input,
      now,
    );
  });
}

/** The views the reader is offered, each with how many leads it holds under the filters. */
export async function countLeadViews(rawInput: unknown): Promise<ActionResult<LeadViewCountsDto>> {
  return toResult('countLeadViews', async () => {
    const principal = await signedIn();
    const input = parseInput(CountLeadViewsInput, rawInput);
    const { requestId } = await requestMeta();
    const now = await testNow();
    return countLeadViewsAcross(
      principal,
      companyRead(principal, requestId, 'countLeadViews'),
      input,
      now,
    );
  });
}

/** The kinds of work of the board, each with how many leads it holds under the filters. */
export async function countBoardKinds(rawInput: unknown): Promise<ActionResult<BoardKindsDto>> {
  return toResult('countBoardKinds', async () => {
    const principal = await signedIn();
    const input = parseInput(CountBoardKindsInput, rawInput);
    const { requestId } = await requestMeta();
    return countBoardKindsAcross(
      principal,
      companyRead(principal, requestId, 'countBoardKinds'),
      input,
    );
  });
}

/**
 * The people leads can be with, to choose one in a filter: those a lead of any company being viewed
 * can be given to, by name. Empty for a reader who gives no leads out, who is offered no such filter.
 */
export async function listLeadHolders(): Promise<ActionResult<{ id: string; name: string }[]>> {
  return toResult('listLeadHolders', async () => {
    const principal = await signedIn();
    if (!hasGrant(principal.permissions, 'crm.lead.assign', 'team')) return [];
    const { requestId } = await requestMeta();
    const people = new Map<string, string>();
    for (const entityId of principal.entityIds) {
      const there = await executeQuery(
        principal,
        { entityIds: [entityId], requestId },
        (ctx) => listLeadAssignees(ctx, { entityId }),
        { name: 'listLeadHolders' },
      );
      for (const person of there) people.set(person.id, person.name);
    }
    return [...people]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'en-IN'));
  });
}
