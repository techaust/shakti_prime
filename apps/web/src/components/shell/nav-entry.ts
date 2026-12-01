import type { Route } from 'next';
import type { ReactNode } from 'react';
import type { NavGroup, NavLabelKey } from '../../nav';

// The menu as the client shell receives it. This module imports no icon and no part of the
// menu's table (`nav.ts` only for its types), so the shell's JavaScript does not grow with the
// menu: the server picks the entries a person may open and draws their icons (`shellNav()`).

/**
 * One menu entry as the shell draws it: the screen's id, address, section and name from
 * `nav.ts`, without its grants, and its icon already drawn by the server.
 */
export interface ShellNavEntry {
  id: string;
  href: Route;
  group: NavGroup;
  label: NavLabelKey;
  icon: ReactNode;
}

/** The menu item a path belongs to: the longest matching `href`, so `/leads/new` is not Leads. */
export function activeNavId(
  pathname: string,
  items: readonly Pick<ShellNavEntry, 'id' | 'href'>[],
): string | undefined {
  let best: Pick<ShellNavEntry, 'id' | 'href'> | undefined;
  for (const item of items) {
    const matches = pathname === item.href || pathname.startsWith(`${item.href}/`);
    if (matches && (best === undefined || item.href.length > best.href.length)) best = item;
  }
  return best?.id;
}
