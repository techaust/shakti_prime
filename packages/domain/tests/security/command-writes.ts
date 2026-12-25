import { readdirSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { schema } from '@shakti/db';
import { sqlUse } from '@shakti/db/testing';
import { getTableName, is, Table } from 'drizzle-orm';
import ts from 'typescript';

/**
 * What each command writes, read from the source: the tables its handler inserts into, updates or
 * deletes from, and the `app.*` functions it calls, through every helper it reaches in
 * `packages/domain/src`. A command is judged by what it can reach, so a write added to a shared
 * helper shows up under every command that uses it.
 *
 * It cannot see a write made by another package, by a function handed over as a value the source
 * never names, or by SQL put together from plain strings; a write whose table it cannot name it
 * reports as unread.
 */
const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '../../src');

interface Reach {
  tables: Set<string>;
  functions: Set<string>;
  /** The places it takes a company from the request, not only asks whether one is in it. */
  companies: Set<string>;
  /** Names the declaration uses, to follow: `file#name`, or `file#*` for all a file declares. */
  uses: Set<string>;
}

interface SourceModule {
  /** Local name to `file#name`, for the file's own declarations and its imports. */
  names: Map<string, string>;
  /** Exported name to `file#name`, for re-exports. */
  exports: Map<string, string>;
  stars: string[];
  declarations: Map<string, ts.Node>;
  /** A command's name to the constant that holds it. */
  commands: Map<string, string>;
}

function tableName(key: string): string | undefined {
  const table = (schema as Record<string, unknown>)[key];
  return is(table, Table) ? getTableName(table) : undefined;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((f) => f.isFile() && f.name.endsWith('.ts') && !f.name.endsWith('.test.ts'))
    .map((f) => resolve(f.parentPath, f.name));
}

/** `schema.accounts`, whose table it names; undefined for anything else. */
function schemaTable(node: ts.Expression): string | undefined {
  return ts.isPropertyAccessExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === 'schema'
    ? tableName(node.name.text)
    : undefined;
}

/** The file of `packages/domain/src` a relative import names. */
function target(
  file: string,
  specifier: ts.Expression | undefined,
  files: ReadonlySet<string>,
): string | undefined {
  if (!specifier || !ts.isStringLiteral(specifier) || !specifier.text.startsWith('.')) return;
  const base = resolve(dirname(file), specifier.text);
  return [`${base}.ts`, `${base}/index.ts`].find((f) => files.has(f));
}

function readModule(file: string, files: ReadonlySet<string>): SourceModule {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const found: SourceModule = {
    names: new Map(),
    exports: new Map(),
    stars: [],
    declarations: new Map(),
    commands: new Map(),
  };
  const declare = (name: string, node: ts.Node) => {
    found.declarations.set(name, node);
    found.names.set(name, `${file}#${name}`);
    found.exports.set(name, `${file}#${name}`);
  };
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement)) {
      const from = target(file, statement.moduleSpecifier, files);
      const clause = statement.importClause;
      const bindings = clause?.namedBindings;
      if (from === undefined) continue;
      // `import * as x` and a default: whatever the file declares may be meant.
      if (clause?.name) found.names.set(clause.name.text, `${from}#*`);
      if (bindings && ts.isNamespaceImport(bindings)) {
        found.names.set(bindings.name.text, `${from}#*`);
      }
      if (bindings === undefined || !ts.isNamedImports(bindings)) continue;
      for (const b of bindings.elements) {
        found.names.set(b.name.text, `${from}#${(b.propertyName ?? b.name).text}`);
      }
    } else if (ts.isExportDeclaration(statement)) {
      const from = target(file, statement.moduleSpecifier, files);
      if (from === undefined) continue;
      if (statement.exportClause === undefined) found.stars.push(from);
      else if (ts.isNamespaceExport(statement.exportClause)) {
        found.exports.set(statement.exportClause.name.text, `${from}#*`);
      } else {
        for (const e of statement.exportClause.elements) {
          found.exports.set(e.name.text, `${from}#${(e.propertyName ?? e.name).text}`);
        }
      }
    } else if (ts.isVariableStatement(statement)) {
      for (const d of statement.declarationList.declarations) {
        if (!ts.isIdentifier(d.name)) continue;
        declare(d.name.text, d);
        const command = commandName(d.initializer);
        if (command !== undefined) found.commands.set(command, d.name.text);
      }
    } else if (
      (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) &&
      statement.name
    ) {
      declare(statement.name.text, statement);
    }
  }
  return found;
}

/** The name in `defineCommand({ name: 'module.resource.action', … })`. */
function commandName(node: ts.Expression | undefined): string | undefined {
  if (!node || !ts.isCallExpression(node) || !ts.isIdentifier(node.expression)) return undefined;
  if (node.expression.text !== 'defineCommand') return undefined;
  const [declared] = node.arguments;
  if (!declared || !ts.isObjectLiteralExpression(declared)) return undefined;
  for (const p of declared.properties) {
    if (
      ts.isPropertyAssignment(p) &&
      p.name.getText() === 'name' &&
      ts.isStringLiteral(p.initializer)
    ) {
      return p.initializer.text;
    }
  }
  return undefined;
}

/** `const a = schema.accounts` anywhere in the node: the short names the source gives tables. */
function tableAliases(root: ts.Node): Map<string, Set<string>> {
  const aliases = new Map<string, Set<string>>();
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const table = schemaTable(node.initializer);
      if (table !== undefined) {
        aliases.set(node.name.text, (aliases.get(node.name.text) ?? new Set()).add(table));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(root);
  return aliases;
}

const DRIZZLE_WRITES = ['insert', 'update', 'delete'];

/** The names a file gives a `Map` or a `Set`, whose `delete` writes nothing. */
function collections(root: ts.Node): Set<string> {
  const names = new Set<string>();
  const visit = (node: ts.Node) => {
    if (
      ts.isVariableDeclaration(node) &&
      node.initializer &&
      ts.isNewExpression(node.initializer) &&
      /^(Weak)?(Map|Set)$/.test(node.initializer.expression.getText())
    ) {
      names.add(node.name.getText());
    }
    ts.forEachChild(node, visit);
  };
  visit(root);
  return names;
}

/** `createHash('sha256')…`: a digest is updated, not a table. */
function isDigest(node: ts.Expression): boolean {
  if (!ts.isCallExpression(node)) return false;
  const called = node.expression;
  return ts.isIdentifier(called)
    ? called.text === 'createHash'
    : ts.isPropertyAccessExpression(called) && isDigest(called.expression);
}

/** The request's companies, or the one of them, however the code reaches them. */
const REQUEST_COMPANIES = /^(ctx|context|principal|ctx\.principal)$/;
/** The same, of a parameter: how the code writes the type of what it is handed. */
const REQUEST_TYPES = /(Context|Principal)$/;
/** Checks that only ask whether a company is among the request's, and refuse when it is not. */
const COMPANY_CHECKS = ['assertEntityInScope', 'assertJobCompaniesCovered'];

/**
 * Whether a pattern takes the request apart: `const { entityIds } = ctx`, a handler's own
 * `({ entityIds }, input)`, or either from inside (`const { principal: { entityIds } } = ctx`).
 */
function ofRequest(pattern: ts.BindingPattern): boolean {
  const { parent } = pattern;
  if (ts.isBindingElement(parent)) {
    const from = (parent.propertyName ?? parent.name).getText();
    return REQUEST_COMPANIES.test(from) || ofRequest(parent.parent);
  }
  if (ts.isVariableDeclaration(parent)) {
    return parent.initializer !== undefined && REQUEST_COMPANIES.test(parent.initializer.getText());
  }
  return parent.type !== undefined
    ? REQUEST_TYPES.test(parent.type.getText())
    : ts.isMethodDeclaration(parent.parent) &&
        parent.parent.name.getText() === 'handler' &&
        parent.parent.parameters[0] === parent;
}

/**
 * The text of a place that takes a company from the request: `ctx.activeEntityId`, or
 * `ctx.entityIds` used for anything but asking whether a company is among them; either taken apart
 * from the request (`ofRequest()`), whatever is then done with it; and an audit or timeline row that
 * names no company, which the runner files under the request's one.
 */
function companyFromRequest(n: ts.Node): string | undefined {
  if (ts.isBindingElement(n)) {
    const taken = (n.propertyName ?? n.name).getText();
    return ['activeEntityId', 'entityIds'].includes(taken) && ofRequest(n.parent)
      ? `{ ${taken} } taken apart`
      : undefined;
  }
  if (
    ts.isCallExpression(n) &&
    ts.isPropertyAccessExpression(n.expression) &&
    ['audit', 'activity'].includes(n.expression.name.text) &&
    n.expression.expression.getText() === 'ctx'
  ) {
    const [row] = n.arguments;
    const names =
      row !== undefined &&
      ts.isObjectLiteralExpression(row) &&
      row.properties.some((p) => p.name?.getText() === 'entityId' || ts.isSpreadAssignment(p));
    return names ? undefined : `${n.expression.getText()} names no company`;
  }
  if (!ts.isPropertyAccessExpression(n) || !REQUEST_COMPANIES.test(n.expression.getText())) return;
  if (n.name.text === 'activeEntityId') return n.getText();
  if (n.name.text !== 'entityIds') return undefined;
  const { parent } = n;
  if (
    ts.isPropertyAccessExpression(parent) &&
    parent.name.text === 'includes' &&
    ts.isCallExpression(parent.parent)
  ) {
    return undefined;
  }
  if (ts.isCallExpression(parent) && COMPANY_CHECKS.includes(parent.expression.getText())) return;
  return (ts.isCallExpression(parent) || ts.isElementAccessExpression(parent) ? parent : n)
    .getText()
    .replaceAll(/\s+/g, ' ');
}

/** Every such place in a piece of source, for the test of what the scan sees. */
export function companiesFromRequest(source: string): string[] {
  const found: string[] = [];
  const visit = (n: ts.Node) => {
    const taken = companyFromRequest(n);
    if (taken !== undefined) found.push(taken);
    ts.forEachChild(n, visit);
  };
  visit(ts.createSourceFile('source.ts', source, ts.ScriptTarget.Latest, true));
  return found;
}

export interface CommandWrites {
  tables: Set<string>;
  functions: Set<string>;
  /**
   * Where it takes a company from the request itself (`companyFromRequest()`), as `file: text`: what
   * such a command writes follows the company in view, not one its caller named.
   */
  companies: Set<string>;
}

export interface ScannedCommands {
  commands: Map<string, CommandWrites>;
  /** Writes whose table the scan could not name: `file: text`. None may stay unread. */
  unread: string[];
}

export function scanCommandWrites(): ScannedCommands {
  const files = new Set(sourceFiles(SRC));
  const modules = new Map([...files].map((f) => [f, readModule(f, files)]));
  const unread: string[] = [];
  const reaches = new Map<string, Reach>();

  const locate = (id: string, seen = new Set<string>()): string | undefined => {
    if (seen.has(id)) return undefined;
    seen.add(id);
    const at = id.lastIndexOf('#');
    const file = id.slice(0, at);
    const name = id.slice(at + 1);
    const mod = modules.get(file);
    if (!mod) return undefined;
    if (name === '*' || mod.declarations.has(name)) return id;
    const next = mod.exports.get(name) ?? mod.names.get(name);
    if (next !== undefined) return locate(next, seen);
    for (const star of mod.stars) {
      const found = locate(`${star}#${name}`, seen);
      if (found !== undefined) return found;
    }
    return undefined;
  };

  const reachOf = (id: string): Reach => {
    const known = reaches.get(id);
    if (known) return known;
    const at = id.lastIndexOf('#');
    const file = id.slice(0, at);
    const mod = modules.get(file);
    const node = mod?.declarations.get(id.slice(at + 1));
    const reach: Reach = {
      tables: new Set(),
      functions: new Set(),
      companies: new Set(),
      uses: new Set(),
    };
    reaches.set(id, reach);
    if (mod && id.endsWith('#*')) {
      for (const name of mod.exports.keys()) reach.uses.add(locate(`${file}#${name}`) ?? id);
      for (const star of mod.stars) reach.uses.add(`${star}#*`);
      return reach;
    }
    if (!mod || !node) return reach;
    // The declaration's own short names win over another declaration's of the same file.
    const aliases = new Map([...tableAliases(node.getSourceFile()), ...tableAliases(node)]);
    const plain = collections(node.getSourceFile());
    const tablesOf = (arg: ts.Expression): string[] => {
      const table = schemaTable(arg);
      if (table !== undefined) return [table];
      return ts.isIdentifier(arg) ? [...(aliases.get(arg.text) ?? [])] : [];
    };
    const unnamed = (n: ts.Node) => unread.push(`${file}: ${n.getText().slice(0, 80)}`);
    /** A statement as text: a table put into it by its name, any other value as a gap. */
    const statement = (t: ts.TemplateLiteral): string =>
      ts.isNoSubstitutionTemplateLiteral(t)
        ? t.text
        : t.head.text +
          t.templateSpans
            .map(({ expression, literal }) => {
              const [table, other] = tablesOf(expression);
              return `${table === undefined || other !== undefined ? ' ? ' : `"${table}"`}${literal.text}`;
            })
            .join('');
    const readSql = (text: string): string[] => {
      const used = sqlUse(text);
      for (const t of used.tables) reach.tables.add(t);
      for (const c of used.calls) if (c.startsWith('app.')) reach.functions.add(c.slice(4));
      return used.unread;
    };
    const visit = (n: ts.Node) => {
      const taken = companyFromRequest(n);
      if (taken !== undefined) reach.companies.add(`${relative(SRC, file)}: ${taken}`);
      if (ts.isCallExpression(n)) {
        const [arg] = n.arguments;
        const called = n.expression;
        const method = ts.isPropertyAccessExpression(called)
          ? called.name.text
          : ts.isElementAccessExpression(called) && ts.isStringLiteral(called.argumentExpression)
            ? called.argumentExpression.text
            : undefined;
        if (arg && method !== undefined && DRIZZLE_WRITES.includes(method)) {
          const tables = tablesOf(arg);
          for (const t of tables) reach.tables.add(t);
          // Whatever the transaction is called: only what is plainly no table goes unreported.
          const on = (called as ts.PropertyAccessExpression | ts.ElementAccessExpression)
            .expression;
          if (tables.length === 0 && !isDigest(on) && !plain.has(on.getText())) unnamed(n);
        }
        if (called.kind === ts.SyntaxKind.ImportKeyword) {
          const from = arg && target(file, arg, files);
          if (from !== undefined) reach.uses.add(`${from}#*`);
          else if (!arg || !ts.isStringLiteral(arg) || arg.text.startsWith('.')) unnamed(n);
        }
      }
      if (ts.isTaggedTemplateExpression(n)) {
        if (readSql(statement(n.template)).length > 0) unnamed(n);
      } else if (ts.isStringLiteralLike(n) && !ts.isTaggedTemplateExpression(n.parent)) {
        readSql(n.text);
      } else if (ts.isTemplateExpression(n) && !ts.isTaggedTemplateExpression(n.parent)) {
        readSql(statement(n));
      }
      if (ts.isIdentifier(n)) {
        const used = mod.names.get(n.text);
        const declared = used === undefined ? undefined : locate(used);
        if (declared !== undefined && declared !== id) reach.uses.add(declared);
      }
      ts.forEachChild(n, visit);
    };
    visit(node);
    return reach;
  };

  const commands = new Map<string, CommandWrites>();
  for (const [file, mod] of modules) {
    for (const [name, constant] of mod.commands) {
      const total: CommandWrites = {
        tables: new Set(),
        functions: new Set(),
        companies: new Set(),
      };
      const seen = new Set<string>();
      const waiting = [`${file}#${constant}`];
      for (let id = waiting.pop(); id !== undefined; id = waiting.pop()) {
        if (seen.has(id)) continue;
        seen.add(id);
        const reach = reachOf(id);
        reach.tables.forEach((t) => total.tables.add(t));
        reach.functions.forEach((f) => total.functions.add(f));
        reach.companies.forEach((c) => total.companies.add(c));
        waiting.push(...reach.uses);
      }
      commands.set(name, total);
    }
  }
  return { commands, unread: [...new Set(unread)].sort() };
}
