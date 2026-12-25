// The addresses of Converting, apart from what its screen works with, which has no use for them.
import type { Route } from 'next';

/** The page as the address opens it: a team lead's own leads, their team first without it. */
export const MY_LEADS_HREF = '/converting?view=mine' as Route;

/** The page of one converter's board, for a team lead looking at a person of their team. */
export function converterHref(ownerId: string, entityId: number): Route {
  return `/converting?owner=${ownerId}&company=${String(entityId)}` as Route;
}
