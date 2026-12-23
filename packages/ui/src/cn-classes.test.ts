import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createTailwindMerge, extendTailwindMerge } from 'tailwind-merge';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { cn } from './cn';
import { classConfig } from './cn-classes';

/** tailwind-merge with its full table and the token names, as `cn()` was before its short table. */
const full = extendTailwindMerge({
  extend: {
    theme: {
      text: [
        'hero',
        'display',
        'figure',
        'h1',
        'h2',
        'question',
        'h3',
        'body',
        'body-dense',
        'body-phone',
        'caption',
        'numeric',
      ],
      spacing: [
        'sidebar',
        'sidebar-collapsed',
        'topbar',
        'phone-bar',
        'control',
        'control-phone',
        'row',
        'row-compact',
      ],
      container: ['form', 'detail'],
    },
  },
});
const short = createTailwindMerge(classConfig);

const root = join(import.meta.dirname, '..', '..', '..');

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** Every word of every piece of text in a file's code; comments are not text. */
function words(file: string): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) {
      found.push(...node.text.split(/\s+/));
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest));
  return found;
}

/**
 * The classes in the source without their variants (`max-md:h-11` → `h-11`), each with a file that
 * uses it. The full table tells a class from any other word: it drops the first of a class given
 * twice, and keeps a word it does not know.
 */
const CLASSES = new Map<string, string>();
for (const folder of ['packages/ui/src', 'apps/web/src']) {
  for (const file of sources(join(root, folder))) {
    for (const word of words(file)) {
      const name = word
        .replace(/^(?:(?:\[[^\]]*\]|[^:[\]]|\([^)]*\))+:)+/, '')
        .replace(/^!|!$/g, '');
      if (!/^$|-$/.test(name) && !CLASSES.has(name) && full(`${name} ${name}`) === name) {
        CLASSES.set(name, relative(root, file));
      }
    }
  }
}

describe("cn()'s short table of Tailwind classes", () => {
  it("keeps tailwind-merge's full table out of every page: only this test loads it", () => {
    const loading = [
      ...sources(join(root, 'packages/ui/src')),
      ...sources(join(root, 'apps/web/src')),
    ]
      .filter((file) =>
        /\b(?:twMerge|extendTailwindMerge|getDefaultConfig)\b/.test(readFileSync(file, 'utf8')),
      )
      .map((file) => relative(root, file));
    expect(loading).toEqual([]);
  });

  it('finds the classes of the source', () => {
    expect(CLASSES.size).toBeGreaterThan(500);
    for (const name of ['h-control', 'text-body-dense', '-ml-1', 'w-[calc(100%-2rem)]']) {
      expect(CLASSES.has(name), name).toBe(true);
    }
  });

  it('knows the kind of every class the app uses (a missing kind is added to cn-classes.ts)', () => {
    const unknown = [...CLASSES].filter(([name]) => short(`${name} ${name}`) !== name);
    expect(unknown).toEqual([]);
  });

  it('lets a later class win over an earlier one exactly where the full table does', () => {
    const names = [...CLASSES.keys()];
    const different: string[] = [];
    for (const first of names) {
      for (const second of names) {
        const both = `${first} ${second}`;
        if (short(both) !== full(both)) different.push(both);
      }
    }
    expect(different).toEqual([]);
  }, 120_000);

  it('treats variants as the full table does', () => {
    for (const list of [
      'h-control px-4 max-md:h-control-phone h-8 max-md:h-auto',
      'hover:bg-highlight bg-accent hover:bg-accent-hover',
      'aria-[current=page]:text-text text-text-muted aria-[current=page]:text-accent',
      'before:absolute before:static after:hidden',
      'p-4! px-2 !p-2',
      '[&_svg]:size-4 [&_svg]:h-5',
      'text-sm/6 leading-4',
      'leading-4 text-sm/6',
      '[grid-area:a] [grid-area:b]',
    ]) {
      expect(cn(list), list).toBe(full(list));
    }
  });
});
