import { PERMISSION_KEYS, STAFF_ROLE_KEYS, type PermissionGrant } from '@shakti/contracts';
import { grantsForRole } from '@shakti/db/testing';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rocket } from 'lucide-react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NAV_ITEMS } from '../../nav';
import { visibleNav } from '../../screens/menu-access';
import { Logo } from '../brand/logo';
import { MenuIcon } from './menu-icon';
import {
  buildMenuSprite,
  MENU_ICONS_PATH,
  menuIconSprite,
  menuIconsHref,
  menuSpriteHref,
  SPRITE_ICONS,
} from './menu-icons';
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
      expect(entries.map(({ id, href, label }) => ({ id, href, label }))).toEqual(
        clientFiltered(grants).map(({ id, href, label }) => ({ id, href, label })),
      );
    },
  );

  it('hands the shell only what it draws, never the grants or the icon behind an entry', () => {
    for (const entry of shellNav(EVERYTHING)) {
      expect(Object.keys(entry).sort()).toEqual(['href', 'id', 'label']);
    }
    expect(shellNav(EVERYTHING).map((e) => e.id)).toEqual(NAV_ITEMS.map((i) => i.id));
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

/** A lucide icon's markup as lucide draws it inline: its outer `<svg>` tag and its shapes. */
function lucideMarkup(icon: (typeof NAV_ITEMS)[number]['icon']) {
  const markup = renderToStaticMarkup(createElement(icon));
  const open = /^<svg([^>]*)>/.exec(markup);
  return {
    attributes: open?.[1] ?? '',
    shapes: markup.slice(open?.[0].length ?? 0, -'</svg>'.length),
  };
}

/** The attribute `name` of an SVG tag's attribute text. */
function attribute(attributes: string, name: string): string | undefined {
  return new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attributes)?.[1];
}

describe('the menu icon sprite', () => {
  const sprite = menuIconSprite();
  const symbols = new Map(
    [...sprite.matchAll(/<symbol id="([^"]+)"([^>]*)><g([^>]*)>(.*?)<\/g><\/symbol>/g)].map(
      ([, id, symbol, group, shapes]) => [id, { symbol, group, shapes }],
    ),
  );

  it('holds the icon of every screen, entry and area by its name, drawn as lucide draws it', () => {
    expect(sprite.startsWith('<svg xmlns="http://www.w3.org/2000/svg">')).toBe(true);
    expect([...symbols.keys()]).toEqual(SPRITE_ICONS.map((i) => i.id));
    expect(symbols.size).toBe(SPRITE_ICONS.length);
    for (const item of SPRITE_ICONS) {
      const drawn = symbols.get(item.id);
      const lucide = lucideMarkup(item.icon);
      expect(drawn?.shapes, item.id).toBe(lucide.shapes);
      expect(attribute(drawn?.symbol ?? '', 'viewBox'), item.id).toBe(
        attribute(lucide.attributes, 'viewBox'),
      );
      for (const name of ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin']) {
        expect(attribute(drawn?.group ?? '', name), `${item.id} ${name}`).toBe(
          attribute(lucide.attributes, name),
        );
      }
    }
  });

  it('holds the logo and its mark, in the outlines and the colours of the approved one', () => {
    for (const [id, props] of [
      ['logo', {}],
      ['logo-mark', { small: true }],
    ] as const) {
      const symbol = new RegExp(`<symbol id="${id}"[^>]*>(.*?)</symbol>`).exec(sprite)?.[1] ?? '';
      const drawn = renderToStaticMarkup(createElement(Logo, { label: 'x', ...props }));
      const paths = (svg: string, colour: RegExp) =>
        [...svg.matchAll(/<path [^>]*>/g)].map(([path]) => [
          colour.exec(path)?.[1],
          attribute(path, 'd'),
        ]);
      expect(paths(symbol, /fill="var\(--([\w-]+)\)"/)).toEqual(
        paths(drawn, /class="fill-([\w-]+)"/),
      );
      expect(paths(symbol, /fill/).length).toBeGreaterThan(1);
    }
  });

  it('is addressed by a version of its own markup, so a new entry or icon gets a new address', () => {
    expect(menuIconsHref()).toBe(menuSpriteHref(sprite));
    expect(menuIconsHref()).toMatch(new RegExp(`^${MENU_ICONS_PATH}\\?v=[0-9a-f]{12}$`));
    const withNewEntry = buildMenuSprite([...SPRITE_ICONS, { id: 'new-screen', icon: Rocket }]);
    expect(menuSpriteHref(withNewEntry)).not.toBe(menuIconsHref());
    const otherIcon = buildMenuSprite(
      SPRITE_ICONS.map((item, n) => (n === 0 ? { ...item, icon: Rocket } : item)),
    );
    expect(menuSpriteHref(otherIcon)).not.toBe(menuIconsHref());
  });

  it("draws an entry's icon in the page as a reference to the sprite, hidden from screen readers", () => {
    const markup = renderToStaticMarkup(
      createElement(MenuIcon, { sprite: menuIconsHref(), id: 'leads' }),
    );
    expect(markup).toBe(
      `<svg aria-hidden="true" width="24" height="24"><use href="${menuIconsHref()}#leads"></use></svg>`,
    );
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
  // The tables (`nav.ts`, `menu.ts`), the filter that reads them (`menu-access.ts`), and the server
  // modules built on it (`nav-entries.ts`, `menu-icons.ts`), by a relative path or the `@/` alias.
  const navImport =
    /^import\s+(?!type\s)[^;]*from '(?:@\/|(?:\.\.?\/)+)(?:[\w-]+\/)*(?:nav|menu|menu-access|nav-entries|menu-icons)';/m;

  it('finds a client import of the table and of every server module built on it', () => {
    for (const path of [
      '../../nav',
      '../nav',
      '@/nav',
      '../../menu',
      '@/menu',
      '../../screens/menu-access',
      '@/screens/menu-access',
      './nav-entries',
      '../shell/nav-entries',
      './menu-icons',
    ]) {
      expect(navImport.test(`import { x } from '${path}';`), path).toBe(true);
    }
    for (const path of [
      './nav-entry',
      './staff-menu',
      './menu-icon',
      './phone-menu',
      '../../screens/navigation',
      'lucide-react',
    ]) {
      expect(navImport.test(`import { x } from '${path}';`), path).toBe(false);
    }
    expect(navImport.test(`import type { NavGroup } from '../../nav';`)).toBe(false);
  });

  it("no client component imports the menu's table or its icons", () => {
    const offenders = files(src)
      .map((path) => ({
        name: relative(src, path).replaceAll('\\', '/'),
        text: readFileSync(path, 'utf8'),
      }))
      .filter(({ text }) => text.startsWith("'use client';") && navImport.test(text))
      .map(({ name }) => name);
    expect(offenders).toEqual([]);
  });

  it("the shell's first load reaches no such module through another one either", () => {
    // Follows the imports the shell is loaded with; `import()` is fetched later, and is left out.
    const reached = new Map<string, string>();
    const follow = (path: string, from: string) => {
      if (reached.has(path)) return;
      reached.set(path, from);
      const imports = /^(?:import|export)\s+(?!type\s)[^;]*?from '(\.[^']+)';/gm;
      for (const [, target = ''] of readFileSync(path, 'utf8').matchAll(imports)) {
        const at = join(dirname(path), target);
        const file = [`${at}.ts`, `${at}.tsx`].find((candidate) => existsSync(candidate));
        // A server action's module is a reference in the browser, never its code.
        if (file !== undefined && !readFileSync(file, 'utf8').startsWith("'use server';")) {
          follow(file, path);
        }
      }
    };
    follow(join(src, 'components', 'shell', 'app-shell.tsx'), '');
    expect(reached.size).toBeGreaterThan(8);
    expect(reached.get(join(src, 'nav.ts'))).toBeUndefined();
    expect(reached.get(join(src, 'menu.ts'))).toBeUndefined();
  });
});
