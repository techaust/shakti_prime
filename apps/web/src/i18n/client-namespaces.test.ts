import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import en from '../../messages/en.json';
import {
  AUTH_FORM_ERRORS,
  ONLY_FROM,
  PUBLIC_ERROR_KEYS,
  publicErrorKeys,
} from '../auth/public-errors';
import { REASONS } from '../auth/errors';
import { addWords } from './add-messages';
import { scopeWords } from './client-messages';
import {
  CLIENT_SCOPES,
  PAGE_WORDS,
  PANEL_FRAME_WORDS,
  type ClientScope,
} from './client-namespaces';
import { panelWords } from './panel-words';
import { SHORT_ERROR_KEYS } from './short-errors';

// The test reads the source of every page and what it imports, slow beside other checks.
vi.setConfig({ testTimeout: 60_000 });

const src = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = join(src, 'app');
const bos = join(app, '(bos)');

function resolveImport(from: string, spec: string): string | undefined {
  const base = resolve(dirname(from), spec);
  return [base, `${base}.tsx`, `${base}.ts`, join(base, 'index.tsx'), join(base, 'index.ts')].find(
    (path) => existsSync(path) && statSync(path).isFile(),
  );
}

/** The top-level group a client file translates, the group of `auth` it does, and any part of a group. */
const NAMESPACE = /useTranslations\(\s*[`'"]([a-zA-Z]+)/g;
const AUTH_GROUP = /useTranslations\(\s*[`'"]auth\.([a-zA-Z]+)/g;
const PART = /useTranslations\(\s*[`'"]([a-zA-Z]+\.[a-zA-Z]+)/g;

/**
 * The namespaces the client components reachable from `entries` translate: every file a
 * `'use client'` file imports runs in the browser too, so its `useTranslations` counts; a server
 * component's does not.
 */
function clientNamespaces(entries: readonly string[], pattern = NAMESPACE): Set<string> {
  const used = new Set<string>();
  const seen = new Map<string, boolean>();
  const visit = (file: string, client: boolean) => {
    const before = seen.get(file);
    if (before === true || (before === false && !client)) return;
    seen.set(file, client);
    const text = readFileSync(file, 'utf8');
    const inBrowser = client || /^\s*['"]use client['"]/.test(text);
    if (inBrowser) {
      for (const m of text.matchAll(pattern)) {
        if (m[1] !== undefined) used.add(m[1]);
      }
    }
    const specs = [
      ...[...text.matchAll(/(?:import|export)\s(?!type\s)[^;]*?from\s+'(\.[^']+)'/g)].map(
        (m) => m[1],
      ),
      ...[...text.matchAll(/import\(\s*'(\.[^']+)'\s*\)/g)].map((m) => m[1]),
    ];
    for (const spec of specs) {
      const target = spec === undefined ? undefined : resolveImport(file, spec);
      if (target !== undefined) visit(target, inBrowser);
    }
  };
  for (const entry of entries) visit(entry, false);
  return used;
}

/** A folder's route files: its pages, layouts and error, loading and not-found screens. */
function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return routeFiles(path);
    return /^(page|layout|error|loading|not-found|template|default)\.tsx$/.test(name) ? [path] : [];
  });
}

const segments = readdirSync(bos).filter((name) => statSync(join(bos, name)).isDirectory());

/** What each scope's client code reaches, and the scopes whose messages it already has. */
const SCOPES: { scope: ClientScope; entries: string[]; inherits: ClientScope[] }[] = [
  {
    scope: 'root',
    entries: ['layout.tsx', 'error.tsx', 'not-found.tsx', 'global-error.tsx'].map((f) =>
      join(app, f),
    ),
    inherits: [],
  },
  { scope: 'public', entries: routeFiles(join(app, '(public)')), inherits: ['root'] },
  { scope: 'bos', entries: [join(bos, 'layout.tsx'), join(bos, 'error.tsx')], inherits: ['root'] },
  ...segments.map((name) => ({
    scope: `/${name}` as ClientScope,
    entries: routeFiles(join(bos, name)),
    inherits: ['root', 'bos'] as ClientScope[],
  })),
];

describe('messages sent to the browser, by part of the app (AUDIT L12, WEB-1)', () => {
  it('name a scope for every folder of the (bos) route group', () => {
    const scopes: readonly string[] = Object.keys(CLIENT_SCOPES);
    expect(segments.map((s) => `/${s}`).filter((s) => !scopes.includes(s))).toEqual([]);
  });

  it.each(SCOPES)(
    '$scope sends every namespace its client components translate, only those, and none twice',
    ({ scope, entries, inherits }) => {
      const used = clientNamespaces(entries);
      const own: readonly string[] = CLIENT_SCOPES[scope];
      const above = new Set<string>(inherits.flatMap((s) => CLIENT_SCOPES[s]));
      expect([...used].filter((ns) => !own.includes(ns) && !above.has(ns)).sort()).toEqual([]);
      expect(own.filter((ns) => !used.has(ns))).toEqual([]);
      expect(own.filter((ns) => above.has(ns))).toEqual([]);
    },
  );

  it('gives each route folder the provider of its own scope', () => {
    const provides = (file: string, scope: string) =>
      readFileSync(file, 'utf8').includes(`<ClientMessages scope="${scope}"`);
    expect(provides(join(app, 'layout.tsx'), 'root')).toBe(true);
    expect(provides(join(bos, 'layout.tsx'), 'bos')).toBe(true);
    for (const name of segments) {
      expect({ name, ok: provides(join(bos, name, 'layout.tsx'), `/${name}`) }).toEqual({
        name,
        ok: true,
      });
    }
  });
});

describe('the words one page alone shows', () => {
  it.each(Object.entries(PAGE_WORDS))('%s adds its own', (page, { scope, group, parts }) => {
    const file = join(bos, `.${page}`, 'page.tsx');
    expect(readFileSync(file, 'utf8')).toContain(`<PageMessages page="${page}">`);
    const own = parts.map((part) => `${group}.${part}`);
    expect([...clientNamespaces([file], PART)]).toEqual(expect.arrayContaining(own));
    // No other page of the scope shows them, since its layout leaves them out.
    const folder = scope === 'bos' ? bos : join(bos, `.${scope}`);
    const others = routeFiles(folder).filter((other) => other !== file);
    for (const other of others) {
      const used = clientNamespaces([other], PART);
      expect(
        own.filter((words) => used.has(words)),
        other,
      ).toEqual([]);
    }
    // Nor does the layout's own set hold them, however it is cut.
    const sent = scopeWords(en, scope)[group];
    expect(Object.keys(sent ?? {}).filter((name) => parts.some((part) => part === name))).toEqual(
      [],
    );
  });

  it('leave a staff page with nothing of the notices and of Help but the frame of each (W3, W5)', () => {
    const { notifications, help } = scopeWords(en, 'bos') as unknown as typeof en;
    expect(notifications).not.toHaveProperty('settings');
    expect(notifications).not.toHaveProperty('types');
    expect({
      help: Object.keys(help).sort(),
      notifications: Object.keys(notifications).sort(),
    }).toEqual({
      help: [...PANEL_FRAME_WORDS.help].sort(),
      notifications: [...PANEL_FRAME_WORDS.notifications].sort(),
    });
  });

  it('and every other word of the two comes with the panel, the settings page’s apart', () => {
    const { settings, ...shown } = en.notifications;
    expect(Object.keys(settings).length).toBeGreaterThan(0);
    expect(addWords(scopeWords(en, 'bos'), panelWords('notifications')).notifications).toEqual(
      shown,
    );
    expect(addWords(scopeWords(en, 'bos'), panelWords('help')).help).toEqual(en.help);
  });

  it('join the words of the group their layout sent', () => {
    expect(
      addWords(
        { leads: { add: 'Add lead' }, nav: { home: 'Home' } },
        { leads: { new: { a: 'A' } } },
      ),
    ).toEqual({ leads: { add: 'Add lead', new: { a: 'A' } }, nav: { home: 'Home' } });
  });
});

describe('the words of the public pages', () => {
  const folder = join(app, '(public)');
  const names = readdirSync(folder).filter((name) => statSync(join(folder, name)).isDirectory());

  it('are those of each page, and only its own', () => {
    const lists = names.map((name) => {
      const page = join(folder, name, 'page.tsx');
      const given = [...readFileSync(page, 'utf8').matchAll(/<FormWords groups=\{\[([^\]]*)\]\}/g)]
        .flatMap((m) => [...(m[1] ?? '').matchAll(/'(\w+)'/g)])
        .map((m) => m[1]);
      return {
        name,
        given: [...new Set(given)].sort(),
        used: [...clientNamespaces([page], AUTH_GROUP)].sort(),
      };
    });
    expect(lists.map(({ name, given }) => ({ name, given }))).toEqual(
      lists.map(({ name, used }) => ({ name, given: used })),
    );
    expect(lists.filter(({ used }) => used.length > 0)).toHaveLength(4);
  });
});

describe('the error sentences of the public pages', () => {
  it('hold every reason a sign-in, password or code failure maps to', () => {
    const reasons = Object.values(REASONS).map((r) => r.reason);
    expect(reasons.filter((r) => !PUBLIC_ERROR_KEYS.includes(r))).toEqual([]);
  });

  it("hold every sentence the public forms set themselves, and nothing of the staff screens'", () => {
    const actions = readFileSync(join(src, 'actions', 'auth.ts'), 'utf8');
    const literals = [...actions.matchAll(/error: '([a-z_]+)'/g)].flatMap((m) =>
      m[1] === undefined ? [] : [m[1]],
    );
    expect(literals.filter((key) => !PUBLIC_ERROR_KEYS.includes(key))).toEqual([]);
    expect(AUTH_FORM_ERRORS.every((key) => literals.includes(key))).toBe(true);
    expect(PUBLIC_ERROR_KEYS).not.toContain('quote_expired');
    expect(PUBLIC_ERROR_KEYS.length).toBeLessThan(60);
  });

  it('leave out of each page only what another form alone can answer', () => {
    for (const [group, keys] of Object.entries(ONLY_FROM)) {
      expect(keys.filter((key) => !PUBLIC_ERROR_KEYS.includes(key))).toEqual([]);
      expect(publicErrorKeys([group])).toEqual(expect.arrayContaining([...keys]));
      expect(publicErrorKeys(['signIn']).filter((key) => keys.includes(key))).toEqual([]);
    }
    expect(publicErrorKeys(Object.keys(ONLY_FROM))).toEqual(PUBLIC_ERROR_KEYS);
    expect(publicErrorKeys(['signIn'])).toEqual(
      expect.arrayContaining(['sign_in_failed', 'account_locked', 'bot_check_failed', 'no_access']),
    );
  });
});

describe('the error sentences of the staff pages', () => {
  it('are the short set: the rest is in one file the browser keeps (error-words-file.ts)', () => {
    // Whoever adds one adds it to every page: only what must be said without the file belongs here.
    expect(SHORT_ERROR_KEYS).toEqual([
      'connection_lost',
      'answer_lost',
      'unauthorized',
      'rate_limited',
      'internal',
      'not_saved',
      'invite_mail_failed',
      'tally_key_not_shown',
    ]);
    // Of the staff scopes only the shell's names the group, which `ClientMessages` cuts.
    const naming = Object.entries(CLIENT_SCOPES).filter(([, ns]) => ns.some((n) => n === 'errors'));
    expect(naming.map(([scope]) => scope)).toEqual(['public', 'bos']);
  });

  it('are read in one place, which knows the file may not be here', () => {
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return files(path);
        return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
      });
    const reading = files(src).filter((file) =>
      /useTranslations\(\s*(?:\)|[`'"]errors\b)/.test(readFileSync(file, 'utf8')),
    );
    expect(reading).toEqual([join(src, 'i18n', 'use-error-words.ts')]);
  });
});
