import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * `actionFailure()` hands a screen the `field` a domain error names itself, and nothing else of its
 * details. So every error that sets a detail of that name is listed here: a detail called `field`
 * for another purpose would start to reach a screen. Read from the source of the domain, the
 * contracts, the database layer and the web app: each `new DomainError(…)`, the details a state
 * machine's guard or a check answers (`details: { … }`), and the facts read from a database refusal.
 */

const ROOT = join(import.meta.dirname, '../../../..');
const SOURCES = [
  'packages/domain/src',
  'packages/contracts/src',
  'packages/db/src',
  'apps/web/src',
];

/** Where a refusal names the input it is about, and how it does. */
const NAMES_A_FIELD = [
  // The days of a dealer who has none, which the release of a held order asks for.
  "packages/domain/src/commands/sales/dealer-credit.ts: field: 'creditDays'",
  // The file the caller gives, by the path the command names (`expenses.ts`, a claim's line).
  'packages/domain/src/files/own-upload.ts: { field }',
  // The quantity of a pick, a count or a movement, where it is a part of a piece.
  "packages/domain/src/stock/whole-pieces.ts: field: 'qty'",
  // A claim's line whose receipt is on another spend already.
  'packages/domain/src/commands/finance/expenses.ts: { field }',
  // An invitation to an email address somebody of the group has already.
  "packages/domain/src/commands/admin/invite-user.ts: field: 'email'",
  // A company's GSTIN that another company of the group has.
  "packages/domain/src/commands/org/update-entity.ts: field: 'gstin'",
  // A claim's line of a day still to come.
  'packages/domain/src/commands/finance/expenses.ts: field: `lines.${String(position)}.spentOn`',
  // A claim's line whose project the person does not read.
  'packages/domain/src/commands/finance/expenses.ts: field: `lines.${String(position)}.projectId`',
];

/**
 * Details taken from elsewhere, each read by another case below or set by an error or a guard this
 * scan reads itself: an error thrown again with more to say, a guard's own details, the facts of a
 * database refusal, a constant with its reason alone.
 */
const TAKEN_FROM = new Set([
  'error.details',
  'failure.details',
  'facts(failure.detail)',
  'factsOf(failure.detail)',
  'SUBJECT_MISSING',
  'undefined',
]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const withoutBrackets = (node: ts.Expression): ts.Expression =>
  ts.isParenthesizedExpression(node) || ts.isAsExpression(node)
    ? withoutBrackets(node.expression)
    : node;

/** What the scan finds in one file: the `field`s set, and the details it cannot read there. */
function readDetails(text: string, name: string) {
  const file = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true);
  const fields: string[] = [];
  const unread: string[] = [];
  const facts: string[] = [];

  function details(given: ts.Expression) {
    const node = withoutBrackets(given);
    if (ts.isConditionalExpression(node)) {
      details(node.whenTrue);
      details(node.whenFalse);
      return;
    }
    if (!ts.isObjectLiteralExpression(node)) {
      if (!TAKEN_FROM.has(node.getText())) unread.push(node.getText());
      return;
    }
    for (const property of node.properties) {
      if (ts.isSpreadAssignment(property)) details(property.expression);
      else if (property.name.getText().replace(/['"`[\]]/g, '') === 'field') {
        fields.push(ts.isShorthandPropertyAssignment(property) ? '{ field }' : property.getText());
      }
    }
  }

  function visit(node: ts.Node) {
    if (ts.isNewExpression(node) && node.expression.getText() === 'DomainError') {
      const given = node.arguments?.[2];
      if (given !== undefined) details(given);
    }
    if (ts.isObjectLiteralExpression(node)) {
      const named = (name: string) => node.properties.find((p) => p.name?.getText() === name);
      const given = named('details');
      if (given !== undefined && named('reason') !== undefined) {
        if (ts.isPropertyAssignment(given)) details(given.initializer);
        else unread.push(given.getText());
      }
    }
    if (
      ts.isVariableDeclaration(node) &&
      /^(FACTS|SUBJECT_MISSING)$/.test(node.name.getText()) &&
      node.initializer !== undefined
    ) {
      facts.push(node.initializer.getText());
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return { fields, unread, facts };
}

describe('the field a domain error names (actionFailure)', () => {
  const found = SOURCES.flatMap((dir) => sourceFiles(join(ROOT, dir))).map((path) => {
    const name = relative(ROOT, path).replaceAll('\\', '/');
    return { name, ...readDetails(readFileSync(path, 'utf8'), name) };
  });

  it('is set only where a refusal names the input it is about', () => {
    expect(found.flatMap((f) => f.fields.map((field) => `${f.name}: ${field}`)).sort()).toEqual(
      [...NAMES_A_FIELD].sort(),
    );
  });

  it('is in no detail the scan cannot read', () => {
    expect(found.flatMap((f) => f.unread.map((text) => `${f.name}: ${text}`))).toEqual([]);
  });

  it('is in no fact of a database refusal, nor in a constant given as the details', () => {
    const facts = found.flatMap((f) => f.facts);
    expect(facts.length).toBeGreaterThanOrEqual(5);
    for (const text of facts) expect(text).not.toMatch(/\bfield\b/);
  });

  it('is found however it is written', () => {
    const cases: readonly [string, number, number][] = [
      ["new DomainError('conflict', 'x', { reason: 'a', field: 'b' })", 1, 0],
      ["new DomainError('conflict', 'x', { reason: 'a', field })", 1, 0],
      ["new DomainError('conflict', 'x', { 'field': id })", 1, 0],
      ["new DomainError('conflict', 'x', { ...(f === undefined ? {} : { field: f }) })", 1, 0],
      ["new DomainError('conflict', 'x', f ? { field: f } : undefined)", 1, 0],
      ["const answer = { reason: 'a', details: { field: row.id } };", 1, 0],
      ["const answer = { reason: 'a', details };", 0, 1],
      ["new DomainError('conflict', 'x', { reason: 'a', ...more })", 0, 1],
      ["new DomainError('conflict', 'x', more)", 0, 1],
      ["new DomainError('conflict', 'x', { reason: 'field' })", 0, 0],
    ];
    for (const [text, fields, unread] of cases) {
      const read = readDetails(text, 'case.ts');
      expect([read.fields.length, read.unread.length], text).toEqual([fields, unread]);
    }
  });
});
