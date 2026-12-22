import type { PermissionGrant } from '@shakti/contracts';
import { visibleNav } from '../../screens/menu-access';
import type { ShellNavEntry } from './nav-entry';

/**
 * The menu entries these grants open, in menu order, as the `(bos)` layout hands them to the
 * shell: built on the server from `visibleNav()`, without their grants or icons. The shell draws
 * each icon from the menu's sprite by the entry's id (`MenuIcon`, `menuIconsHref()`), so neither
 * the menu's table nor an icon's drawing reaches the browser's JavaScript or the page's HTML.
 */
export function shellNav(grants: readonly PermissionGrant[]): ShellNavEntry[] {
  return visibleNav(grants).map(({ id, href, group, label }) => ({ id, href, group, label }));
}
