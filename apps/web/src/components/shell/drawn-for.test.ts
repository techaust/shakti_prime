import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// The company in view is a cookie every tab shares, so a page can come for another company than the
// frame round it names (docs/07-security.md §3.1). `Page` says which one it was drawn for; a page
// whose client screen draws its own header says it with `DrawnFor`. And the frame says it to every
// form: without its provider nothing fails to compile, and no save says which company it is for.

const src = join(import.meta.dirname, '..', '..');
const shell = join(src, 'components', 'shell');
/** What draws a page's header, and does not say for whom. */
const HEADERS = ['page-layout.tsx', 'form-page.tsx'].map((name) => join(shell, name));

interface Source {
  tree: ts.SourceFile;
  /**
   * The files it brings, now or with `import()`, and the names it gives what they export; `on`:
   * it hands them on, as `export const Form = dynamic(() => import('./form')…)` does.
   */
  brings: { file: string; names: Set<string>; on: boolean }[];
}
const sources = new Map<string, Source>();

function sourceOf(path: string): Source {
  const known = sources.get(path);
  if (known !== undefined) return known;
  const tree = ts.createSourceFile(
    path,
    readFileSync(path, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const brings: Source['brings'] = [];
  const bring = (specifier: string, names: Iterable<string>, on = false) => {
    if (!specifier.startsWith('.')) return;
    const base = resolve(dirname(path), specifier);
    const file = [`${base}.tsx`, `${base}.ts`].find((p) => existsSync(p));
    if (file !== undefined) brings.push({ file, names: new Set(names), on });
  };
  const visit = (node: ts.Node, holder: string | undefined, on: boolean) => {
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] !== undefined &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      // `const Form = onDemand(() => import('./form')…)`: what is drawn has the constant's name.
      bring(node.arguments[0].text, holder === undefined ? [] : [holder], on);
    }
    ts.forEachChild(node, (child) => {
      visit(child, holder, on);
    });
  };
  for (const node of tree.statements) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause;
      if (clause?.phaseModifier === ts.SyntaxKind.TypeKeyword) continue;
      const bound = clause?.namedBindings;
      const named =
        bound !== undefined && ts.isNamedImports(bound)
          ? bound.elements.filter((e) => !e.isTypeOnly).map((e) => e.name.text)
          : [];
      const whole = clause?.name === undefined ? [] : [clause.name.text];
      if (named.length + whole.length > 0) bring(node.moduleSpecifier.text, [...named, ...whole]);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier !== undefined) {
      if (!node.isTypeOnly) bring((node.moduleSpecifier as ts.StringLiteral).text, [], true);
    } else if (ts.isVariableStatement(node)) {
      const on = node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) === true;
      for (const d of node.declarationList.declarations) visit(d, d.name.getText(), on);
    } else visit(node, undefined, false);
  }
  const found = { tree, brings };
  sources.set(path, found);
  return found;
}

const tagOf = (node: ts.Node): string =>
  ts.isJsxElement(node)
    ? node.openingElement.tagName.getText()
    : ts.isJsxSelfClosingElement(node)
      ? node.tagName.getText()
      : '';

const quiet = new Map<string, boolean>();
/** Whether a file draws a page's header, itself or in a part it brings, and says for whom nowhere. */
function drawsQuietly(path: string): boolean {
  if (HEADERS.includes(path)) return true;
  const known = quiet.get(path);
  if (known !== undefined) return known;
  quiet.set(path, false);
  const { tree, brings } = sourceOf(path);
  const names = new Set(
    brings.filter(({ file }) => drawsQuietly(file)).flatMap((b) => [...b.names]),
  );
  let found = brings.some(({ file, on }) => on && drawsQuietly(file));
  const visit = (node: ts.Node) => {
    const tag = tagOf(node);
    // `Page` and `DrawnFor` say it for everything in them.
    if (tag === 'Page' || tag === 'DrawnFor') return;
    if (names.has(tag)) found = true;
    ts.forEachChild(node, visit);
  };
  visit(tree);
  quiet.set(path, found);
  return found;
}

const pages = readdirSync(join(src, 'app', '(bos)'), { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && f.name === 'page.tsx')
  .map((f) => join(f.parentPath, f.name));
const saysIt = (path: string, seen = new Set<string>()): boolean => {
  if (seen.has(path)) return false;
  seen.add(path);
  const { tree, brings } = sourceOf(path);
  return (
    /<(?:Page|DrawnFor)\b/.test(tree.text) ||
    brings.some(
      ({ file }) => file.endsWith('.tsx') && !HEADERS.includes(file) && saysIt(file, seen),
    )
  );
};
/** A page that shows nothing of its own, since it leads on to another address: no element in it. */
function leadsOn(path: string): boolean {
  const draws = (node: ts.Node): boolean =>
    tagOf(node) !== '' ||
    ts.isJsxFragment(node) ||
    (ts.forEachChild(node, (child) => draws(child) || undefined) ?? false);
  const { tree } = sourceOf(path);
  return !draws(tree) && /\bredirect\(/.test(tree.text);
}

describe('every page of the BOS says which companies it was drawn for', () => {
  const named = (paths: readonly string[]) =>
    paths.map((path) => relative(join(src, 'app', '(bos)'), path)).sort();

  it('is drawn with Page or DrawnFor, by itself or in a part it brings', () => {
    expect(pages.length).toBeGreaterThan(190);
    expect(named(pages.filter((path) => !leadsOn(path) && !saysIt(path)))).toEqual([]);
  });

  it('also where a screen, a form or a part fetched later draws the header itself', () => {
    expect(named(pages.filter(drawsQuietly)), 'stand <DrawnFor> round what draws it').toEqual([]);
  });

  it('is seen through files, through import(), and only outside Page and DrawnFor', () => {
    // The layout is in the client screen, or one file further.
    expect(drawsQuietly(join(src, 'components', 'orders', 'order-builder.tsx'))).toBe(true);
    expect(drawsQuietly(join(src, 'components', 'orders', 'order-form.tsx'))).toBe(true);
    expect(drawsQuietly(join(src, 'components', 'users', 'person-forms.ts'))).toBe(true);
    expect(drawsQuietly(join(shell, 'page.tsx'))).toBe(false);
  });
});

it('the frame tells every form and every page which companies are in view', () => {
  expect(readFileSync(join(src, 'app/(bos)/layout.tsx'), 'utf8')).toMatch(
    /<CompaniesInViewProvider companies=\{principal\.entityIds\}>\s*<AppShell[\s\S]*\{children\}[\s\S]*<\/AppShell>\s*<\/CompaniesInViewProvider>/,
  );
});
