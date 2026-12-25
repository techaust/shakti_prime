import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { activeNavId } from './components/shell/nav-entry';
import { helpScreenOf } from './help/registry';
import { NAV_ITEMS } from './nav';
import { SCREENS_WITH_OWN_HELP_KEY, usesOwnHelpKey } from './screens/help';

// What a page's first load may not hold (BLUEPRINT §11.4). The budget in `js-budget.json` notices
// that a page grew; these tests name the import that made it grow. They follow the static imports
// of the client files a route reaches, as the build does: a type costs nothing, a part behind
// `import()` loads later, and a name taken from a file that only passes others on
// (`@shakti/ui`, `contract-values.ts`) costs the file it comes from.

const src = import.meta.dirname;
const root = join(src, '..', '..', '..');
const bos = join(src, 'app', '(bos)');

interface Link {
  file: string;
  /** The names taken, or `*` for the whole module. */
  names: readonly string[] | '*';
}

interface Module {
  client: boolean;
  /** A server action file: the browser gets only its actions' names. */
  actions: boolean;
  imports: Link[];
  /** For a file that does nothing but pass others on: where each name comes from. */
  barrel: Map<string, Link> | undefined;
}

function resolveImport(from: string, spec: string): string | undefined {
  const kit = join(root, 'packages', 'ui', 'src');
  const base =
    spec === '@shakti/ui'
      ? join(kit, 'index.ts')
      : spec.startsWith('@shakti/ui/')
        ? join(kit, spec.slice('@shakti/ui/'.length))
        : spec.startsWith('.')
          ? resolve(dirname(from), spec)
          : undefined;
  if (base === undefined) return undefined;
  return [base, `${base}.tsx`, `${base}.ts`, join(base, 'index.tsx'), join(base, 'index.ts')].find(
    (path) => /\.tsx?$/.test(path) && existsSync(path) && statSync(path).isFile(),
  );
}

const modules = new Map<string, Module>();

function read(file: string): Module {
  const known = modules.get(file);
  if (known !== undefined) return known;
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);
  const first = source.statements[0];
  const directive =
    first !== undefined && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression)
      ? first.expression.text
      : undefined;
  const imports: Link[] = [];
  const passedOn = new Map<string, Link>();
  let ownCode = false;
  for (const node of source.statements) {
    if (ts.isImportDeclaration(node)) {
      const target = resolveImport(file, (node.moduleSpecifier as ts.StringLiteral).text);
      const clause = node.importClause;
      if (target === undefined || clause?.phaseModifier === ts.SyntaxKind.TypeKeyword) continue;
      const bound = clause?.namedBindings;
      if (bound !== undefined && ts.isNamedImports(bound) && clause?.name === undefined) {
        const names = bound.elements
          .filter((e) => !e.isTypeOnly)
          .map((e) => (e.propertyName ?? e.name).text);
        if (names.length > 0) imports.push({ file: target, names });
      } else imports.push({ file: target, names: '*' });
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier !== undefined) {
      const target = resolveImport(file, (node.moduleSpecifier as ts.StringLiteral).text);
      if (target === undefined || node.isTypeOnly) continue;
      if (node.exportClause !== undefined && ts.isNamedExports(node.exportClause)) {
        for (const e of node.exportClause.elements) {
          const link = { file: target, names: [(e.propertyName ?? e.name).text] };
          if (e.isTypeOnly) continue;
          passedOn.set(e.name.text, link);
          imports.push(link);
        }
      } else {
        ownCode = true;
        imports.push({ file: target, names: '*' });
      }
    } else if (!ts.isInterfaceDeclaration(node) && !ts.isTypeAliasDeclaration(node)) {
      ownCode = true;
    }
  }
  const found: Module = {
    client: directive === 'use client',
    actions: directive === 'use server',
    imports,
    barrel: ownCode || passedOn.size === 0 ? undefined : passedOn,
  };
  modules.set(file, found);
  return found;
}

/** The files whose code the browser gets with the first load of a route's files. */
function firstLoad(entries: readonly string[]): Set<string> {
  const loaded = new Set<string>();
  const seen = new Set<string>();
  const visit = ({ file, names }: Link, inBrowser: boolean) => {
    const found = read(file);
    if (found.barrel !== undefined && names !== '*') {
      for (const name of names) {
        const link = found.barrel.get(name);
        if (link !== undefined) visit(link, inBrowser);
      }
      return;
    }
    if (inBrowser && found.actions) return;
    const client = inBrowser || found.client;
    const key = `${client ? 'client' : 'server'} ${file}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (client) loaded.add(relative(root, file).replaceAll('\\', '/'));
    for (const link of found.imports) visit(link, client);
  };
  for (const file of entries) visit({ file, names: '*' }, false);
  return loaded;
}

/** The shell every signed-in page loads: the (bos) layout and its error screen. */
const SHELL = [join(bos, 'layout.tsx'), join(bos, 'error.tsx')];

/** Each signed-in page's files, by its folder under `(bos)`. */
function pages(dir = bos): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return pages(path);
    return name === 'page.tsx' ? [path] : [];
  });
}
const PAGES = pages();
const pageName = (file: string) => `/${relative(bos, dirname(file)).replaceAll('\\', '/')}`;
/** The pages whose own files bring `module` with the first load. */
const pagesLoading = (module: string) =>
  PAGES.filter((file) => firstLoad([file]).has(module))
    .map(pageName)
    .sort();

describe('the import walk itself', () => {
  it('finds the shell, follows the kit by name and stops at a part loaded later', () => {
    const shell = firstLoad(SHELL);
    expect(shell).toContain('apps/web/src/components/shell/app-shell.tsx');
    expect(shell).toContain('packages/ui/src/button.tsx');
    expect(shell).not.toContain('packages/ui/src/board.tsx');
    expect(shell).not.toContain('apps/web/src/components/help/help-panel.tsx');
    // The person's menu and the phone's sheet come with their first press.
    expect(shell).not.toContain('apps/web/src/components/shell/profile-menu.tsx');
    expect(shell).not.toContain('apps/web/src/components/shell/phone-menu.tsx');
    expect(PAGES.length).toBeGreaterThan(100);
  });
});

describe('the first load of every signed-in page', () => {
  it('holds neither table of the menu: the server draws it (nav.ts, menu.ts)', () => {
    const shell = firstLoad(SHELL);
    expect(shell).not.toContain('apps/web/src/nav.ts');
    expect(shell).not.toContain('apps/web/src/menu.ts');
    expect(shell).not.toContain('apps/web/src/screens/menu-access.ts');
    expect(shell).not.toContain('apps/web/src/help/registry.ts');
    // The bell loads beside every page, so the table must not hide in its code either.
    const bell = firstLoad([join(src, 'components', 'notifications', 'notification-bell.tsx')]);
    expect(bell).toContain('apps/web/src/screens/bell.ts');
    expect(bell).not.toContain('apps/web/src/nav.ts');
  });

  it('and what names any screen gets the name from the server, once it is opened too', () => {
    for (const later of [
      join('notifications', 'notification-panel.tsx'),
      join('activity', 'activity-details.tsx'),
    ]) {
      const part = firstLoad([join(src, 'components', later)]);
      expect(part).toContain(`apps/web/src/components/${later.replaceAll('\\', '/')}`);
      expect(part, later).not.toContain('apps/web/src/nav.ts');
    }
  });

  it("follows the saved theme right after the page, without the profile's switches", () => {
    const shell = firstLoad(SHELL);
    // The first paint has the theme from the device's own cookie. What another device saved is
    // followed by the parts that come after the page, which the layout brings.
    expect(shell).not.toContain('apps/web/src/components/theme-sync.tsx');
    expect(readFileSync(join(bos, 'layout.tsx'), 'utf8')).toContain('<StaffPartsLater');
    expect(shell).toContain('apps/web/src/components/screens/after-page.tsx');
    const later = join(src, 'components', 'screens', 'after-page.tsx');
    expect(readFileSync(later, 'utf8')).toContain("import('./staff-parts')");
    const parts = firstLoad([join(src, 'components', 'screens', 'staff-parts.tsx')]);
    expect(parts).toContain('apps/web/src/components/theme-sync.tsx');
    expect(parts).toContain('apps/web/src/components/screens/no-signal.tsx');
    expect(parts).not.toContain('apps/web/src/components/theme.tsx');
    expect(shell).not.toContain('apps/web/src/components/theme.tsx');
    expect(pagesLoading('apps/web/src/components/theme.tsx')).toEqual([]);
    // The first case to walk every page: a busy machine took more than vitest's 5 seconds over it.
  }, 30_000);

  it("holds the Activity log's tables only where changes and events are named", () => {
    expect(pagesLoading('apps/web/src/screens/audit.ts')).toEqual([
      '/admin/activity',
      '/admin/integrations/details',
    ]);
  });
});

describe('the message catalogue', () => {
  it('is in no page: what holds it whole stays on the server', () => {
    const holders = [
      'apps/web/src/screens/result.ts',
      'apps/web/src/i18n/error-words-file.ts',
      'apps/web/src/i18n/request.ts',
      'apps/web/src/auth/errors.ts',
      'apps/web/src/auth/public-errors.ts',
    ];
    expect(holders.filter((file) => pagesLoading(file).length > 0)).toEqual([]);
    const shell = firstLoad(SHELL);
    expect(holders.filter((file) => shell.has(file))).toEqual([]);
    // The part that asks for the file of error sentences is what the shell brings instead.
    expect(shell).toContain('apps/web/src/i18n/error-words.ts');
  });
});

describe('the pages a visitor only reads', () => {
  const pub = join(src, 'app', '(public)');
  it('add no file of ours to the browser: the landing page and the privacy notice', () => {
    const files = [
      join(pub, 'layout.tsx'),
      join(pub, 'page.tsx'),
      join(pub, 'privacy', 'page.tsx'),
    ];
    expect([...firstLoad(files)]).toEqual([]);
    // The walk does see the kit's parts and the pages that have a form.
    const signIn = firstLoad([join(pub, 'sign-in', 'page.tsx')]);
    expect(signIn).toContain('apps/web/src/components/auth/sign-in-form.tsx');
    expect(signIn).toContain('packages/ui/src/notice-band.tsx');
  });
});

describe('the contract values a page downloads (contract-values.ts)', () => {
  const list = 'apps/web/src/screens/contract-values.ts';
  const areas = readdirSync(join(src, 'screens', 'contract-values-by-area'));
  const areasOf = (page: string) =>
    [...firstLoad([join(bos, page, 'page.tsx')])]
      .filter((file) => file.includes('/contract-values-by-area/'))
      .map((file) => file.slice(file.lastIndexOf('/') + 1, -'.ts'.length))
      .sort();

  it('are those of its own areas, since the list only passes them on', () => {
    expect(areas.length).toBeGreaterThan(30);
    // A value written in the list itself would send every area to every page that reads one.
    expect(pagesLoading(list)).toEqual([]);
    expect(read(join(root, list)).barrel?.size).toBeGreaterThan(200);
    expect(areasOf('my-work/claims/new')).toEqual(['expenses']);
    expect(areasOf('admin/privacy')).toEqual(['privacy']);
    expect(areasOf('leads')).toEqual(['customers']);
    const most = Math.max(...PAGES.map((file) => areasOf(relative(bos, dirname(file))).length));
    expect(most).toBeGreaterThan(1);
    expect(most).toBeLessThan(10);
  });
});

describe('a menu opened on a press', () => {
  it('is not in the first load of a grid, whose Columns button opens one', () => {
    const grid = firstLoad([join(root, 'packages', 'ui', 'src', 'data-grid.tsx')]);
    expect(grid).toContain('packages/ui/src/deferred-menu.tsx');
    expect(grid).not.toContain('packages/ui/src/dropdown-menu.tsx');
  });

  it('is in no working page: the Views menu and the rows fetch theirs too', () => {
    // The design preview draws the open menu itself.
    expect(pagesLoading('packages/ui/src/dropdown-menu.tsx')).toEqual(['/design']);
    expect(pagesLoading('apps/web/src/components/screens/views-dialogs.tsx')).toEqual([]);
  });
});

describe('the ? key, told apart by address instead of by the menu table', () => {
  it('agrees with the menu for every screen of it, and for the pages under each', () => {
    for (const item of NAV_ITEMS) {
      for (const path of [item.href, `${item.href}/0199`, `${item.href}x`]) {
        expect({ path, own: usesOwnHelpKey(path) }).toEqual({
          path,
          own: SCREENS_WITH_OWN_HELP_KEY.some((s) => activeNavId(path, NAV_ITEMS) === s.screen),
        });
      }
    }
    expect(helpScreenOf('/converting')).toBe('converting');
  });
});

describe('a part that loads later', () => {
  // The browser cannot run a server component, and the page that loads one fails: an order's did.
  it('is never a server component', () => {
    const wrong = readdirSync(src, { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.tsx') && !name.endsWith('.test.tsx'))
      .map((name) => join(src, name))
      .filter((file) => read(file).client)
      .flatMap((file) =>
        [...readFileSync(file, 'utf8').matchAll(/\bimport\('([^']+)'\)/g)].flatMap(([, spec]) => {
          const target = resolveImport(file, spec ?? '');
          return target !== undefined && readFileSync(target, 'utf8').includes("'next-intl/server'")
            ? [`${relative(src, file)}: ${spec ?? ''}`]
            : [];
        }),
      );
    expect(wrong).toEqual([]);
  }, 30_000);
});
