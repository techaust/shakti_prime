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
  /** The first pins, which stand beside Home in the bar at a phone's foot. */
  bar: readonly StaffMenuEntry[];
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

/** A line of the settings as the shell draws it beside a setting, with its name in words. */
export type ShellSettingsLine = StaffSettingsLine & { name: string };

/**
 * The settings the person may open, with their names: the words are the settings page's own
 * (`settingsList`), which the browser does not hold, so the layout reads them for the shell.
 */
export type ShellSettings = readonly {
  key: SettingsGroupKey;
  name: string;
  lines: readonly ShellSettingsLine[];
}[];

/**
 * The line of the menu a page belongs to, by the longest address that holds it: `/leads/board` is
 * Leads, `/hr/attendance/team` is Attendance and not My work. A page that is a person's own and
 * also what they decide (`/hr/leave`) marks the area's entry. Undefined for a page of the top bar
 * and for a person's own settings.
 */
export function markedEntry(pathname: string, menu: StaffMenu): MenuEntryKey | undefined {
  let best: { key: MenuEntryKey; length: number } | undefined;
  for (const entry of entriesOf(menu)) {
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

/** Every entry of the menu, from top to foot; one that is pinned comes twice. */
function entriesOf(menu: StaffMenu): StaffMenuEntry[] {
  return [
    menu.home,
    ...menu.lines,
    ...menu.areas.flatMap((area) => area.entries),
    menu.reports,
    menu.settings,
    menu.myWork,
  ].filter((entry) => entry !== undefined);
}

/**
 * The area to open for the marked entry when the menu is first drawn: the one that holds it,
 * unless the entry is pinned, and so in sight already.
 */
export function areaToOpen(marked: MenuEntryKey | undefined, menu: StaffMenu) {
  if (menu.lines.some((entry) => entry.key === marked)) return undefined;
  return menu.areas.find((area) => area.entries.some((entry) => entry.key === marked))?.key;
}

/** The line of the settings a page belongs to, with the pages below it. */
export function settingsLineAt(
  pathname: string,
  settings: ShellSettings,
): ShellSettingsLine | undefined {
  let best: { line: ShellSettingsLine; length: number } | undefined;
  for (const line of settings.flatMap((group) => group.lines)) {
    for (const { href } of line.screens) {
      const holds = pathname === href || pathname.startsWith(`${href}/`);
      if (holds && href.length > (best?.length ?? 0)) best = { line, length: href.length };
    }
  }
  return best?.line;
}

/**
 * The screens beside the open one, as tabs of its header: the two or more a person may open of the
 * entry, or of the settings' line, that holds this very address. A page below one of them draws
 * none, and neither does an entry whose screens share one address (Buying's, which have tabs of
 * their own).
 */
export function tabsAt(
  pathname: string,
  menu: StaffMenu,
  settings: ShellSettings,
):
  | { of: MenuEntryKey; name?: undefined; screens: readonly StaffScreen[] }
  | { of?: undefined; name: string; screens: readonly StaffScreen[] }
  | undefined {
  const holds = ({ screens }: { screens: readonly StaffScreen[] }) =>
    screens.length > 1 && screens.some((screen) => screen.href === pathname);
  const entry = entriesOf(menu).find(holds);
  if (entry !== undefined) return { of: entry.key, screens: entry.screens };
  const line = settings.flatMap((group) => group.lines).find(holds);
  return line === undefined ? undefined : { name: line.name, screens: line.screens };
}
