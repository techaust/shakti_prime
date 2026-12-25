import { hasGrant, type PermissionGrant, type RoleKey, type StaffRoleKey } from '@shakti/contracts';
import type {
  StaffMenu,
  StaffMenuEntry,
  StaffScreen,
  StaffSettingsGroup,
} from '../components/shell/staff-menu';
import {
  FLAT_MENU_ENTRIES,
  HOME,
  MENU_AREAS,
  MY_WORK,
  PHONE_BAR_PINS,
  PINS,
  REPORTS,
  SETTINGS,
  SETTINGS_GROUPS,
  type MenuEntry,
  type MenuEntryKey,
} from '../menu';
import type { KeptMessages } from '../i18n/client-messages';
import { NAV_ITEMS, type NavItem } from '../nav';
import { sectionEntities } from './home';
import type { HomeReach } from './home-waiting';
import { PALETTE_ACTIONS, type PaletteAction, type SearchReach } from './palette';

// What the principal's grants open in the shell: the menu's screens, the palette's actions and
// its search. Decided on the server, where the layout builds what the shell draws (`shellNav()`):
// the grant check loads the contracts, and with them Zod, which the browser does not need for this.

/**
 * The grants the menu, the tabs and the search box are drawn from. A person who reads only the
 * projects they are named on finds *Projects* there while they are named on one: until then its
 * page is empty for them. The page itself stays open by its address, under their own grants.
 */
export function menuGrants(
  grants: readonly PermissionGrant[],
  namedOnProject: boolean,
): readonly PermissionGrant[] {
  return namedOnProject || !readsOwnProjects(grants)
    ? grants
    : grants.filter((g) => g.key !== 'projects.read');
}

/** Whether the person reads the projects they are named on and no other. */
export function readsOwnProjects(grants: readonly PermissionGrant[]): boolean {
  return hasGrant(grants, 'projects.read', 'own') && !hasGrant(grants, 'projects.read', 'entity');
}

/** The screens these grants open, in menu order. */
export function visibleNav(grants: readonly PermissionGrant[]): NavItem[] {
  return NAV_ITEMS.filter(
    (item) =>
      holdsAll(grants, item.requires) &&
      (item.anyOf === undefined || item.anyOf.some((g) => hasGrant(grants, g.key, g.scope))),
  );
}

function holdsAll(grants: readonly PermissionGrant[], needed: readonly PermissionGrant[]): boolean {
  return needed.every((g) => hasGrant(grants, g.key, g.scope));
}

/** The screens of these ids that the grants open, in the order the ids are given. */
function openScreens(open: readonly NavItem[], ids: readonly string[]): StaffScreen[] {
  return ids.flatMap((id) => {
    const item = open.find((i) => i.id === id);
    return item === undefined ? [] : [{ id, href: item.href, label: item.label }];
  });
}

/** An entry as these grants open it; undefined when they open none of its screens. */
function staffEntry(
  grants: readonly PermissionGrant[],
  open: readonly NavItem[],
  entry: Omit<MenuEntry, 'icon'>,
): StaffMenuEntry | undefined {
  if (!holdsAll(grants, entry.also ?? [])) return undefined;
  const screens = openScreens(open, entry.screens).map((screen) =>
    entry.href === undefined ? screen : { ...screen, href: entry.href },
  );
  const [first] = screens;
  if (first === undefined) return undefined;
  return {
    key: entry.key,
    href: first.href,
    screens,
    at: [...screens.map((screen) => screen.href), ...(entry.under ?? [])],
  };
}

/**
 * The menu these grants open: Home, the pinned screens, the areas and Reports, then the settings
 * and the person's own work. With few entries there are no areas: the pins come first and the
 * other entries follow, all in one list. A role's key only orders the pins; every line stands on a
 * grant, so a customised role gets what its own grants open.
 */
export function staffMenu(grants: readonly PermissionGrant[], roleKey: RoleKey): StaffMenu {
  const open = visibleNav(grants);
  const areas = MENU_AREAS.flatMap(({ key, entries }) => {
    const shown = entries.flatMap((entry) => staffEntry(grants, open, entry) ?? []);
    return shown.length === 0 ? [] : [{ key, entries: shown }];
  });
  const entries = areas.flatMap((area) => area.entries);
  const wanted: readonly MenuEntryKey[] = roleKey in PINS ? PINS[roleKey as keyof typeof PINS] : [];
  const pins = wanted.flatMap((key) => entries.find((entry) => entry.key === key) ?? []);
  const flat = entries.length <= FLAT_MENU_ENTRIES;
  const settings = staffSettings(grants).flatMap((group) => group.lines);
  return {
    // Home asks for no grant, so everyone signed in has it.
    home: staffEntry(grants, open, HOME) ?? { key: 'home', href: '/home', screens: [], at: [] },
    lines: flat ? [...pins, ...entries.filter((entry) => !pins.includes(entry))] : pins,
    areas: flat ? [] : areas,
    bar: pins.slice(0, PHONE_BAR_PINS),
    reports: staffEntry(grants, open, REPORTS),
    settings:
      settings.length === 0
        ? undefined
        : {
            key: SETTINGS.key,
            href: SETTINGS.href,
            screens: [],
            at: settings.flatMap((line) => line.screens.map((screen) => screen.href)),
          },
    myWork: staffEntry(grants, open, MY_WORK),
  };
}

/** The settings these grants open, group by group; a group with no line is left out. */
export function staffSettings(grants: readonly PermissionGrant[]): StaffSettingsGroup[] {
  const open = visibleNav(grants);
  return SETTINGS_GROUPS.flatMap(({ key, lines }) => {
    const shown = lines.flatMap((line) => {
      const screens = openScreens(open, line.screens);
      const [first] = screens;
      return first === undefined ? [] : [{ key: line.key, href: first.href, screens }];
    });
    return shown.length === 0 ? [] : [{ key, lines: shown }];
  });
}

/**
 * The names a person's own menu, tabs and search box can show, for the messages every staff page
 * sends (WEB-1): a tele-caller's page carries the names of their eighteen screens, not of ninety,
 * and nobody's page names a screen they may not open. What is told of any screen by its name (the
 * Activity log, feedback) gets the name from the server.
 */
export function menuWords(grants: readonly PermissionGrant[], menu: StaffMenu): KeptMessages {
  const entries = [
    menu.home,
    ...menu.lines,
    ...menu.areas.flatMap((area) => area.entries),
    menu.reports,
    menu.settings,
    menu.myWork,
  ].flatMap((entry) => entry?.key ?? []);
  return {
    nav: visibleNav(grants).map((item) => item.label),
    'shell.menu': entries,
    'shell.menuAreas': menu.areas.map((area) => area.key),
    'shell.phoneBar': [menu.home.key, ...menu.bar.map((entry) => entry.key), 'menu'],
  };
}

/** The actions these grants allow, in palette order. */
export function visibleActions(grants: readonly PermissionGrant[]): PaletteAction[] {
  return PALETTE_ACTIONS.filter((a) => a.requires.every((g) => hasGrant(grants, g.key, g.scope)));
}

/**
 * What these grants find in the palette's search besides pages (`searchRecords()`): customers and
 * dealers with whatever else the person reads; quotes, projects, vendors, stock records, staff or team
 * members only; or nothing, for a role whose work is on none of them.
 */
export function searchReach(grants: readonly PermissionGrant[]): SearchReach {
  if (hasGrant(grants, 'crm.account.read', 'own')) return 'customers';
  return hasGrant(grants, 'crm.lead.read', 'own') ||
    hasGrant(grants, 'projects.read', 'own') ||
    hasGrant(grants, 'inventory.stock.read', 'own') ||
    hasGrant(grants, 'hr.leave.approve', 'team') ||
    hasGrant(grants, 'admin.users.write', 'all')
    ? 'records'
    : 'pages';
}

/**
 * What a person may open and do from Home, company by company. A page asks for the grants held in
 * every company viewed (`held`, the principal's own; `screenAccess()`), each at the narrowest scope
 * of them, and its reads go by these too. So a screen opens for a company's records only where the
 * person holds there no more than they hold everywhere: a General Manager who is a tele-caller in
 * another company would else be led to pages that answer "not found" until they choose one company.
 */
export function homeReach(
  entities: readonly {
    entityId: number;
    roleKey: StaffRoleKey;
    grants: readonly PermissionGrant[];
  }[],
  viewed: readonly number[],
  me: string,
  held: readonly PermissionGrant[],
): HomeReach {
  const own = new Map(entities.map((e) => [e.entityId, e.grants]));
  const screens = new Map(entities.map((e) => [e.entityId, visibleNav(e.grants)]));
  const everywhere = new Set(visibleNav(held).map((item) => item.id));
  const answers = (screen: string) => everywhere.has(screen);
  const opens: HomeReach['opens'] = (entityId, screen, reads = []) => {
    const item = screens.get(entityId)?.find((i) => i.id === screen);
    if (item === undefined || !answers(screen)) return false;
    const asked = new Set(
      [...item.requires, ...(item.anyOf ?? [])].map((g) => g.key).concat(reads),
    );
    return (own.get(entityId) ?? []).every(
      // "All" is every company's, and of one company's records that is all of the company's.
      (g) => !asked.has(g.key) || hasGrant(held, g.key, g.scope === 'all' ? 'entity' : g.scope),
    );
  };
  return {
    me,
    viewed,
    answers,
    opens,
    page: (section, screen) => {
      const of = sectionEntities(entities, section);
      return of.length > 0 && of.every((id) => opens(id, screen));
    },
    oneAtATime:
      viewed.length > 1 &&
      viewed.some((id) => (screens.get(id) ?? []).some((item) => !opens(id, item.id))),
    may: (entityId, [key, scope]) => hasGrant(own.get(entityId) ?? [], key, scope),
  };
}
