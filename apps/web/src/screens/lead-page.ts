// A lead's own page (`/leads/[entityId]/[opportunityId]`): its address. Browser code, so only types
// come from the contracts.

import type { Route } from 'next';

/** The parts of a lead's page, in the order they stand; the address names the open one. */
export const LEAD_PAGE_TABS = ['size', 'calls', 'messages'] as const;
export type LeadPageTab = (typeof LEAD_PAGE_TABS)[number];

/** The address of a lead's page, at one of its tabs when it is given. Nothing else writes it. */
export function leadPageHref(entityId: number, opportunityId: string, tab?: LeadPageTab): Route {
  const query = tab === undefined ? '' : `?tab=${tab}`;
  return `/leads/${String(entityId)}/${opportunityId}${query}` as Route;
}

/**
 * The days after which a lead in Follow up later is called, and how long a lost one can be opened
 * again, for the sentences that name them. Browser code takes no value from the domain package;
 * `lead-page.test.ts` holds both equal to the workshop defaults.
 */
export const NURTURE_CALL_DAYS = [7, 30, 90] as const;
export const REOPEN_DAYS = 30;
