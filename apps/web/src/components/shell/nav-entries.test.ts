import { PERMISSION_KEYS, STAFF_ROLE_KEYS, type PermissionGrant } from '@shakti/contracts';
import { grantsForRole } from '@shakti/db/testing';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement, isValidElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NAV_ITEMS } from '../../nav';
import { visibleNav } from '../../screens/menu-access';
import { shellNav } from './nav-entries';
import { activeNavId } from './nav-entry';

/** The menu as the shell built it before `shellNav()`: the table filtered by `visibleNav()`'s ids. */
function clientFiltered(grants: readonly PermissionGrant[]) {
  const navIds = visibleNav(grants).map((item) => item.id);
  return NAV_ITEMS.filter((i) => navIds.includes(i.id));
}

const EVERYTHING = PERMISSION_KEYS.map((key) => ({ key, scope: 'all' as const }));

describe('shellNav', () => {
  it.each(STAFF_ROLE_KEYS)(
    'gives the seeded %s role the menu the shell showed it before',
    (role) => {
      const grants = grantsForRole(role);
      const entries = shellNav(grants);
      expect(entries.map(({ id, href, group, label }) => ({ id, href, group, label }))).toEqual(
        clientFiltered(grants).map(({ id, href, group, label }) => ({ id, href, group, label })),
      );
    },
  );

  it('hands the shell only what it draws, never the grants behind an entry', () => {
    for (const entry of shellNav(EVERYTHING)) {
      expect(Object.keys(entry).sort()).toEqual(['group', 'href', 'icon', 'id', 'label']);
    }
    expect(shellNav(EVERYTHING).map((e) => e.id)).toEqual(NAV_ITEMS.map((i) => i.id));
  });

  it("draws each entry's own icon as the menu drew it, hidden from screen readers", () => {
    const entries = shellNav(EVERYTHING);
    NAV_ITEMS.forEach((item, n) => {
      const icon = entries[n]?.icon;
      expect(isValidElement(icon) && icon.type === item.icon, item.id).toBe(true);
      if (!isValidElement(icon)) return;
      expect(renderToStaticMarkup(icon)).toBe(
        renderToStaticMarkup(createElement(item.icon, { 'aria-hidden': true })),
      );
    });
  });

  it('marks the same current entry from the shell entries as from the table', () => {
    const entries = shellNav(EVERYTHING);
    const paths = [
      ...NAV_ITEMS.flatMap((i) => [i.href, `${i.href}/01J9`, `${i.href}x`]),
      '/settings/profile',
      '/',
    ];
    for (const path of paths) {
      expect(activeNavId(path, entries), path).toBe(activeNavId(path, NAV_ITEMS));
    }
  });
});

describe('the menu stays out of the browser', () => {
  const src = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return files(path);
      return /\.tsx?$/.test(name) && !name.includes('.test.') ? [path] : [];
    });
  const navImport = /^import\s+(?!type\s)[^;]*from '(?:\.\.?\/)+nav';/m;

  it("no client component imports the menu's table or its icons, except the design preview", () => {
    const offenders = files(src)
      .map((path) => ({
        name: relative(src, path).replaceAll('\\', '/'),
        text: readFileSync(path, 'utf8'),
      }))
      .filter(({ text }) => text.startsWith("'use client';") && navImport.test(text))
      .map(({ name }) => name);
    // The component gallery shows the palette with the menu's own entries on /design only.
    expect(offenders).toEqual(['components/design/component-gallery.tsx']);
  });
});
