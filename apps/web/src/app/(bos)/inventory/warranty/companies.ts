// What a person does with a company's warranty claims, worked out on the server from their grants
// there (docs/03-roadmap-appendix/phase3.md §7.5). Hiding a button is a courtesy: every command
// checks again.

import { hasGrant, type PermissionGrant } from '@shakti/contracts';
import type { ClaimRights } from '../../../../screens/warranty';

export function claimRights(grants: readonly PermissionGrant[]): ClaimRights {
  return {
    works: hasGrant(grants, 'inventory.warranty.write', 'entity'),
    sends: hasGrant(grants, 'procurement.po.write', 'entity'),
    settles: hasGrant(grants, 'procurement.grn.write', 'entity'),
  };
}
