import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { beforeAll, describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import nextConfig from '../../next.config';
import { lenient, type CompiledFormat } from './lenient-format';

// The build compiles the message catalogue (`next.config.ts`), and the browser and the server format
// the result with next-intl's small formatter instead of the full one. The setting is next-intl's
// experiment, so these tests take the loader and the formatter from the configuration the build
// really gets, and compare every message with what the full formatter makes of it. The other unit
// tests read the catalogue as it is written and use the full formatter.

type Values = Record<string, unknown>;
type Catalogue = string | { [key: string]: Catalogue };

const app = join(import.meta.dirname, '..', '..');
const fromApp = createRequire(join(app, 'package.json'));
const fromNextIntl = createRequire(fromApp.resolve('next-intl'));

const load = async <T>(path: string) =>
  ((await import(pathToFileURL(path).href)) as { default: T }).default;

let compiled: Record<string, unknown>;
let full: CompiledFormat;
let small: CompiledFormat;

/** The rule of the build that turns `messages/en.json` into its compiled form. */
function catalogueRule() {
  const rules = nextConfig.turbopack?.rules?.['*.json'];
  const [rule] = Array.isArray(rules) ? rules : [rules];
  if (typeof rule !== 'object' || !('loaders' in rule)) return undefined;
  const [loader] = rule.loaders;
  return typeof loader === 'object' ? { ...loader, condition: rule.condition } : undefined;
}

beforeAll(async () => {
  const rule = catalogueRule();
  const alias = nextConfig.turbopack?.resolveAlias?.['next-intl-compiled-format'];
  if (rule === undefined || typeof alias !== 'string') {
    throw new Error('next-intl no longer sets up the compiled catalogue (see next.config.ts)');
  }
  full = await load(fromNextIntl.resolve('use-intl/format-message'));
  // As `format-message.ts` puts them together, which the build finds under next-intl's own name.
  small = lenient(await load(join(app, alias)));
  const loader = await load<(this: object, source: string) => void>(fromApp.resolve(rule.loader));
  const file = join(app, 'messages', 'en.json');
  const code = await new Promise<string>((done, fail) => {
    loader.call(
      {
        getOptions: () => rule.options,
        async: () => (error: Error | null, result: string) => {
          if (error === null) done(result);
          else fail(error);
        },
        rootContext: app,
        resourcePath: file,
      },
      readFileSync(file, 'utf8'),
    );
  });
  // `export default JSON.parse("…");`
  const text = /^export default JSON\.parse\((".*")\);$/s.exec(code)?.[1] ?? 'null';
  compiled = JSON.parse(JSON.parse(text) as string) as Record<string, unknown>;
});

/** Every message of the catalogue with its key. */
function messages(group: Catalogue, prefix = ''): [string, string][] {
  return typeof group === 'string'
    ? [[prefix, group]]
    : Object.entries(group).flatMap(([k, v]) => messages(v, prefix === '' ? k : `${prefix}.${k}`));
}
const MESSAGES = messages(en);

const at = (root: unknown, path: readonly string[]): unknown =>
  path.reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], root);

/** The names a message takes values for, and which of them are counts and dates. */
function namesOf(message: string) {
  const found = (pattern: RegExp) => [...message.matchAll(pattern)].map((m) => m[1] ?? '');
  return {
    names: found(/\{\s*(\w+)\s*[,}]/g),
    counts: new Set(found(/\{\s*(\w+)\s*,\s*(?:number|plural|selectordinal)/g)),
    moments: new Set(found(/\{\s*(\w+)\s*,\s*(?:date|time)/g)),
    tags: Object.fromEntries(
      found(/<(\w+)>/g).map((tag) => [tag, (chunks: unknown) => ({ tag, chunks })]),
    ),
  };
}

/** Values to fill a message with: text a pattern could trip over, several counts, every choice. */
function valueSets(message: string): (Values | undefined)[] {
  const { names, counts, moments, tags } = namesOf(message);
  const sets: Values[] = [0, 1, 2, 11, 1_234_567.5].map((count) => ({
    ...Object.fromEntries(
      names.map((name) => [
        name,
        counts.has(name)
          ? count
          : moments.has(name)
            ? new Date('2026-12-22T19:30:00Z')
            : "Ravi's <b>pump</b> {x} #",
      ]),
    ),
    ...tags,
  }));
  for (const choice of message.matchAll(/\{\s*(\w+)\s*,\s*select\s*,/g)) {
    for (const option of message.slice(choice.index).matchAll(/(\w+)\s*\{/g)) {
      sets.push({ ...sets[1], [choice[1] ?? '']: option[1] });
    }
  }
  return names.length === 0 && Object.keys(tags).length === 0 ? [undefined, {}] : sets;
}

const options = () => ({
  cache: { message: {}, dateTime: {}, number: {}, pluralRules: {} },
  locale: 'en',
  timeZone: 'Asia/Kolkata',
  formatters: {
    getNumberFormat: (...a: ConstructorParameters<typeof Intl.NumberFormat>) =>
      new Intl.NumberFormat(...a),
    getDateTimeFormat: (...a: ConstructorParameters<typeof Intl.DateTimeFormat>) =>
      new Intl.DateTimeFormat(...a),
    getPluralRules: (...a: ConstructorParameters<typeof Intl.PluralRules>) =>
      new Intl.PluralRules(...a),
  },
});

describe('the catalogue compiled in the build', () => {
  it('is read by the loader wherever messages/en.json is imported', () => {
    const rule = catalogueRule();
    expect(rule?.loader).toBe('next-intl/extractor/catalogLoader');
    expect(rule?.options).toMatchObject({ messages: { precompile: true } });
    expect(JSON.stringify(rule?.condition)).toContain('messages');
  });

  it("is formatted by the app's reading of next-intl's formatter", () => {
    expect(nextConfig.turbopack?.resolveAlias?.['use-intl/format-message']).toBe(
      './src/i18n/format-message.ts',
    );
    expect(readFileSync(join(app, 'src/i18n/format-message.ts'), 'utf8')).toContain(
      'export default lenient(formatCompiled);',
    );
  });

  it('holds every message, and only those', () => {
    const missing = MESSAGES.filter(([key]) => at(compiled, key.split('.')) === undefined);
    expect(missing).toEqual([]);
    expect(Object.keys(compiled).sort()).toEqual(Object.keys(en).sort());
  });

  it('gives a person the same words as the full formatter, for every message', () => {
    const differences: unknown[] = [];
    let compared = 0;
    for (const [key, message] of MESSAGES) {
      for (const values of valueSets(message)) {
        const before = JSON.stringify(full(key, message, values, options()));
        const after = JSON.stringify(small(key, at(compiled, key.split('.')), values, options()));
        compared += 1;
        if (before !== after) differences.push({ key, before, after });
      }
    }
    expect(differences).toEqual([]);
    expect(compared).toBeGreaterThan(MESSAGES.length);
    // Every message twice: a busy machine took more than vitest's 5 seconds over it.
  }, 30_000);
});

describe('a value the types would refuse', () => {
  /**
   * What a person sees: a sentence that cannot be made shows nothing (`request.ts`), and a tag
   * around nothing looks the same whether it is handed no text or an empty one.
   */
  const shown = (format: CompiledFormat, key: string, message: unknown, values: Values) => {
    try {
      return JSON.stringify(format(key, message, values, options())).replaceAll(
        '"chunks":[""]',
        '"chunks":[]',
      );
    } catch {
      return 'nothing';
    }
  };
  /** Every message with values, each time with one kind of odd value in some of its places. */
  const differences = (odd: (name: string, count: boolean) => unknown) => {
    const found: unknown[] = [];
    let compared = 0;
    for (const [key, message] of MESSAGES) {
      const { names, counts, moments, tags } = namesOf(message);
      if (names.length === 0) continue;
      const values: Values = {
        ...Object.fromEntries<unknown>(
          names
            .map((name): [string, unknown] => [
              name,
              moments.has(name) ? new Date('2026-12-22T19:30:00Z') : odd(name, counts.has(name)),
            ])
            .filter(([, value]) => value !== LEFT_OUT),
        ),
        ...tags,
      };
      const before = shown(full, key, message, values);
      const after = shown(small, key, at(compiled, key.split('.')), values);
      compared += 1;
      if (before !== after) found.push({ key, before, after });
    }
    expect(compared).toBeGreaterThan(1_000);
    return found;
  };
  const LEFT_OUT = Symbol('left out');

  it.each(['3', '1', '0', '1234567.5', ''])('reads a count given as the text "%s"', (count) => {
    expect(differences((_, isCount) => (isCount ? count : 'pump'))).toEqual([]);
  });

  it.each([null, undefined, false])('reads %s as it did, in every place', (empty) => {
    expect(differences(() => empty)).toEqual([]);
  });

  it('shows no sentence with a value left out', () => {
    expect(differences(() => LEFT_OUT)).toEqual([]);
  });

  it('says the sentences a person would read', () => {
    const say = (message: unknown, values?: Values) => small('k', message, values, options());
    const leads = ['v', 2, { '=0': 'No leads', one: [0, ' lead'], other: [0, ' leads'] }];
    expect(say([leads], { v: '3' })).toBe('3 leads');
    expect(say([leads], { v: '1' })).toBe('1 lead');
    expect(say([leads], { v: '0' })).toBe('No leads');
    expect(say([leads], { v: null })).toBe('0 leads');
    expect(say(['For ', ['name'], '.'], { name: null })).toBe('For .');
    // In production next-intl's own formatter would write "undefined" here; its development copy,
    // which the tests load, throws. A stand-in shows that the reading of the value throws in both.
    const production = lenient((_, __, values) => `For ${String(values?.name)}`);
    expect(() => production('k', ['For ', ['name']], {}, options())).toThrow('name');
    expect(() => production('k', ['For ', ['name']], undefined, options())).toThrow('name');
  });
});

/** The app's own source files, tests left out. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/**
 * The messages a file reads straight from the catalogue (`en.errors[code]`), as the group or
 * message each expression names. The catalogue handed whole to a translator is not a reading.
 */
function readByHand(file: string): string[][] {
  const text = readFileSync(file, 'utf8');
  if (!text.includes('messages/en.json')) return [];
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const name = source.statements
    .filter((s) => ts.isImportDeclaration(s))
    .find(
      (s) =>
        ts.isStringLiteral(s.moduleSpecifier) &&
        s.moduleSpecifier.text.endsWith('messages/en.json') &&
        s.importClause?.phaseModifier !== ts.SyntaxKind.TypeKeyword,
    )?.importClause?.name?.text;
  if (name === undefined) return [];
  const paths: string[][] = [];
  const visit = (node: ts.Node) => {
    if (ts.isIdentifier(node) && node.text === name && ts.isPropertyAccessExpression(node.parent)) {
      const path: string[] = [];
      let up: ts.Node = node.parent;
      while (ts.isPropertyAccessExpression(up) && at(en, [...path, up.name.text]) !== undefined) {
        path.push(up.name.text);
        if (typeof at(en, path) === 'string') break;
        up = up.parent;
      }
      paths.push(path);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return paths;
}

describe('code that reads the catalogue without a translator', () => {
  it('reads only sentences with no value in them, which stay plain text when compiled', () => {
    const read = sources(join(app, 'src')).flatMap((file) =>
      readByHand(file).map((path) => ({ file: relative(app, file), path: path.join('.') })),
    );
    expect(read.map((r) => basename(r.file))).toContain('api-failure.ts');
    const notText = (node: unknown): boolean =>
      typeof node === 'object' && node !== null && !Array.isArray(node)
        ? Object.values(node).some(notText)
        : typeof node !== 'string';
    expect(read.filter((r) => notText(at(compiled, r.path.split('.'))))).toEqual([]);
  });

  it('never fills in a sentence of the catalogue by hand', () => {
    // `getMessages()` and the words handed on from it are a way in as well: a compiled sentence with
    // a value in it has no `replace` (the design preview read three that way).
    const text = new Map(
      sources(join(app, 'src')).map((f) => [relative(app, f), readFileSync(f, 'utf8')]),
    );
    const files = (pattern: RegExp) => [...text].filter(([, s]) => pattern.test(s)).map(([f]) => f);
    // The last-resort error page has its own copy of its sentences, apart from the catalogue.
    expect(files(/\.replace(?:All)?\(\s*['"`/]\\?\{\w/)).toEqual(['src/app/global-error.tsx']);
    // One hands groups to a provider; the other hands the preview its words.
    expect(files(/\bgetMessages\(/).sort()).toEqual([
      'src/app/(bos)/design/page.tsx',
      'src/i18n/client-messages.tsx',
    ]);
    const filled = messages(en.design)
      .filter(([key]) => typeof at(compiled, ['design', ...key.split('.')]) !== 'string')
      .map(([key]) => key.slice(key.lastIndexOf('.') + 1));
    expect(filled).toContain('dateReads');
    expect(files(new RegExp(`\\bcopy\\.(?:\\w+\\.)*(?:${filled.join('|')})\\b`))).toEqual([]);
  });

  it('never asks a translator for the pattern of a message', () => {
    // A compiled message has no pattern: `t.raw()` throws where `precompile` is on.
    const asking = sources(join(app, 'src')).filter((file) =>
      /\b(?!String)\w+\.raw\(/.test(readFileSync(file, 'utf8')),
    );
    expect(asking.map((file) => relative(app, file))).toEqual([]);
  });
});
