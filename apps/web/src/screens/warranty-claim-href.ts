// By itself, so that a customer's page carries none of the claims' other rules.
import type { Route } from 'next';

/** One claim's sheet. */
export function warrantyClaimHref(entityId: number, claimId: string): Route {
  return `/inventory/warranty/${claimId}?company=${String(entityId)}` as Route;
}
