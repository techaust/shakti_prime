// By itself, so that a customer's page carries none of the claims' other rules.
import type { Route } from 'next';
import type { ClaimAct } from './warranty';

/** One claim's page, with the question of a step open when `act` names one. */
export function warrantyClaimHref(entityId: number, claimId: string, act?: ClaimAct): Route {
  const ask = act === undefined ? '' : `&act=${act}`;
  return `/inventory/warranty/${claimId}?company=${String(entityId)}${ask}` as Route;
}
