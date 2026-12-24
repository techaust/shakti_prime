// Whose returns and leftover stock a person reads, and what they may do with a return, worked out
// on the server from their grants per company (docs/03-roadmap-appendix/phase3.md §9.1). Hiding a
// company or a button is a courtesy: every query and command checks again.

import {
  hasGrant,
  type PermissionGrant,
  type PermissionKey,
  type Principal,
} from '@shakti/contracts';
import type { SourcePurpose } from '../../../../components/returns/source-finder';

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

/** The right each needs in the company of what it starts from. */
const SOURCE_RIGHT = {
  customer: 'inventory.stock.adjust',
  supplier: 'procurement.grn.write',
  leftovers: 'inventory.stock.adjust',
} as const satisfies Record<SourcePurpose, PermissionKey>;

/** The companies where the person may start a return or log leftovers, by id. */
export function sourceCompanies(
  purpose: SourcePurpose,
  principal: Pick<Principal, 'entityIds'>,
  entities: readonly CompanyAccess[],
): Record<number, string> {
  const right = SOURCE_RIGHT[purpose];
  const may = entities.filter((e) => hasGrant(e.grants, right, 'entity'));
  return stockCompanies(principal, may);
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

/**
 * The company a list stands on: the one the address names; else every company of the top bar while
 * the person reads each of them, since a list over several takes the right in each, and else the
 * first they read.
 */
export function listedCompany(
  asked: number | undefined,
  read: readonly number[],
  viewed: readonly number[],
): number | undefined {
  return asked ?? (read.length === 1 || read.length < viewed.length ? read[0] : undefined);
}
