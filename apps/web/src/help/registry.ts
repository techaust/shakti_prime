// The help registry (HP1, docs/03-roadmap-appendix/phase7.md §4): which help a path shows, and
// which one-page guide a role downloads. Every screen of the menu (`nav.ts`) has its own help file,
// `apps/web/help/<menu id>.md`, and a screen outside the menu shows `general.md`; the guides are
// `apps/web/help/guides/<guide>.md`. A test fails when a menu screen has no file. Browser code:
// types only from the contracts.
import type { StaffRoleKey } from '@shakti/contracts';
import type { Route } from 'next';
import { activeNavId, NAV_ITEMS } from '../nav';

/** The help of a screen outside the menu (a record's own page under no menu item, the profile). */
export const GENERAL_HELP = 'general';

/** The screens with a help file: every menu item's id, and the general help. */
export const HELP_SCREENS: readonly string[] = [...NAV_ITEMS.map((i) => i.id), GENERAL_HELP];

export function isHelpScreen(screen: string): boolean {
  return HELP_SCREENS.includes(screen);
}

/** The help a path shows: its menu item's (the longest matching one), or the general help. */
export function helpScreenOf(pathname: string): string {
  return activeNavId(pathname, NAV_ITEMS) ?? GENERAL_HELP;
}

/** The menu item a help screen is, for its name and link; undefined for the general help. */
export function helpNavItem(screen: string) {
  return NAV_ITEMS.find((i) => i.id === screen);
}

/** The screen a help screen opens; Home for the general help. */
export function helpScreenHref(screen: string): Route {
  return helpNavItem(screen)?.href ?? '/home';
}

/** The screen of the menu a help file's link names; undefined for any other target. */
export function helpRoute(href: string): Route | undefined {
  return NAV_ITEMS.find((i) => i.href === href)?.href;
}

/** Whether a help file may link to `href`: only a screen of the menu. */
export function isHelpRoute(href: string): boolean {
  return helpRoute(href) !== undefined;
}

/** The one-page guides, one per kind of work (BLUEPRINT §15). */
export const GUIDES = [
  'tele-caller',
  'sales',
  'store',
  'accounts',
  'project',
  'general-manager',
  'executive',
] as const;
export type Guide = (typeof GUIDES)[number];

/**
 * The guide each staff role downloads. HR Admin has none: the guides are the seven of BLUEPRINT
 * §15's training plan, and HR's screens have their own help.
 */
export const ROLE_GUIDES: Record<StaffRoleKey, Guide | undefined> = {
  executive: 'executive',
  general_manager: 'general-manager',
  sales_team_lead: 'sales',
  tele_caller_cc: 'tele-caller',
  tele_caller_lc: 'sales',
  store_manager: 'store',
  inventory_manager: 'store',
  project_manager: 'project',
  field_engineer: 'project',
  accounts: 'accounts',
  hr_admin: undefined,
};

/** The guide a role downloads; undefined for a role with none, an agent or the platform. */
export function guideFor(roleKey: string): Guide | undefined {
  return Object.hasOwn(ROLE_GUIDES, roleKey) ? ROLE_GUIDES[roleKey as StaffRoleKey] : undefined;
}
