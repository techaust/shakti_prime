import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  sunUses,
  tailwindSizes,
  tokenBypasses,
  tokenNames,
  unknownTokenClasses,
} from '@shakti/ui/class-rules';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return filesUnder(path);
    return /\.(tsx?|css)$/.test(name) && !name.includes('.test.') ? [path] : [];
  });
}

const tokens = tokenNames(
  readFileSync(join(here, '../../../packages/tokens/src/tailwind.css'), 'utf8'),
);

const sources = filesUnder(here).map((path) => ({
  name: relative(here, path).replaceAll('\\', '/'),
  text: readFileSync(path, 'utf8'),
}));

/**
 * The bracketed values the web app keeps, each named with the reason no token fits. A new one
 * needs a token in packages/tokens or an entry here with its reason.
 */
const EXCEPTIONS: readonly { name: string; value: string; why: string }[] = [
  {
    name: 'components/auth/turnstile-widget.tsx',
    value: 'min-h-[65px]',
    why: "the bot check's own frame is 65 px tall; holding the space keeps the form still",
  },
  {
    name: 'components/shell/phone-bar.tsx',
    value: 'text-[length:min(var(--font-caption-size),3.75vw)]',
    why: 'the one word of a place in the bar stops growing where a fifth of the phone is full',
  },
  {
    name: 'screens/messaging/whatsapp-thread.tsx',
    value: 'max-h-[55dvh]',
    why: "a chat scrolls inside itself, in a part of the screen's own height that leaves room for the reply",
  },
  {
    name: 'screens/messaging/whatsapp-thread.tsx',
    value: 'min-h-[calc(100dvh-var(--spacing-topbar)-var(--spacing-phone-bar)-6rem)]',
    why: "a short chat fills a phone's screen between its two bars, so the reply stands at the foot",
  },
];

/**
 * The folders and files that still use Tailwind's text sizes in place of the type roles. Each slice of the
 * visual build takes its own off the list; a new folder is under the rule from its first file.
 */
const TYPE_ROLES_TO_COME: readonly string[] = [
  'app/(bos)',
  'components/activity',
  'components/agents',
  'components/ask',
  'components/calls',
  'components/catalogue',
  'components/companies',
  'components/converters',
  'components/customers',
  'components/dispatch',
  'components/documents',
  'components/duplicates',
  'components/expenses',
  'components/files',
  'components/finance',
  'components/form.tsx',
  'components/help',
  'components/home',
  'components/hr',
  'components/imports',
  'components/integrations',
  'components/inventory',
  'components/knowledge',
  'components/lead-sources',
  'components/loans',
  'components/notifications',
  'components/orders',
  'components/pipelines',
  'components/pricing',
  'components/privacy',
  'components/procurement',
  'components/profile',
  'components/projects',
  'components/quotes',
  'components/reports',
  'components/returns',
  'components/roles',
  'components/schedule',
  'components/screens',
  'components/tally',
  'components/targets',
  'components/theme.tsx',
  'components/users',
  'components/voice',
  'components/whatsapp-templates',
  'screens/concierge',
  'screens/copilot',
  'screens/scan',
];

const isUnder = (name: string, folder: string) => name === folder || name.startsWith(`${folder}/`);

describe('web source rules', () => {
  it('takes every colour, type size, weight, radius and space from the tokens (docs/08-design-system.md §2–§4)', () => {
    for (const { name, text } of sources) {
      const found = tokenBypasses(text).filter(
        (value) => !EXCEPTIONS.some((e) => e.name === name && e.value === value),
      );
      expect({ name, found }).toEqual({ name, found: [] });
    }
  });

  it('names no colour or type class a token does not make, which Tailwind drops without a word', () => {
    for (const { name, text } of sources) {
      // The design page's contrast table names the tokens themselves, not classes.
      if (name.endsWith('/contrast-pairs.ts')) continue;
      expect({ name, found: unknownTokenClasses(text, tokens) }).toEqual({ name, found: [] });
    }
  });

  it("names a type role for every size, never one of Tailwind's own (docs/08-design-system.md §3)", () => {
    for (const { name, text } of sources) {
      if (TYPE_ROLES_TO_COME.some((folder) => isUnder(name, folder))) continue;
      expect({ name, found: tailwindSizes(text) }).toEqual({ name, found: [] });
    }
  });

  it('keeps no folder on the list of sizes to come once it has none left', () => {
    const done = TYPE_ROLES_TO_COME.filter(
      (folder) =>
        !sources.some(({ name, text }) => isUnder(name, folder) && tailwindSizes(text).length > 0),
    );
    expect(done).toEqual([]);
  });

  it('never uses the sun, which only the day line of packages/ui may (docs/08-design-system.md §2.4)', () => {
    const offenders = sources
      .filter(({ text }) => sunUses(text).length > 0)
      .map(({ name }) => name);
    expect(offenders).toEqual([]);
  });

  it('keeps the token generator out of the browser: a client component imports only its types (WEB-9)', () => {
    const valueImport = /^import\s+(?!type\s)[^;]*from '@shakti\/tokens';/m;
    const offenders = sources
      .filter(({ text }) => text.startsWith("'use client';") && valueImport.test(text))
      .map(({ name }) => name);
    expect(offenders).toEqual([]);
  });

  it('turns every table wider than a phone into cards below md (docs/08-design-system.md §5, WEB-4)', () => {
    const wide = /<table[^>]*className="[^"]*\bmin-w-/;
    const offenders = sources
      .filter(
        ({ name, text }) => name.endsWith('.tsx') && wide.test(text) && !text.includes('<CardList'),
      )
      .map(({ name }) => name);
    expect(offenders).toEqual([]);
  });

  it('lists only exceptions that are still in use', () => {
    for (const exception of EXCEPTIONS) {
      const source = sources.find((s) => s.name === exception.name);
      expect({
        exception,
        used: tokenBypasses(source?.text ?? '').includes(exception.value),
      }).toEqual({ exception, used: true });
    }
  });

  it('scans the whole app, pages and components alike', () => {
    const names = sources.map((s) => s.name);
    expect(names).toEqual(
      expect.arrayContaining(['app/error.tsx', 'components/form.tsx', 'app/globals.css']),
    );
  });
});
