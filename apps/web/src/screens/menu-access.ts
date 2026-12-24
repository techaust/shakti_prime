import { hasGrant, type PermissionGrant } from '@shakti/contracts';
import { NAV_ITEMS, type NavItem } from '../nav';
import { PALETTE_ACTIONS, type PaletteAction, type SearchReach } from './palette';

// What the principal's grants open in the shell: the menu's screens, the palette's actions and
// its search. Decided on the server, where the layout builds what the shell draws (`shellNav()`):
// the grant check loads the contracts, and with them Zod, which the browser does not need for this.

/** The screens these grants open, in menu order. */
export function visibleNav(grants: readonly PermissionGrant[]): NavItem[] {
  return NAV_ITEMS.filter(
    (item) =>
      item.requires.every((g) => hasGrant(grants, g.key, g.scope)) &&
      (item.anyOf === undefined || item.anyOf.some((g) => hasGrant(grants, g.key, g.scope))),
  );
}

/** The actions these grants allow, in palette order. */
export function visibleActions(grants: readonly PermissionGrant[]): PaletteAction[] {
  return PALETTE_ACTIONS.filter((a) => a.requires.every((g) => hasGrant(grants, g.key, g.scope)));
}

/**
 * What these grants find in the palette's search besides pages (`searchRecords()`): customers and
 * dealers with whatever else the person reads; quotes, projects, vendors, stock records or team
 * members only; or nothing, for a role whose work is on none of them.
 */
export function searchReach(grants: readonly PermissionGrant[]): SearchReach {
  if (hasGrant(grants, 'crm.account.read', 'own')) return 'customers';
  return hasGrant(grants, 'crm.lead.read', 'own') ||
    hasGrant(grants, 'projects.read', 'own') ||
    hasGrant(grants, 'inventory.stock.read', 'own') ||
    hasGrant(grants, 'admin.users.write', 'all')
    ? 'records'
    : 'pages';
}
