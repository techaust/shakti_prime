import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { schema } from '@shakti/db';
import { getTableName, is, Table } from 'drizzle-orm';
import ts from 'typescript';

/**
 * What each command writes, read from the source: the tables its handler inserts into, updates or
 * deletes from, and the `app.*` functions it calls, through every helper it reaches in
 * `packages/domain/src`. A command is judged by what it can reach, so a write added to a shared
 * helper shows up under every command that uses it.
 */
const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '../../src');

interface Reach {
  tables: Set<string>;
  functions: Set<string>;
  /** Names the declaration uses, to follow: `file#name`. */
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

const SQL_WRITE =
  /\b(?:insert\s+into|update|delete\s+from|merge\s+into)\s+(?:only\s+)?(?:public\.)?([a-z][a-z_0-9]*)/gi;
const SQL_CALL = /\bapp\.([a-z][a-z_0-9]*)\s*\(/g;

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
  const target = (specifier: ts.Expression | undefined): string | undefined => {
    if (!specifier || !ts.isStringLiteral(specifier) || !specifier.text.startsWith('.')) return;
    const base = resolve(dirname(file), specifier.text);
    return [`${base}.ts`, `${base}/index.ts`].find((f) => files.has(f));
  };
  const declare = (name: string, node: ts.Node) => {
    found.declarations.set(name, node);
    found.names.set(name, `${file}#${name}`);
    found.exports.set(name, `${file}#${name}`);
  };
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement)) {
      const from = target(statement.moduleSpecifier);
      const bindings = statement.importClause?.namedBindings;
      if (from === undefined || bindings === undefined || !ts.isNamedImports(bindings)) continue;
      for (const b of bindings.elements) {
        found.names.set(b.name.text, `${from}#${(b.propertyName ?? b.name).text}`);
      }
    } else if (ts.isExportDeclaration(statement)) {
      const from = target(statement.moduleSpecifier);
      if (from === undefined) continue;
      if (statement.exportClause === undefined) found.stars.push(from);
      else if (ts.isNamedExports(statement.exportClause)) {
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

/** `const a = schema.accounts` anywhere in the file: the short names the source gives tables. */
function tableAliases(root: ts.Node): Map<string, string> {
  const aliases = new Map<string, string>();
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const table = schemaTable(node.initializer);
      if (table !== undefined) aliases.set(node.name.text, table);
    }
    ts.forEachChild(node, visit);
  };
  visit(root);
  return aliases;
}

export interface CommandWrites {
  tables: Set<string>;
  functions: Set<string>;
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
    if (mod.declarations.has(name)) return id;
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
    const reach: Reach = { tables: new Set(), functions: new Set(), uses: new Set() };
    reaches.set(id, reach);
    if (!mod || !node) return reach;
    // The declaration's own short names win over another declaration's of the same file.
    const aliases = new Map([...tableAliases(node.getSourceFile()), ...tableAliases(node)]);
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
        const method = n.expression.name.text;
        const [arg] = n.arguments;
        if (arg && n.arguments.length === 1 && ['insert', 'update', 'delete'].includes(method)) {
          const table =
            schemaTable(arg) ?? (ts.isIdentifier(arg) ? aliases.get(arg.text) : undefined);
          const on = n.expression.expression.getText();
          if (table !== undefined) reach.tables.add(table);
          else if (/(^|\.)tx$/.test(on)) unread.push(`${file}: ${n.getText().slice(0, 80)}`);
        }
      }
      if (ts.isStringLiteralLike(n) || ts.isTemplateExpression(n)) {
        const text = n.getText();
        for (const m of text.matchAll(SQL_WRITE)) if (m[1]) reach.tables.add(m[1].toLowerCase());
        for (const m of text.matchAll(SQL_CALL)) if (m[1]) reach.functions.add(m[1]);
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
      const total: CommandWrites = { tables: new Set(), functions: new Set() };
      const seen = new Set<string>();
      const waiting = [`${file}#${constant}`];
      for (let id = waiting.pop(); id !== undefined; id = waiting.pop()) {
        if (seen.has(id)) continue;
        seen.add(id);
        const reach = reachOf(id);
        reach.tables.forEach((t) => total.tables.add(t));
        reach.functions.forEach((f) => total.functions.add(f));
        waiting.push(...reach.uses);
      }
      commands.set(name, total);
    }
  }
  return { commands, unread: [...new Set(unread)].sort() };
}
