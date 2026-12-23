import type { Route } from 'next';
import type { NavLabelKey } from '../../nav';

// The screens as the client shell receives them, for the search box. This module imports no icon
// and no part of the screens' table (`nav.ts` only for its types), so the shell's JavaScript does
// not grow with the table: the server picks the screens a person may open (`shellNav()`), and the
// shell draws their icons from the menu's sprite by id (`MenuIcon`).

/**
 * One screen as the shell knows it: its id (which also names its icon in the sprite), address and
 * name from `nav.ts`, without its grants.
 */
export interface ShellNavEntry {
  id: string;
  href: Route;
  label: NavLabelKey;
}

/** The screen a path belongs to: the longest matching `href`, so `/leads/new` is not Leads. */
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
