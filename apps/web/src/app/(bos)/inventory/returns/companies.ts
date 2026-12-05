// Whose returns and leftover stock a person reads, and what they may do with a return, worked out
// on the server from their grants per company (docs/03-roadmap-appendix/phase3.md §9.1). Hiding a
// company or a button is a courtesy: every query and command checks again.

import { hasGrant, type PermissionGrant, type Principal } from '@shakti/contracts';

interface CompanyAccess {
  entityId: number;
  entityName: string;
  grants: readonly PermissionGrant[];
}

/** The companies whose returns and leftover stock the person reads (`inventory.stock.read`). */
export function stockCompanies(
  principal: Pick<Principal, 'entityIds'>,
  entities: readonly CompanyAccess[],
): Record<number, string> {
  return Object.fromEntries(
    entities
      .filter(
        (e) =>
          principal.entityIds.includes(e.entityId) &&
          hasGrant(e.grants, 'inventory.stock.read', 'entity'),
      )
      .map((e) => [e.entityId, e.entityName]),
  );
}

/** Which kinds of return these grants work: the ledger's grants beside the commands'. */
export function returnGrants(grants: readonly PermissionGrant[]): {
  customer: boolean;
  supplier: boolean;
} {
  return {
    customer:
      hasGrant(grants, 'inventory.stock.adjust', 'entity') &&
      hasGrant(grants, 'inventory.warranty.write', 'entity'),
    supplier:
      hasGrant(grants, 'procurement.grn.write', 'entity') &&
      hasGrant(grants, 'procurement.po.write', 'entity'),
  };
}
