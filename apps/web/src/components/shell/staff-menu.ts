import type { Route } from 'next';
import type { MenuAreaKey, MenuEntryKey, SettingsGroupKey, SettingsLineKey } from '../../menu';
import type { NavLabelKey } from '../../nav';

// A person's menu as the server hands it to the shell (`staffMenu()`), and which of its lines the
// open page belongs to. Types only from the tables, so neither reaches the browser.

/** One screen of an entry: a tab of the page's header where the entry holds two or more. */
export interface StaffScreen {
  id: string;
  href: Route;
  label: NavLabelKey;
}

/** One line of a person's menu, with only what their grants open. */
export interface StaffMenuEntry {
  key: MenuEntryKey;
  /** Where the line leads: the first of its screens the person may open. */
  href: Route;
  /** Its screens, in tab order. */
  screens: readonly StaffScreen[];
  /** The addresses whose pages belong to it, each with the pages below. */
  at: readonly Route[];
}

export interface StaffMenuArea {
  key: MenuAreaKey;
  entries: readonly StaffMenuEntry[];
}

/** A person's whole menu, from top to foot. */
export interface StaffMenu {
  home: StaffMenuEntry;
  /** The lines under Home: the pins, or every entry of a menu short enough to have no areas. */
  lines: readonly StaffMenuEntry[];
  /** The areas; none in a short menu. */
  areas: readonly StaffMenuArea[];
  reports?: StaffMenuEntry | undefined;
  settings?: StaffMenuEntry | undefined;
  /** The person's own screens, opened from the person's menu. */
  myWork?: StaffMenuEntry | undefined;
}

export interface StaffSettingsLine {
  key: SettingsLineKey;
  /** The first of its screens the person may open. */
  href: Route;
  screens: readonly StaffScreen[];
}

export interface StaffSettingsGroup {
  key: SettingsGroupKey;
  lines: readonly StaffSettingsLine[];
}

/**
 * The line of the menu a page belongs to, by the longest address that holds it: `/leads/board` is
 * Leads, `/hr/attendance/team` is Attendance and not My work. A page that is a person's own and
 * also what they decide (`/hr/leave`) marks the area's entry. Undefined for a page of the top bar
 * and for a person's own settings.
 */
export function markedEntry(pathname: string, menu: StaffMenu): MenuEntryKey | undefined {
  const entries = [
    menu.home,
    ...menu.lines,
    ...menu.areas.flatMap((area) => area.entries),
    menu.reports,
    menu.settings,
    menu.myWork,
  ];
  let best: { key: MenuEntryKey; length: number } | undefined;
  for (const entry of entries) {
    if (entry === undefined) continue;
    const length = heldBy(pathname, entry);
    if (length > (best?.length ?? 0)) best = { key: entry.key, length };
  }
  return best?.key;
}

/**
 * How long the entry's address is that holds the page; 0 when none does. The settings' own address
 * holds its list alone, since `/settings/profile` is no setting of the company.
 */
function heldBy(pathname: string, entry: StaffMenuEntry): number {
  const holding = entry.at.filter((at) => pathname === at || pathname.startsWith(`${at}/`));
  if (pathname === entry.href) holding.push(entry.href);
  return Math.max(0, ...holding.map((at) => at.length));
}
