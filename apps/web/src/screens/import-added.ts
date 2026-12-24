import type {
  ImplementedImportKind,
  PermissionGrant,
  PermissionKey,
  Scope,
} from '@shakti/contracts';
import type { Route } from 'next';
import { navAnyOf, navRequires } from '../nav';

/**
 * Where the records a finished import added are seen (visual audit P29), with the menu screen whose
 * grants the page asks for. Every kind is here, so a kind added later says where it leads before it
 * compiles. A product of the installed base is seen on its customer's page; the PIN code list has
 * no screen of its own.
 */
const ADDED: Record<
  ImplementedImportKind,
  { screen: string; href: (entityId: number) => Route } | undefined
> = {
  leads: { screen: 'leads', href: () => '/leads' },
  accounts: { screen: 'customers', href: () => '/customers' },
  vendors: { screen: 'procurement', href: () => '/procurement/vendors' },
  opening_stock: {
    screen: 'inventory-stock',
    // The stock screen shows one company: the import's own.
    href: (entityId) => `/inventory/stock?company=${String(entityId)}` as Route,
  },
  installed_base: { screen: 'customers', href: () => '/customers' },
  items: { screen: 'catalogue', href: () => '/catalogue' },
  pin_codes: undefined,
};

/** The screen showing what an import of this kind added, for a person who may open it. */
export function addedScreen(
  kind: ImplementedImportKind,
  entityId: number,
  can: (key: PermissionKey, scope: Scope) => boolean,
): Route | undefined {
  const added = ADDED[kind];
  if (added === undefined) return undefined;
  const holds = (grant: PermissionGrant) => can(grant.key, grant.scope);
  const choice = navAnyOf(added.screen);
  return navRequires(added.screen).every(holds) && (choice.length === 0 || choice.some(holds))
    ? added.href(entityId)
    : undefined;
}
