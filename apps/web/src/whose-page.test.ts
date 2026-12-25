import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * Two people at one browser (docs/07-security.md §3.1): a page drawn for the first sends when the
 * second has signed in. These read the source, so that a new action, call or route that goes round
 * the refusal fails until it says whose page it comes from, or stands here with why it need not.
 * What the refusal does is tested on Postgres: `tests/whose-page.test.ts` and
 * `packages/domain/tests/security/company-of-a-write.test.ts`.
 */

const SRC = import.meta.dirname;
const FILES = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter(
  (f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f),
);
const sources = new Map(
  FILES.map((f) => {
    const kind = f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const text = readFileSync(join(SRC, f), 'utf8');
    return [f, ts.createSourceFile(f, text, ts.ScriptTarget.Latest, true, kind)] as const;
  }),
);

const walk = (node: ts.Node, visit: (node: ts.Node) => void) => {
  visit(node);
  ts.forEachChild(node, (child) => {
    walk(child, visit);
  });
};
const says = (file: ts.SourceFile, directive: string) => {
  const [head] = file.statements;
  return (
    head !== undefined &&
    ts.isExpressionStatement(head) &&
    ts.isStringLiteral(head.expression) &&
    head.expression.text === directive
  );
};
/** What a node stands in, from itself to its file. */
const around = (node: ts.Node): ts.Node[] =>
  ts.isSourceFile(node) ? [node] : [node, ...around(node.parent)];
/** The name of the function declaration a node stands in. */
const within = (node: ts.Node): string =>
  around(node).find(ts.isFunctionDeclaration)?.name?.text ?? '';
const oneLine = (node: ts.Node) => node.getText().replaceAll(/\s+/g, ' ');

const ACTIONS = [...sources].filter(([f, s]) => f.startsWith('actions/') && says(s, 'use server'));

/** The actions, and the place of what the page sends beside the input among their parameters. */
const BESIDE = new Map<string, number>();
for (const [, source] of ACTIONS) {
  for (const s of source.statements) {
    if (!ts.isFunctionDeclaration(s) || s.name === undefined) continue;
    if (!s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
    BESIDE.set(
      s.name.text,
      s.parameters.findIndex((p) => /^(idempotencyKey|sentWith)$/.test(p.name.getText())),
    );
  }
}

/** Every file the browser loads: what says 'use client', and what such a file imports. */
const CLIENT = (() => {
  const found = new Set<string>();
  const waiting = [...sources].filter(([, s]) => says(s, 'use client')).map(([file]) => file);
  for (let file = waiting.pop(); file !== undefined; file = waiting.pop()) {
    if (found.has(file) || file.startsWith('actions/')) continue;
    found.add(file);
    for (const s of sources.get(file)?.statements ?? []) {
      if (!ts.isImportDeclaration(s) || !ts.isStringLiteral(s.moduleSpecifier)) continue;
      if (s.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword) continue;
      const base = join('/', dirname(file), s.moduleSpecifier.text).slice(1);
      const target = [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((f) => sources.has(f));
      if (s.moduleSpecifier.text.startsWith('.') && target !== undefined) waiting.push(target);
    }
  }
  return found;
})();

/** The actions a file imports, by the name it gives them. */
const actionsIn = (source: ts.SourceFile): Map<string, string> => {
  const imported = new Map<string, string>();
  for (const s of source.statements) {
    if (!ts.isImportDeclaration(s) || !s.moduleSpecifier.getText().includes('/actions/')) continue;
    const names = s.importClause?.namedBindings;
    if (names === undefined || !ts.isNamedImports(names)) continue;
    for (const e of names.elements) {
      const action = (e.propertyName ?? e.name).text;
      if (BESIDE.has(action)) imported.set(e.name.text, action);
    }
  }
  return imported;
};

describe('an action that runs a command', () => {
  /** Commands an action runs with other options than what its page sent, and why. */
  const OTHERWISE: Record<string, string> = {
    'actions/calling.ts: planCall':
      'the platform records a check of the DND register for the lead, in its own name',
    'actions/salary-sheets.ts: storeWorkbook':
      'takes the options of its two callers, which have refused by then',
  };

  it('passes on what its page sent beside the input, whose it is with it', () => {
    const otherwise = new Set<string>();
    for (const [file, source] of ACTIONS) {
      walk(source, (node) => {
        if (!ts.isCallExpression(node) || node.expression.getText() !== 'executeCommand') return;
        const options = node.arguments[4];
        let given = options === undefined ? '' : oneLine(options);
        if (options !== undefined && ts.isIdentifier(options)) {
          // `const options = commandOptions(meta, sentWith);` earlier in the action.
          walk(source, (n) => {
            if (
              ts.isVariableDeclaration(n) &&
              n.name.getText() === given &&
              within(n) === within(node)
            ) {
              given = n.initializer === undefined ? '' : oneLine(n.initializer);
            }
          });
        }
        if (!/\b(command|unkeyed)Options\([^()]*(\(\))?, (idempotencyKey|sentWith)\)/.test(given)) {
          otherwise.add(`${file}: ${within(node)}`);
        }
      });
    }
    expect([...otherwise].sort()).toEqual(Object.keys(OTHERWISE).sort());
  });

  it('is asked with it by every screen', () => {
    const without: string[] = [];
    for (const [file, source] of sources) {
      if (file.startsWith('actions/')) continue;
      const imported = actionsIn(source);
      walk(source, (node) => {
        if (!ts.isCallExpression(node)) return;
        const action = imported.get(node.expression.getText());
        const place = action === undefined ? -1 : (BESIDE.get(action) ?? -1);
        if (place < 0) return;
        const beside = node.arguments[place];
        // `sentWith()` of `useSentWith()`, or what `useCommand()` handed on under one of these names.
        if (
          beside === undefined ||
          !/^(sentWith\(\)|beside|key|idempotencyKey)$/.test(beside.getText())
        ) {
          without.push(`${file}: ${oneLine(node)}`);
        }
      });
    }
    expect(without, 'send it by useCommand(), or with useSentWith()').toEqual([]);
  });
});

describe('what a screen reads by an action', () => {
  /** What hands an answer on only when it is for the person whose page this is. */
  const HELD = /^(settle|useCommand|useScopedList|useOpenFile|load|checkProgress)$/;
  /** Reads and forms outside these, and why none shows one person what is another's. */
  const OUTSIDE: Record<string, string> = {
    'components/auth/code-form.tsx: verifyBackupCode': 'signing in',
    'components/auth/code-form.tsx: verifyTwoFactor': 'signing in',
    'components/auth/enrol-form.tsx: beginTwoFactor': 'signing in',
    'components/auth/enrol-form.tsx: verifyTwoFactor': 'signing in',
    'components/auth/forgot-password-form.tsx: requestNewPassword': 'signing in',
    'components/auth/home-forms.tsx: changePassword': 'its answer is a word, and tells the frame',
    'components/auth/set-password-form.tsx: setPassword': 'signing in',
    'components/auth/sign-in-form.tsx: signIn': 'signing in',
    'components/procurement/compare-screen.tsx: compareQuotes':
      'read by useQuery() in the two places that call query()',
    'components/shell/profile-menu.tsx: signOut': 'signing out',
    'components/shell/use-company-switch.ts: switchEntity':
      'its answer is a word, and tells the frame',
    'components/shell/use-other-person.ts: signedInNow': 'asks who it is, to say it on the cover',
    'components/tally/tally-connectors-screen.tsx: retireTallyConnectorKey':
      "sent by the question's useCommand()",
    'components/tally/tally-connectors-screen.tsx: revokeTallyConnector':
      "sent by the question's useCommand()",
    'components/tally/tally-connectors-screen.tsx: unmapTallyCompany':
      "sent by the question's useCommand()",
  };

  it('goes through settle(), which drops what was read for somebody else', () => {
    const outside = new Set<string>();
    for (const [file, source] of sources) {
      if (!CLIENT.has(file)) continue;
      const imported = actionsIn(source);
      // `const { load: ask } = useQuery()` and `const reload = page.load`.
      const loads = new Set<string>();
      walk(source, (node) => {
        if (ts.isBindingElement(node) && node.propertyName?.getText() === 'load') {
          loads.add(node.name.getText());
        }
        if (
          ts.isVariableDeclaration(node) &&
          node.initializer?.getText().endsWith('.load') === true
        ) {
          loads.add(node.name.getText());
        }
      });
      walk(source, (node) => {
        if (!ts.isIdentifier(node) || !imported.has(node.text)) return;
        const { parent } = node;
        // Handed on by name (`sign = openFile`): held where it is called.
        if (!ts.isCallExpression(parent)) return;
        const held = around(parent).some((at) => {
          if (!ts.isCallExpression(at) || at.expression === node) return false;
          const by = at.expression.getText().split('.').at(-1) ?? '';
          return HELD.test(by) || loads.has(by);
        });
        if (held) return;
        outside.add(`${file}: ${imported.get(node.text) ?? ''}`);
      });
    }
    expect([...outside].sort(), 'read it by useQuery(), or in settle()').toEqual(
      Object.keys(OUTSIDE).sort(),
    );
  });
});

describe('what goes by the browser’s sign-in without an action', () => {
  /** Every place that asks who is signed in on the browser, and how it holds a page to its person. */
  const ASKS: Record<string, string> = {
    'actions/signed-in.ts': 'the name of whoever is signed in, for the cover',
    'actions/support.ts': 'signedIn(): the actions, above',
    'actions/admin.ts': 'the id of the sign-in in use, beside signedIn()',
    'actions/auth.ts': 'signing in; a new password and the company switch call assertOwnForm()',
    'actions/catalogue.ts': 'the companies of the caller, beside signedIn()',
    'actions/company.ts': 'the companies of the caller, beside signedIn()',
    'actions/record-place.ts': 'the companies of the caller, beside signedIn()',
    'actions/salary-sheets.ts': 'the name of the company, beside signedIn()',
    'actions/sign-ins.ts': 'the id of the sign-in in use, beside signedIn()',
    'app/(bos)/layout.tsx': 'draws the frame, and says for whom',
    'app/(public)/sign-in/page.tsx': 'no page of a person',
    'app/(public)/two-factor/page.tsx': 'no page of a person',
    'app/api/v1/admin/integrations/replay/route.ts': 'no page calls it',
    'app/api/v1/admin/integrations/route.ts': 'no page calls it',
    'app/api/v1/calls/ringing/route.ts':
      'the ticket names the person, who must be the one signed in',
    'app/api/v1/realtime/token/route.ts': 'isDrawnFor()',
    'ask/route-deps.ts': 'asOpenedFor()',
    'auth/download-caller.ts':
      'the files by address: the salary sheet says whose page it is on, an order is not in the trail',
    'components/shell/drawn-for.tsx': 'says for whom a page was drawn',
    'field-capture/route-deps.ts': 'the field app’s; no page calls it',
    'files/route-deps.ts': 'the field app’s; the pages upload by startUpload()',
    'screens/access.ts': 'a page, drawn for whoever is signed in',
    'screens/settings-access.ts': 'a page, as above',
    'voice/route-deps.ts': 'asOpenedFor()',
  };

  it('stands here with what holds it', () => {
    const asks = [...sources].flatMap(([file, source]) => {
      if (file === 'auth/current-principal.ts' || file === 'auth/company-in-view.ts') return [];
      return source.statements.some(
        (s) =>
          ts.isImportDeclaration(s) &&
          /\b(current(Principal|Session)|resolveSessionPrincipal)/.test(
            s.importClause?.getText() ?? '',
          ),
      )
        ? [file]
        : [];
    });
    expect(asks.sort()).toEqual(Object.keys(ASKS).sort());
  });

  it('says whose page it comes from in every call a screen makes by itself', () => {
    const calls = [...sources].flatMap(([file, source]) => {
      const found: string[] = [];
      walk(source, (node) => {
        if (
          !ts.isCallExpression(node) ||
          !/^(fetch|fetcher|sendBeacon)$/.test(node.expression.getText())
        )
          return;
        const [address] = node.arguments;
        if (address === undefined || !/^['"`]\/api\//.test(address.getText())) return;
        if (!/openedForHeader\(|headerNow\(|RINGING_TICKET_HEADER/.test(node.getText())) {
          found.push(`${file}: ${address.getText()}`);
        }
      });
      return found;
    });
    expect(calls, 'send openedForHeader() or headerNow()').toEqual([]);
  });
});
