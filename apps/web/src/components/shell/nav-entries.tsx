import type { PermissionGrant } from '@shakti/contracts';
import { visibleNav } from '../../screens/menu-access';
import type { ShellNavEntry } from './nav-entry';

/**
 * The menu entries these grants open, in menu order, as the `(bos)` layout hands them to the
 * shell: built on the server from `visibleNav()`, with each icon drawn here, so neither the
 * menu's table nor an icon of its own reaches the browser's JavaScript.
 */
export function shellNav(grants: readonly PermissionGrant[]): ShellNavEntry[] {
  return visibleNav(grants).map(({ id, href, group, label, icon: Icon }) => ({
    id,
    href,
    group,
    label,
    icon: <Icon aria-hidden />,
  }));
}
