import { commaProblem, withoutCommas } from '@shakti/contracts';
import * as browser from '@shakti/ui/commas';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';

// One rule for a comma in a number, on the website, in a file people bring and on the phone: it
// counts between thousands as people here write them, and any other is asked for again, never read
// as something the person did not mean. This file holds the whole: a new place that takes commas
// out by itself, or lets the browser do it, fails here.

const root = resolve(import.meta.dirname, '../../..');

describe('the rule', () => {
  it('is one text in both places: the browser may not load the contracts, nor they the browser', () => {
    const text = (path: string) => readFileSync(join(root, path), 'utf8');
    expect(text('packages/contracts/src/commas.ts')).toBe(text('packages/ui/src/commas.ts'));
  });

  it.each([
    ['7,5', undefined, { withPoint: '7.5' }],
    ['1,2', undefined, { withPoint: '1.2' }],
    ['1,200', '1200', undefined],
    ['12,34', undefined, { withPoint: '12.34' }],
    ['1,25,000', '125000', undefined],
    ['1,250,000', undefined, { without: '1250000' }],
    ['125,000.50', undefined, { without: '125000.50' }],
    ['1,2,3', undefined, {}],
    ['01,200', undefined, {}],
    ['0,75', undefined, { withPoint: '0.75' }],
    ['0,750', undefined, { withPoint: '0.750' }],
    ['1,', undefined, {}],
    ['1.200,50', undefined, {}],
    ['1,00,000.50', '100000.50', undefined],
    ['-1,200', '-1200', undefined],
    ['\u00a01,200\u00a0', '1200', undefined],
  ])('reads %s the same in each', (typed, plain, problem) => {
    for (const rule of [browser, { commaProblem, withoutCommas }]) {
      expect(rule.withoutCommas(typed)).toBe(plain);
      expect(rule.commaProblem(typed)).toEqual(problem);
    }
  });
});

/** What stands in the brackets, and before a `?? []`. */
function inner(node: ts.Expression): ts.Expression {
  if (ts.isParenthesizedExpression(node)) return inner(node.expression);
  return ts.isBinaryExpression(node) ? inner(node.left) : node;
}

/**
 * Whether a call takes the comma out of "7,5" or "1,200", or puts a point there. A pattern is tried
 * on the numbers themselves, so any spelling of it is seen.
 */
function takesCommas(call: ts.CallExpression, constants: ReadonlyMap<string, ts.Expression>) {
  const name = ts.isPropertyAccessExpression(call.expression)
    ? call.expression.name.text
    : ts.isIdentifier(call.expression)
      ? call.expression.text
      : '';
  const [first, second] = call.arguments;
  if (name === 'parseFloat') return true; // "7,5" is 7 to it, and "1,200" is 1.
  if (name === 'parseInt') {
    return !(second !== undefined && ts.isNumericLiteral(second) && second.text !== '10');
  }
  if (name === 'join' && ts.isPropertyAccessExpression(call.expression)) {
    const list = inner(call.expression.expression);
    if (first === undefined || !ts.isStringLiteralLike(first) || !/^\.?$/.test(first.text)) {
      return false;
    }
    return (
      ts.isCallExpression(list) &&
      ts.isPropertyAccessExpression(list.expression) &&
      ((list.expression.name.text === 'split' && changes(list.arguments[0], '', constants)) ||
        list.expression.name.text === 'match' ||
        (list.expression.name.text === 'filter' && picksDigits(list.arguments[0])))
    );
  }
  if (name !== 'replace' && name !== 'replaceAll') return false;
  return changes(
    first,
    second !== undefined && ts.isStringLiteralLike(second) ? second.text : '',
    constants,
  );
}

/** Whether the choice of a `filter` is about commas or digits: `c !== ','`, `/[\d.]/.test(c)`. */
const picksDigits = (choice: ts.Expression | undefined) =>
  choice !== undefined && /['"`],['"`]|\\d|0-9/.test(choice.getText());

/** Whether replacing `pattern` joins the digits on either side of a comma, or parts them by a point. */
function changes(
  pattern: ts.Expression | undefined,
  replacement: string,
  constants: ReadonlyMap<string, ts.Expression>,
): boolean {
  const found =
    pattern !== undefined && ts.isIdentifier(pattern) ? constants.get(pattern.text) : pattern;
  if (found === undefined) return false;
  let what: string | RegExp;
  if (ts.isStringLiteralLike(found)) what = found.text;
  else if (ts.isRegularExpressionLiteral(found)) {
    const end = found.text.lastIndexOf('/');
    what = new RegExp(found.text.slice(1, end), found.text.slice(end + 1).replace('g', ''));
  } else return false;
  return ['7,5', '1,200'].some((number) => {
    const after = number.replace(what, replacement);
    return after !== number && /^\d+\.?\d+$/.test(after);
  });
}

/** What a file has to hold for a place to be in it; the rest are not parsed. */
const MAY_HOLD =
  /replace(?:All)?\(|translate\(|parseFloat|parseInt|\.join\(['"`]\.?['"`]\)|type(?:=\{?|: )\s*['"`]number/i;

/**
 * Every place of a file that reads a comma in a number by itself, with the call as it is written:
 * `packages/ui/src/commas.ts replaceAll(',', '')`.
 */
function placesOf(file: string, text: string): string[] {
  if (!MAY_HOLD.test(text)) return [];
  const kind = file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const constants = new Map<string, ts.Expression>();
  const places: string[] = [];
  const add = (what: string) => {
    places.push(`${file} ${what.replace(/\s+/g, ' ')}`);
  };
  const collect = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      constants.set(node.name.text, node.initializer);
    }
    ts.forEachChild(node, collect);
  };
  const look = (node: ts.Node) => {
    if (ts.isCallExpression(node) && takesCommas(node, constants)) {
      const called = node.expression;
      const name = ts.isPropertyAccessExpression(called) ? called.name.text : called.getText();
      add(`${name}(${node.arguments.map((a) => a.getText()).join(', ')})`);
    }
    // The browser drops a comma from such a box as it is typed: the person sees 75 for "7,5".
    if (
      (ts.isJsxAttribute(node) || (kind === ts.ScriptKind.TSX && ts.isPropertyAssignment(node))) &&
      node.name.getText() === 'type' &&
      /^\{?\s*["'`]number["'`]\s*\}?$/.test(node.initializer?.getText() ?? '')
    ) {
      add('type="number"');
    }
    // The same in a query's text: Postgres would take the comma out.
    if (
      (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) &&
      /\b(?:replace|translate)\s*\([^)]*'[^']*,[^']*'\s*,\s*'\.?'/i.test(node.getText())
    ) {
      add('replace in a query');
    }
    ts.forEachChild(node, look);
  };
  collect(source);
  look(source);
  return places;
}

const DIGITS =
  'a phone number or an identity number, which has no point: its digits are what is asked';
const LETTERS = 'a name, a code or a heading compared without its marks, not a number';
const RECORD_NUMBER =
  'the number of a quote, an order or a project, looked for whatever signs it was typed with';
const TALLY = "Tally's own export: plain digits with a point, and no comma of a person's";
const MODEL = "a figure in a model's words, compared with the facts and never saved";

/** The places that may, each with its reason. A place that is gone is taken off this list too. */
const ALLOWED: readonly { file: string; what: string; times?: number; why: string }[] = [
  { file: 'packages/ui/src/commas.ts', what: "replaceAll(',', '')", why: 'the rule itself' },
  { file: 'packages/contracts/src/commas.ts', what: "replaceAll(',', '')", why: 'the rule itself' },
  {
    file: 'apps/tally-connector/src/tally/xml.ts',
    what: "replaceAll(',', '')",
    times: 3,
    why: TALLY,
  },
  { file: 'packages/domain/src/ai/ask/grounding.ts', what: "replace(/,/g, '')", why: MODEL },
  { file: 'packages/domain/src/ai/concierge/claims.ts', what: "replace(/,/g, '')", why: MODEL },
  { file: 'packages/domain/src/ai/concierge/filter.ts', what: "replace(/,/g, '')", why: MODEL },
  {
    file: 'apps/web/src/integrations/voice/benchmark/normalise.ts',
    what: "replace(/(\\d),(?=\\d)/gu, '$1')",
    why: 'the words of two transcripts, compared by the voice benchmark',
  },
  {
    file: 'packages/domain/src/ai/orchestrator/prompt.ts',
    what: "replace(',', '')",
    why: 'the comma after the weekday of a date',
  },
  {
    file: 'packages/domain/src/sync/collections.ts',
    what: 'parseFloat(v)',
    why: "a number of our own database, which comes as text with a point (a visit's place)",
  },
  {
    file: 'packages/ui/src/suggest-box.tsx',
    what: 'parseFloat(getComputedStyle(document.documentElement).fontSize)',
    why: "the browser's own size of a letter",
  },
  {
    file: 'apps/web/src/app/api/v1/workers/imports/commit/route.ts',
    what: "parseInt(headers.get('upstash-retried') ?? '0', 10)",
    why: "the queue's count of its tries",
  },
  {
    file: 'apps/web/src/screens/attendance.ts',
    what: "replaceAll(/\\D/g, '')",
    why: 'a time of the day, 09:30, whatever mark stands between its hours and minutes',
  },
  {
    file: 'packages/ui/src/date.ts',
    what: "replaceAll(/\\D/g, '')",
    why: 'a day, 28-11-2026, whatever mark stands between its parts',
  },
  {
    file: 'apps/web/src/print/paper.ts',
    what: 'replace(/[^A-Za-z0-9 ]/gu, (c) => `\\\\${(c.codePointAt(0) ?? 0).toString(16)} `)',
    why: 'words written into a style sheet, where a mark goes by its number',
  },
  {
    file: 'apps/field/src/screens/unlock-screen.tsx',
    what: "replace(/\\D/g, '')",
    why: 'the 4-digit PIN',
  },
  {
    file: 'apps/web/src/components/privacy/privacy-dialogs.tsx',
    what: "replace(/\\D/g, '')",
    why: DIGITS,
  },
  { file: 'apps/web/src/screens/lead-check.ts', what: "replaceAll(/\\D/g, '')", why: DIGITS },
  { file: 'apps/web/src/webhooks/typed-text.ts', what: "replace(/\\D/g, '')", why: DIGITS },
  { file: 'apps/web/src/workers/ocr/plan-masks.ts', what: "replace(/\\D/g, '')", why: DIGITS },
  { file: 'apps/web/src/workers/webhooks/whatsapp.ts', what: "replace(/\\D/g, '')", why: DIGITS },
  {
    file: 'packages/contracts/src/masking/identity-numbers.ts',
    what: "replace(/\\D/g, '')",
    times: 3,
    why: DIGITS,
  },
  {
    file: 'packages/contracts/src/masking/model-text.ts',
    what: "replace(/\\D/g, '')",
    why: DIGITS,
  },
  {
    file: 'packages/contracts/src/masking/number-shapes.ts',
    what: "replace(/\\D/g, '')",
    why: DIGITS,
  },
  { file: 'packages/domain/src/ai/concierge/claims.ts', what: "replace(/\\D/g, '')", why: DIGITS },
  {
    file: 'packages/domain/src/messaging/output-filter.ts',
    what: "replace(/\\D/g, '')",
    why: DIGITS,
  },
  {
    file: 'packages/domain/src/queries/privacy/privacy.ts',
    what: "replace(/\\D/g, '')",
    why: DIGITS,
  },
  { file: 'packages/domain/src/telecom/dial-policy.ts', what: "replace(/\\D/g, '')", why: DIGITS },
  {
    file: 'packages/domain/src/privacy/export.ts',
    what: "replace(/[^\\p{L}\\p{Nd}]/gu, '')",
    why: DIGITS,
  },
  {
    file: 'apps/web/src/screens/import-wizard.ts',
    what: "replaceAll(/[^a-z0-9]/g, '')",
    why: LETTERS,
  },
  { file: 'packages/db/src/docs/events-docs.ts', what: "replace(/[^a-z0-9_]/g, '')", why: LETTERS },
  { file: 'packages/db/src/testing/sweep.ts', what: "replace(/[^a-z0-9]/g, '')", why: LETTERS },
  { file: 'packages/domain/src/imports/items.ts', what: "replace(/[^a-z0-9]/g, '')", why: LETTERS },
  { file: 'packages/domain/src/imports/leads.ts', what: "replace(NOT_COMPARED, '')", why: LETTERS },
  {
    file: 'apps/web/src/screens/palette.ts',
    what: "replaceAll(/[^a-z0-9]/g, '')",
    why: RECORD_NUMBER,
  },
  {
    file: 'packages/domain/src/queries/search-text.ts',
    what: "replaceAll(/[^A-Z0-9]/g, '')",
    why: RECORD_NUMBER,
  },
];

/** The source of every app and package; the phone's pages stand in its `app` folder. */
const SOURCES = ['apps', 'packages'].flatMap((group) =>
  readdirSync(join(root, group)).flatMap((name) =>
    ['src', 'app'].map((folder) => join(root, group, name, folder)),
  ),
);

function filesIn(folder: string): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : filesIn(path);
    return /\.[cm]?[jt]sx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('a place that reads the comma of a number by itself', () => {
  it.each([
    "const n = Number(typed.replaceAll(',', ''));",
    "const n = Number(typed.replace(/,/g, ''));",
    "const n = typed.trim().replaceAll(/[\\s,₹]/g, '');",
    "const n = Number(typed.replace(',', '.'));",
    "const n = typed.split(',').join('');",
    "const n = typed.replace(/[^0-9.]/g, '');",
    "const n = typed.replace(/(\\d),(?=\\d)/gu, '$1');",
    "const COMMAS = /,/g;\nconst n = typed.replace(COMMAS, '');",
    'const n = parseFloat(typed);',
    'const n = Number.parseInt(typed, 10);',
    "const n = (typed.match(/\\d/g) ?? []).join('');",
    "const n = [...typed].filter((c) => c !== ',').join('');",
    "const n = Array.from(typed).filter((c) => /[\\d.]/.test(c)).join('');",
    "const q = sql`select replace(${typed}, ',', '')::numeric`;",
    'const box = <Input name="qty" type="number" />;',
    "const box = <Input {...{ type: 'number' }} />;",
  ])('is seen: %s', (planted) => {
    expect(placesOf('apps/web/src/screens/planted.tsx', planted)).toHaveLength(1);
  });

  it.each([
    "const names = list.split(',').map((n) => n.trim());",
    "const words = title.replace(/ ,/g, ',');",
    "const plain = withoutCommas(typed.replaceAll(/\\s/g, ''));",
    'const hex = parseInt(part, 16);',
    'const box = <Input name="qty" inputMode="decimal" />;',
    "const line = [name, village].filter((part) => part !== '').join('');",
  ])('is not seen where there is none: %s', (innocent) => {
    expect(placesOf('apps/web/src/screens/planted.tsx', innocent)).toEqual([]);
  });

  it('is nowhere but where it may be', { timeout: 60_000 }, () => {
    const files = SOURCES.flatMap(filesIn);
    expect(files.length).toBeGreaterThan(1000);
    expect(files).toContain(join(root, 'apps/field/app/expenses.tsx'));
    const places = files.flatMap((path) =>
      placesOf(relative(root, path).replaceAll('\\', '/'), readFileSync(path, 'utf8')),
    );
    const allowed = ALLOWED.flatMap(({ file, what, times = 1 }) =>
      Array.from({ length: times }, () => `${file} ${what}`),
    );
    // A number a person types or brings is read by `withoutCommas()`, and `useCommaWords()` says
    // how to write the ones it refuses.
    expect(places.toSorted()).toEqual(allowed.toSorted());
  });
});
