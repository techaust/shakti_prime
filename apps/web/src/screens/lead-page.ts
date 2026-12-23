// A lead's own page (`/leads/[entityId]/[opportunityId]`): its address. Browser code, so only types
// come from the contracts.

import type { Route } from 'next';

/** The parts of a lead's page, in the order they stand; the address names the open one. */
export const LEAD_PAGE_TABS = ['size', 'calls', 'messages'] as const;
export type LeadPageTab = (typeof LEAD_PAGE_TABS)[number];

/** The address of a lead's page, at one of its tabs when it is given. Nothing else writes it. */
export function leadPageHref(entityId: number, opportunityId: string, tab?: LeadPageTab): Route {
  const page = `/leads/${String(entityId)}/${opportunityId}`;
  return (tab === undefined ? page : `${page}?tab=${tab}`) as Route;
}
