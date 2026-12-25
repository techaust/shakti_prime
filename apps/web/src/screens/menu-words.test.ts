import { STAFF_ROLE_KEYS } from '@shakti/contracts';
import { grantsForRole } from '@shakti/db/testing';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { keepMessages } from '../i18n/client-messages';
import { menuWords, staffMenu, staffSettings, visibleNav } from './menu-access';

const kept = (role: (typeof STAFF_ROLE_KEYS)[number]) => {
  const grants = grantsForRole(role);
  const menu = staffMenu(grants, role);
  const { nav, shell } = keepMessages(
    { nav: en.nav, shell: en.shell },
    menuWords(grants, menu),
  ) as { nav: Record<string, string>; shell: typeof en.shell };
  return { grants, menu, nav, shell };
};

describe('the names of screens and lines a staff page sends', () => {
  it.each(STAFF_ROLE_KEYS)('hold every one the shell can show %s', (role) => {
    const { grants, menu, nav, shell } = kept(role);
    const entries = [menu.home, ...menu.lines, ...menu.areas.flatMap((area) => area.entries)];
    for (const entry of [...entries, menu.reports, menu.settings, menu.myWork]) {
      if (entry === undefined) continue;
      expect(shell.menu, entry.key).toHaveProperty(entry.key);
      for (const { label } of entry.screens) expect(nav).toHaveProperty(label);
    }
    for (const group of staffSettings(grants)) {
      for (const { label } of group.lines.flatMap((line) => line.screens)) {
        expect(nav).toHaveProperty(label);
      }
    }
    for (const { label } of visibleNav(grants)) expect(nav).toHaveProperty(label);
    for (const { key } of menu.areas) expect(shell.menuAreas).toHaveProperty(key);
    for (const { key } of [menu.home, ...menu.bar]) expect(shell.phoneBar).toHaveProperty(key);
    expect(shell.phoneBar).toHaveProperty('menu');
  });

  it('leave out what the person never meets, and nothing else of the shell', () => {
    const { nav, shell } = kept('tele_caller_cc');
    expect(nav).not.toHaveProperty('adminRoles');
    expect(shell.menu).not.toHaveProperty('salarySheets');
    expect(shell.menuAreas).toEqual({});
    const { menu, menuAreas, phoneBar, ...others } = en.shell;
    expect(shell).toMatchObject(others);
    expect([menu, menuAreas, phoneBar].every((group) => Object.keys(group).length > 0)).toBe(true);
  });

  it('name no screen a person may not open, whoever reads of others in the Activity log', () => {
    for (const role of STAFF_ROLE_KEYS) {
      const { grants, nav } = kept(role);
      const open = visibleNav(grants).map((item) => item.label);
      expect(Object.keys(nav).sort(), role).toEqual([...open].sort());
    }
    expect(Object.keys(kept('general_manager').nav).length).toBeLessThan(
      Object.keys(en.nav).length,
    );
  });

  it('leave a sentence as the build compiled it, in a group that is cut and beside one', () => {
    // `{count} waiting`, as next-intl's compiler writes it.
    const compiled = [['count'], ' waiting'];
    const messages = { shell: { inboxWaiting: compiled, menu: { home: 'Home', leads: compiled } } };
    expect(
      keepMessages(messages as unknown as Parameters<typeof keepMessages>[0], {
        'shell.menu': ['leads'],
      }),
    ).toEqual({ shell: { inboxWaiting: compiled, menu: { leads: compiled } } });
  });
});
