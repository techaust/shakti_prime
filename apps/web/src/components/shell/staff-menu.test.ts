import { STAFF_ROLE_KEYS } from '@shakti/contracts';
import { grantsForRole } from '@shakti/db/testing';
import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';
import { HOME, MENU_AREAS, PHONE_BAR_PINS, REPORTS, SETTINGS_GROUPS } from '../../menu';
import { NAV_ITEMS } from '../../nav';
import { staffMenu, staffSettings } from '../../screens/menu-access';
import { areaToOpen, settingsLineAt, tabsAt, type ShellSettings } from './staff-menu';

const of = (role: (typeof STAFF_ROLE_KEYS)[number]) => {
  const grants = grantsForRole(role);
  const settings: ShellSettings = staffSettings(grants).map(({ key, lines }) => ({
    key,
    name: en.settingsList.groups[key],
    lines: lines.map((line) => ({ ...line, name: en.settingsList.lines[line.key].name })),
  }));
  return { menu: staffMenu(grants, role), settings };
};
const executive = of('executive');

describe("the bar at a phone's foot", () => {
  const words: Record<string, string> = en.shell.phoneBar;

  it('holds the first pins in their order, and all of them where a role has fewer', () => {
    expect(executive.menu.bar.map((entry) => entry.key)).toEqual([
      'orders',
      'paymentsDue',
      'leads',
    ]);
    expect(of('store_manager').menu.bar.map((entry) => entry.key)).toEqual([
      'customers',
      'converting',
      'quotes',
    ]);
    expect(of('field_engineer').menu.bar.map((entry) => entry.key)).toEqual([
      'projects',
      'customers',
    ]);
  });

  it('has one word for Home, for Menu and for every pin it can show', () => {
    for (const role of STAFF_ROLE_KEYS) {
      const { bar, home } = of(role).menu;
      expect(bar.length, role).toBeLessThanOrEqual(PHONE_BAR_PINS);
      for (const { key } of [home, ...bar]) expect(words[key], `${role} ${key}`).toMatch(/^\S+$/);
    }
    for (const word of Object.values(words)) expect(word).toMatch(/^\S{4,10}$/);
  });
});

describe('the area that is open when the menu is first drawn', () => {
  it('is the one of the open page, and none for a pinned page, Home or a setting', () => {
    expect(areaToOpen('stockCounts', executive.menu)).toBe('stock');
    expect(areaToOpen('customers', executive.menu)).toBe('sales');
    for (const key of ['orders', 'home', 'reports', 'settings', undefined] as const) {
      expect(areaToOpen(key, executive.menu)).toBeUndefined();
    }
  });

  it('is none in a menu without areas', () => {
    expect(areaToOpen('customers', of('field_engineer').menu)).toBeUndefined();
  });
});

describe('the line of the settings a page belongs to', () => {
  it('is found for each setting and for a page below it', () => {
    for (const group of executive.settings) {
      for (const line of group.lines) {
        for (const { href } of line.screens) {
          expect(settingsLineAt(href, executive.settings)?.key, href).toBe(line.key);
          expect(settingsLineAt(`${href}/below`, executive.settings)?.key, href).toBe(line.key);
        }
      }
    }
  });

  it("is none for the list itself, a person's own settings and any other page", () => {
    for (const path of ['/settings', '/settings/profile', '/settings/notifications', '/orders']) {
      expect(settingsLineAt(path, executive.settings), path).toBeUndefined();
    }
  });
});

describe("the tabs of a page's header", () => {
  const ids = (pathname: string, { menu, settings } = executive) =>
    tabsAt(pathname, menu, settings)?.screens.map((screen) => screen.id);

  it('are the screens of the entry, on each of their own addresses', () => {
    for (const path of ['/leads', '/duplicates']) {
      expect(ids(path)).toEqual(['leads', 'duplicates', 'converters']);
    }
  });

  it('hold only the screens the person may open, and are none for a single one', () => {
    for (const role of STAFF_ROLE_KEYS) {
      const person = of(role);
      const open = [...person.menu.lines, ...person.menu.areas.flatMap((area) => area.entries)];
      const leads = open.find((entry) => entry.key === 'leads');
      expect(ids('/leads', person), role).toEqual(
        leads !== undefined && leads.screens.length > 1
          ? leads.screens.map((screen) => screen.id)
          : undefined,
      );
    }
    expect(ids('/orders')).toBeUndefined();
  });

  it('are left out on a page below a screen, and where one address stands for the entry', () => {
    for (const path of ['/leads/board', '/leads/new', '/procurement', '/procurement/orders']) {
      expect(ids(path), path).toBeUndefined();
    }
  });

  it("are the person's own screens under My work, by the name of their entry", () => {
    const tabs = tabsAt('/my-work/leave', executive.menu, executive.settings);
    expect(tabs?.of).toBe('myWork');
    expect(tabs?.screens.map((screen) => screen.id)).toContain('hr-attendance');
  });

  it('are the screens of a line of the settings, by its name', () => {
    const tabs = tabsAt('/hr/shifts', executive.menu, executive.settings);
    expect(tabs?.of).toBeUndefined();
    expect(tabs?.name).toBeTruthy();
    expect(tabs?.screens.length).toBeGreaterThan(1);
  });
});

describe('the icon of a screen', () => {
  it('is the one of the entry that holds it, so that a drawing means one thing', () => {
    const icons = new Map(NAV_ITEMS.map((item) => [item.id, item.icon]));
    const seen = new Set<string>();
    for (const entry of [HOME, REPORTS, ...MENU_AREAS.flatMap((area) => area.entries)]) {
      for (const id of entry.screens) {
        // A screen with two entries has the icon of its first.
        if (!seen.has(id)) expect(icons.get(id), id).toBe(entry.icon);
        seen.add(id);
      }
    }
    const settings = SETTINGS_GROUPS.flatMap((group) => group.lines.flatMap((l) => l.screens));
    expect(new Set(settings.map((id) => icons.get(id))).size).toBe(1);
  });
});
