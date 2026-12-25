import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

// Every write of a screen says which companies the screen was opened for (docs/07-security.md §3.1).
// `useCommand()` and `useSentWith()` do; these two find a write that goes round them, on either side.

const src = join(import.meta.dirname, '..', '..');
const found = (dir: string, pattern: RegExp) =>
  readdirSync(join(src, dir), { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && /\.tsx?$/.test(f.name) && !f.name.includes('.test.'))
    .map((f) => join(f.parentPath, f.name))
    .filter((path) => pattern.test(readFileSync(path, 'utf8')))
    .map((path) => relative(src, path))
    .sort();

/** What makes an id in the browser, and why no write goes without its companies for it. */
const MAKES_AN_ID: Record<string, string> = {
  'components/agents/add-together.tsx':
    'each press keeps the companies with its key (`heldWith()`)',
  'components/ask/ask-question.ts': 'sends them in a header (`openedForHeader()`)',
  'components/catalogue/curve-form.tsx': 'names a row of the form',
  'components/design/grid-views-preview.tsx': 'a view of the sample, never sent',
  'components/integrations/connection-acts.tsx': 'a key for each row, sent with `useSentWith()`',
  'components/notifications/push-toggle.tsx': "alerts on this device, the person's own",
  'components/pipelines/outcomes-form.tsx': 'names a row of the form',
  'components/pipelines/score-form.tsx': 'names a row of the form',
  'components/pricing/use-typed-prices.ts': 'a key for each price typed, sent with `useSentWith()`',
  'components/procurement/vendor-links-form.tsx': 'names a row of the form',
  'components/screens/use-command.ts': 'sends them',
  'components/screens/use-held.ts': 'keeps them with the press it holds',
  'components/settings-work/fresh-form.tsx': 'names one opening of a form, never sent',
  'components/shell/shell-palette.tsx': 'names one opening of the lead form in the address',
  'components/targets/targets-grid.tsx': 'a key for each box, sent with `useSentWith()`',
  'components/theme.tsx': "the theme and the contrast, the person's own",
};

it('no screen sends a key without the companies', () => {
  expect(
    [...found('components', /randomUUID\(/), ...found('screens', /randomUUID\(/)].sort(),
    'send it with useCommand() or useSentWith()',
  ).toEqual(Object.keys(MAKES_AN_ID).sort());
});

/** The actions that take what a screen sends beside its input, and at which place. */
const takers = new Map<string, number>();
for (const path of found('actions', /^'use server'/).map((p) => join(src, p))) {
  const tree = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
  for (const node of tree.statements) {
    if (!ts.isFunctionDeclaration(node) || node.name === undefined) continue;
    const at = node.parameters.findIndex((p) =>
      ['sentWith', 'idempotencyKey'].includes(p.name.getText()),
    );
    if (at >= 0) takers.set(node.name.text, at);
  }
}

/** Calls of those actions that hand nothing at that place: each with why it may. */
const HANDS_NOTHING: Record<string, string> = {};

it('no screen calls a write with nothing beside its input', () => {
  expect(takers.size).toBeGreaterThan(200);
  const bare: string[] = [];
  for (const dir of ['components', 'screens']) {
    for (const file of found(dir, /actions\//)) {
      const text = readFileSync(join(src, file), 'utf8');
      const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      const actions = new Map<string, string>();
      for (const node of tree.statements) {
        const bound = ts.isImportDeclaration(node) ? node.importClause?.namedBindings : undefined;
        if (!ts.isImportDeclaration(node) || bound === undefined || !ts.isNamedImports(bound))
          continue;
        if (!node.moduleSpecifier.getText().includes('/actions/')) continue;
        for (const e of bound.elements) actions.set(e.name.text, (e.propertyName ?? e.name).text);
      }
      const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
          const at = takers.get(actions.get(node.expression.text) ?? '');
          if (at !== undefined && node.arguments.length <= at) {
            bare.push(`${file}: ${node.expression.text}`);
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(tree);
    }
  }
  expect(bare.sort(), 'hand it what useCommand() gives, or useSentWith()').toEqual(
    Object.keys(HANDS_NOTHING).sort(),
  );
});

it('no action leaves out what its screen sent', () => {
  // A salary sheet's file is made right after its version, whose command compared the companies.
  expect(
    found('actions', /commandOptions\(meta\)|\{ client: meta\.client \}/),
    'take what the screen sends (`sentWith`) and hand it to commandOptions() or unkeyedOptions()',
  ).toEqual(['actions/salary-sheets.ts']);
});
