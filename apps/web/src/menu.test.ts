import {
  PERMISSION_KEYS,
  STAFF_ROLE_KEYS,
  type PermissionGrant,
  type StaffRoleKey,
} from '@shakti/contracts';
import { grantsForRole } from '@shakti/db/testing';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../messages/en.json';
import { markedEntry, type StaffMenu } from './components/shell/staff-menu';
import {
  ACTION_SCREENS,
  FLAT_MENU_ENTRIES,
  HOME,
  MENU_AREAS,
  MY_WORK,
  PINS,
  REPORTS,
  SETTINGS_GROUPS,
  TOP_BAR_SCREENS,
  type MenuEntry,
  type MenuEntryKey,
  type SettingsLineKey,
} from './menu';
import { NAV_ITEMS, navAnyOf } from './nav';
import { staffMenu, staffSettings, visibleNav } from './screens/menu-access';

const LETTERS = {
  E: 'executive',
  G: 'general_manager',
  TL: 'sales_team_lead',
  CC: 'tele_caller_cc',
  LC: 'tele_caller_lc',
  SM: 'store_manager',
  IM: 'inventory_manager',
  PM: 'project_manager',
  FE: 'field_engineer',
  AC: 'accounts',
  HR: 'hr_admin',
} as const satisfies Record<string, StaffRoleKey>;
const roles = (letters: string) =>
  letters.split(' ').map((letter) => LETTERS[letter as keyof typeof LETTERS]);

const ENTRIES = MENU_AREAS.flatMap((area) => area.entries);
const menuOf = (role: StaffRoleKey) => staffMenu(grantsForRole(role), role);
const everyEntry = (menu: StaffMenu) =>
  menu.areas.length > 0 ? menu.areas.flatMap((area) => area.entries) : menu.lines;
/** Home, the lines under it, the areas and Reports, then the settings and the person. */
const lineCount = (menu: StaffMenu) =>
  1 +
  menu.lines.length +
  menu.areas.length +
  (menu.reports === undefined ? 0 : 1) +
  (menu.settings === undefined ? 0 : 1) +
  1;

/** Each entry and the roles it shows for, with the grants a role is given at first. */
const SHOWN: Record<(typeof MENU_AREAS)[number]['key'], [MenuEntryKey, string][]> = {
  sales: [
    ['leads', 'E G TL CC LC SM PM AC'],
    ['calling', 'E G TL CC LC SM'],
    ['converting', 'E G TL LC SM'],
    ['messages', 'E G TL CC LC SM'],
    ['customers', 'E G TL CC LC SM IM PM FE AC'],
    ['quotes', 'E G TL CC LC SM PM AC'],
    ['orders', 'E G TL CC LC SM IM PM FE AC'],
    ['pricesAndItems', 'E G TL CC LC SM IM PM AC'],
    ['targets', 'E G TL'],
  ],
  stock: [
    ['stock', 'E G SM IM PM AC'],
    ['dispatch', 'E G SM IM PM AC'],
    ['returnsAndLeftovers', 'E G SM IM PM AC'],
    ['stockCounts', 'E G SM IM PM AC'],
    ['warrantyClaims', 'E G SM IM PM AC'],
  ],
  buying: [
    ['purchaseOrders', 'E G SM IM PM AC'],
    ['vendors', 'E G SM IM PM AC'],
  ],
  projects: [
    ['projects', 'E G LC PM FE AC'],
    ['visitSchedule', 'E G PM'],
    ['papersAndApprovals', 'E G PM FE'],
  ],
  money: [
    ['paymentsDue', 'E G TL LC AC'],
    ['dealerCredit', 'E AC'],
    ['expenseClaims', 'E G TL PM AC'],
    ['tallyWork', 'E AC'],
    ['jobCosts', 'E AC'],
  ],
  people: [
    ['attendance', 'E G TL PM HR'],
    ['leaveToDecide', 'E G TL HR'],
    ['staff', 'E G TL PM HR'],
    ['incentives', 'E HR'],
    ['salarySheets', 'E AC HR'],
  ],
  knowledge: [
    ['ask', 'E G TL IM PM AC'],
    ['files', 'E G TL CC LC SM IM PM FE AC HR'],
    ['playbook', 'E G'],
  ],
};

/** Each role's entries in the areas, its pins, and how many lines its menu has. */
const SIZES: Record<StaffRoleKey, { entries: number; pins: MenuEntryKey[]; lines: number }> = {
  executive: { entries: 32, pins: ['orders', 'paymentsDue', 'leads'], lines: 14 },
  general_manager: { entries: 27, pins: ['leads', 'orders', 'visitSchedule'], lines: 14 },
  accounts: { entries: 21, pins: ['paymentsDue', 'expenseClaims', 'tallyWork'], lines: 14 },
  project_manager: {
    entries: 20,
    pins: ['visitSchedule', 'projects', 'papersAndApprovals'],
    lines: 13,
  },
  sales_team_lead: { entries: 16, pins: ['leads', 'calling', 'targets'], lines: 10 },
  store_manager: { entries: 16, pins: ['customers', 'converting', 'quotes', 'stock'], lines: 11 },
  inventory_manager: { entries: 12, pins: ['dispatch', 'stock', 'purchaseOrders'], lines: 10 },
  tele_caller_lc: { entries: 11, pins: ['converting', 'messages', 'quotes', 'orders'], lines: 10 },
  tele_caller_cc: { entries: 8, pins: ['calling', 'leads', 'messages', 'customers'], lines: 10 },
  hr_admin: { entries: 6, pins: ['attendance', 'leaveToDecide', 'staff'], lines: 10 },
  field_engineer: { entries: 5, pins: ['projects', 'customers'], lines: 7 },
};
const FLAT: readonly StaffRoleKey[] = ['tele_caller_cc', 'hr_admin', 'field_engineer'];

/** Each line of the settings and the roles it shows for. */
const SETTINGS_SHOWN: [SettingsLineKey, string][] = [
  ['companies', 'E'],
  ['pricesAndTax', 'E AC'],
  ['messageTemplates', 'E'],
  ['paymentTerms', 'E'],
  ['lenders', 'E'],
  ['pipelinesAndStages', 'E'],
  ['callResults', 'E'],
  ['leadSources', 'E'],
  ['referralPartners', 'E'],
  ['projectSteps', 'E'],
  ['checklists', 'E'],
  ['papersToCollect', 'E'],
  ['teamMembers', 'E'],
  ['teams', 'E'],
  ['roles', 'E'],
  ['shiftsLeaveAndHolidays', 'E HR'],
  ['offices', 'E HR'],
  ['incentiveRules', 'E HR'],
  ['privacyCases', 'E G'],
  ['activityLog', 'E G AC'],
  ['isEverythingWorking', 'E'],
  ['tally', 'E'],
  ['bringInAFile', 'E G'],
  ['assistants', 'E G'],
];

describe('where every screen belongs (menu.ts)', () => {
  const places = [
    ...HOME.screens,
    ...ENTRIES.flatMap((entry) => entry.screens),
    ...REPORTS.screens,
    ...TOP_BAR_SCREENS,
    ...MY_WORK.screens,
    ...ACTION_SCREENS,
    ...SETTINGS_GROUPS.flatMap((group) => group.lines.flatMap((line) => line.screens)),
  ];

  it('gives each screen one place, but for the one page that serves two', () => {
    const twice = ['procurement'];
    expect([...places].sort()).toEqual([...NAV_ITEMS.map((i) => i.id), ...twice].sort());
  });

  it('names each entry, area, group and line once', () => {
    const entries = [HOME, ...ENTRIES, REPORTS, MY_WORK].map((entry) => entry.key);
    expect([...entries, 'settings'].sort()).toEqual(Object.keys(en.shell.menu).sort());
    expect(MENU_AREAS.map((area) => area.key)).toEqual(Object.keys(en.shell.menuAreas));
    expect(SETTINGS_GROUPS.map((group) => group.key)).toEqual(Object.keys(en.settingsList.groups));
    expect(SETTINGS_GROUPS.flatMap((group) => group.lines.map((line) => line.key))).toEqual(
      Object.keys(en.settingsList.lines),
    );
  });

  it("opens an entry's own address, and those under it, on the grants of its screen", () => {
    const addressed = ENTRIES.filter((entry: MenuEntry) => entry.href !== undefined);
    expect(addressed.map((entry) => entry.key)).toEqual(['purchaseOrders', 'vendors']);
    for (const entry of addressed) {
      expect(entry.screens).toHaveLength(1);
      for (const href of [entry.href ?? '', ...(entry.under ?? [])]) {
        const page = join(import.meta.dirname, 'app', '(bos)', href, 'page.tsx');
        expect(existsSync(page), href).toBe(true);
        // The vendors open for an engineer too, whose search finds them without this entry.
        expect(readFileSync(page, 'utf8'), href).toContain(
          href === '/procurement/vendors'
            ? 'screenAccess(VENDORS_REQUIRE)'
            : `screenAccess(navRequires('${entry.screens[0] ?? ''}'))`,
        );
      }
    }
  });

  it('pins only entries of the areas, one time each', () => {
    const keys = new Set(ENTRIES.map((entry) => entry.key));
    for (const role of STAFF_ROLE_KEYS) {
      expect(new Set(PINS[role]).size, role).toBe(PINS[role].length);
      expect(
        PINS[role].filter((key) => !keys.has(key)),
        role,
      ).toEqual([]);
    }
  });
});

describe('the menu of each role, with the grants it is given at first', () => {
  it.each(MENU_AREAS.map((area) => area.key))('%s shows each entry to its roles', (key) => {
    const shown = SHOWN[key].map(([entry, letters]) => [entry, [...roles(letters)].sort()]);
    const found = (MENU_AREAS.find((area) => area.key === key)?.entries ?? []).map((entry) => [
      entry.key,
      STAFF_ROLE_KEYS.filter((role) =>
        everyEntry(menuOf(role)).some((line) => line.key === entry.key),
      ).sort(),
    ]);
    expect(found).toEqual(shown);
  });

  it.each(STAFF_ROLE_KEYS)('%s has its pins on top and no more than 14 lines', (role) => {
    const menu = menuOf(role);
    const { entries, pins, lines } = SIZES[role];
    expect(everyEntry(menu)).toHaveLength(entries);
    expect(menu.lines.slice(0, pins.length).map((entry) => entry.key)).toEqual(pins);
    expect(lineCount(menu)).toBe(lines);
    expect(lines).toBeLessThanOrEqual(14);
    expect(menu.areas.length === 0).toBe(FLAT.includes(role));
    expect(menu.myWork?.screens.map((screen) => screen.id)).toEqual(MY_WORK.screens);
  });

  it('gives Reports and the settings to the roles whose grants open them', () => {
    const having = (part: 'reports' | 'settings') =>
      STAFF_ROLE_KEYS.filter((role) => menuOf(role)[part] !== undefined).sort();
    expect(having('reports')).toEqual(roles('E G TL SM IM PM AC HR').sort());
    expect(having('settings')).toEqual(roles('E G AC HR').sort());
  });

  it('puts the pins first in a menu without areas, then the rest in the order of the table', () => {
    expect(menuOf('tele_caller_cc').lines.map((entry) => entry.key)).toEqual([
      'calling',
      'leads',
      'messages',
      'customers',
      'quotes',
      'orders',
      'pricesAndItems',
      'files',
    ]);
  });

  it('leaves no screen a role can open without a way in, but for vendors for a Field Engineer', () => {
    for (const role of STAFF_ROLE_KEYS) {
      const menu = menuOf(role);
      const reached = new Set([
        ...[menu.home, ...everyEntry(menu), menu.reports, menu.myWork].flatMap(
          (entry) => entry?.screens.map((screen) => screen.id) ?? [],
        ),
        ...staffSettings(grantsForRole(role)).flatMap((group) =>
          group.lines.flatMap((line) => line.screens.map((screen) => screen.id)),
        ),
        ...TOP_BAR_SCREENS,
        ...ACTION_SCREENS,
      ]);
      const lost = visibleNav(grantsForRole(role)).filter((item) => !reached.has(item.id));
      expect(
        lost.map((item) => item.id),
        role,
      ).toEqual([]);
    }
  });
});

describe('the menu follows the grants, not the role', () => {
  const without = (role: StaffRoleKey, key: PermissionGrant['key']) =>
    grantsForRole(role).filter((grant) => grant.key !== key);

  it('opens an entry at the first of its screens the person may open', () => {
    const merger: PermissionGrant[] = [{ key: 'crm.lead.merge', scope: 'team' }];
    const [leads] = staffMenu(merger, 'sales_team_lead').lines;
    expect(leads).toMatchObject({ key: 'leads', href: '/duplicates', at: ['/duplicates'] });
    expect(leads?.screens.map((screen) => screen.id)).toEqual(['duplicates']);
  });

  it('leaves out a pin the person may not open, and keeps the others in order', () => {
    const menu = staffMenu(without('tele_caller_lc', 'messaging.send'), 'tele_caller_lc');
    expect(menu.lines.map((entry) => entry.key)).toEqual(['converting', 'quotes', 'orders']);
    expect(everyEntry(menu).map((entry) => entry.key)).not.toContain('messages');
  });

  it('becomes one list when a customised role is left with nine entries, and areas at ten', () => {
    const at = (count: number) => {
      const menu = staffMenu(
        // The Lead Converter's eleven entries, less payments due and projects.
        grantsForRole('tele_caller_lc').filter(
          (grant) =>
            grant.key !== 'finance.read' &&
            (count > FLAT_MENU_ENTRIES || grant.key !== 'projects.read'),
        ),
        'tele_caller_lc',
      );
      return { entries: everyEntry(menu).length, areas: menu.areas.length };
    };
    expect(at(9)).toEqual({ entries: 9, areas: 0 });
    expect(at(10)).toEqual({ entries: 10, areas: 3 });
  });

  it('gives a customised role what its own grants open, a setting included', () => {
    const more: PermissionGrant[] = [
      ...grantsForRole('store_manager'),
      { key: 'imports.write', scope: 'entity' },
      { key: 'hr.leave.approve', scope: 'team' },
    ];
    const menu = staffMenu(more, 'store_manager');
    expect(menu.settings?.at).toEqual(['/imports']);
    expect(menu.areas.find((area) => area.key === 'people')?.entries.map((e) => e.key)).toEqual([
      'leaveToDecide',
      'staff',
    ]);
  });

  it('keeps Leave to decide from someone who cannot open its page', () => {
    const menu = staffMenu(without('hr_admin', 'hr.leave.approve'), 'hr_admin');
    expect(everyEntry(menu).map((entry) => entry.key)).not.toContain('leaveToDecide');
    expect(menu.myWork?.href).toBe('/my-work');
  });

  it('gives someone with no grants Home alone', () => {
    const menu = staffMenu([], 'sales_team_lead');
    expect(menu.home.href).toBe('/home');
    expect(menu).toMatchObject({ lines: [], areas: [] });
    expect([menu.reports, menu.settings, menu.myWork]).toEqual([undefined, undefined, undefined]);
  });

  it('knows no pins for an assistant, which has no menu to draw', () => {
    expect(staffMenu([], 'agent:orchestrator').lines).toEqual([]);
  });
});

describe('the settings of each role', () => {
  it('lists each line to its roles', () => {
    const found = SETTINGS_GROUPS.flatMap((group) => group.lines).map((line) => [
      line.key,
      STAFF_ROLE_KEYS.filter((role) =>
        staffSettings(grantsForRole(role)).some((g) => g.lines.some((l) => l.key === line.key)),
      ).sort(),
    ]);
    expect(found).toEqual(SETTINGS_SHOWN.map(([key, letters]) => [key, roles(letters).sort()]));
  });

  it('opens 26 screens for the Executive, 5 for HR, 4 for a General Manager, 2 for Accounts', () => {
    const count = (role: StaffRoleKey) =>
      staffSettings(grantsForRole(role)).flatMap((g) => g.lines.flatMap((l) => l.screens)).length;
    expect([count('executive'), count('hr_admin'), count('general_manager')]).toEqual([26, 5, 4]);
    expect(count('accounts')).toBe(2);
    expect(staffSettings(grantsForRole('tele_caller_cc'))).toEqual([]);
  });

  it('holds the five settings of people and leave in three lines', () => {
    const [people] = staffSettings(grantsForRole('hr_admin'));
    expect(people?.lines.map((line) => line.screens.map((screen) => screen.href))).toEqual([
      ['/hr/shifts', '/hr/leave-types', '/hr/holidays'],
      ['/hr/offices'],
      ['/hr/incentive-rules'],
    ]);
  });
});

describe('the line of the open page (markedEntry)', () => {
  const everything = PERMISSION_KEYS.map((key) => ({ key, scope: 'all' as const }));
  const executive = staffMenu(everything, 'executive');

  it("finds every screen's own line, for someone who may open them all", () => {
    for (const entry of ENTRIES) {
      for (const id of entry.screens) {
        const item = NAV_ITEMS.find((i) => i.id === id);
        const href = entry.href ?? item?.href ?? '';
        expect(markedEntry(href, executive), href).toBe(entry.key);
        expect(markedEntry(`${href}/0199`, executive), href).toBe(entry.key);
      }
      for (const href of entry.under ?? []) expect(markedEntry(href, executive)).toBe(entry.key);
    }
    for (const line of SETTINGS_GROUPS.flatMap((group) => group.lines)) {
      for (const id of line.screens) {
        const href = NAV_ITEMS.find((i) => i.id === id)?.href ?? '';
        expect(markedEntry(href, executive), href).toBe('settings');
      }
    }
  });

  it.each([
    ['/home', 'home'],
    ['/leads/board', 'leads'],
    ['/leads/new', 'leads'],
    ['/converters', 'leads'],
    ['/orders/1/0199', 'orders'],
    ['/inventory/reports/stock-age', 'stock'],
    ['/inventory/dispatch/0199/pick', 'dispatch'],
    ['/procurement', 'purchaseOrders'],
    ['/procurement/orders/new', 'purchaseOrders'],
    ['/procurement/receipts', 'purchaseOrders'],
    ['/procurement/compare', 'vendors'],
    ['/reports/job-cost-variance', 'reports'],
    ['/settings', 'settings'],
    ['/admin/agents/runs/0199', 'settings'],
    ['/admin/integrations/tally', 'settings'],
    ['/my-work', 'myWork'],
    ['/my-work/attendance', 'myWork'],
    ['/my-work/leave/new', 'myWork'],
    ['/my-work/claims/0199', 'myWork'],
    ['/my-work/incentives', 'myWork'],
    ['/hr/attendance/team', 'attendance'],
    ['/hr/leave', 'leaveToDecide'],
    ['/hr/incentives', 'incentives'],
    // The top bar's pages, a person's own settings, and an address that only begins alike.
    ['/inbox', undefined],
    ['/voice', undefined],
    ['/settings/profile', undefined],
    ['/settings/notifications', undefined],
    ['/leadsx', undefined],
  ])('%s belongs to %s', (pathname, key) => {
    expect(markedEntry(pathname, executive)).toBe(key);
  });

  it('is My work for a person whose leave and incentives are only their own', () => {
    const caller = menuOf('tele_caller_cc');
    expect(markedEntry('/my-work/leave', caller)).toBe('myWork');
    expect(markedEntry('/my-work/incentives', caller)).toBe('myWork');
    // The company's leave and incentives are no line of theirs.
    expect(everyEntry(caller).map((entry) => entry.key)).not.toContain('leaveToDecide');
    expect(everyEntry(caller).map((entry) => entry.key)).not.toContain('incentives');
    expect(navAnyOf('hr-incentives')).toHaveLength(2);
  });
});
