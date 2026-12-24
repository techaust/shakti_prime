import type { PermissionGrant } from '@shakti/contracts';
import { visibleNav } from '../../screens/menu-access';
import type { ShellNavEntry } from './nav-entry';

/**
 * The screens these grants open, in the table's order, as the `(bos)` layout hands them to the
 * shell for its search box: built on the server from `visibleNav()`, without their grants or icons. The shell draws
 * each icon from the menu's sprite by the entry's id (`MenuIcon`, `menuIconsHref()`), so neither
 * the table nor an icon's drawing reaches the browser's JavaScript or the page's HTML.
 */
export function shellNav(grants: readonly PermissionGrant[]): ShellNavEntry[] {
  return visibleNav(grants).map(({ id, href, label }) => ({ id, href, label }));
}
