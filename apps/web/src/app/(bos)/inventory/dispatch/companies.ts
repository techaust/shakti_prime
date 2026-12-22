// Whose dispatches a person reads, worked out on the server from their grants per company
// (docs/03-roadmap-appendix/phase3.md §8.1). Hiding a company is a courtesy: every query checks
// again, and row security decides the rows.

import { hasGrant, type PermissionGrant, type Principal } from '@shakti/contracts';

interface CompanyAccess {
  entityId: number;
  entityName: string;
  grants: readonly PermissionGrant[];
}

/** Whether these grants read a company's dispatches: its stock readers and its dispatchers. */
export function readsDispatches(grants: readonly PermissionGrant[]): boolean {
  return (
    hasGrant(grants, 'inventory.stock.read', 'entity') ||
    hasGrant(grants, 'inventory.dispatch.write', 'entity')
  );
}

/** The companies whose dispatches the person reads, by id, from what the shell knows. */
export function dispatchCompanies(
  principal: Pick<Principal, 'entityIds'>,
  entities: readonly CompanyAccess[],
): Record<number, string> {
  return Object.fromEntries(
    entities
      .filter((e) => principal.entityIds.includes(e.entityId) && readsDispatches(e.grants))
      .map((e) => [e.entityId, e.entityName]),
  );
}
