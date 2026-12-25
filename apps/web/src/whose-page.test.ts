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
    const source = sources.get(file);
    if (source === undefined || found.has(file) || file.startsWith('actions/')) continue;
    found.add(file);
    const from = file;
    const follow = (specifier: ts.Node | undefined) => {
      if (specifier === undefined || !ts.isStringLiteral(specifier)) return;
      if (!specifier.text.startsWith('.')) return;
      const base = join('/', dirname(from), specifier.text).slice(1);
      const target = [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((f) => sources.has(f));
      if (target !== undefined) waiting.push(target);
    };
    walk(source, (node) => {
      if (ts.isImportDeclaration(node)) {
        if (node.importClause?.phaseModifier !== ts.SyntaxKind.TypeKeyword) {
          follow(node.moduleSpecifier);
        }
      } else if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword
      ) {
        follow(node.arguments[0]);
      }
    });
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

/** Whether a file's code (its words left out) uses one of these names, however it came by it. */
const uses = (source: ts.SourceFile, names: RegExp): boolean => {
  let found = false;
  walk(source, (node) => {
    if (ts.isIdentifier(node) && names.test(node.text)) found = true;
  });
  return found;
};

describe('a command run outside the actions', () => {
  /** Every other file that runs one, but the workers', and for whom. */
  const RUNS: Record<string, string> = {
    'app/(bos)/hr/salary-sheets/[month]/file/route.ts': 'its address says whose page it is on',
    'field-capture/routes.ts': 'the field app',
    'files/uploads.ts': 'with the options of whoever calls it: the actions, or the field app',
    'ingest/routes.ts': 'the lead forms of the group’s websites, by their key',
    'integrations/tally/routes.ts': 'the Tally connector, by its signature',
    'observability/integration-health.ts': 'the check of the queue, for the action or the route',
    'observability/integration-routes.ts': 'an address no page calls',
    'print/documents.ts': 'the render worker',
    'realtime/issue.ts': 'for the route, which asks isDrawnFor() first',
    'voice/route-deps.ts': 'a talk, which asks asOpenedFor() first, and the voice worker',
    'webhooks/replay.ts': 'with the options of the action that calls it',
  };

  it('stands here with whose it is', () => {
    const runs = [...sources]
      .filter(([file, source]) => {
        const action = file.startsWith('actions/') && says(source, 'use server');
        return !action && !/(^|\/)workers\//.test(file) && uses(source, /^executeCommand$/);
      })
      .map(([file]) => file);
    expect(runs.sort()).toEqual(Object.keys(RUNS).sort());
  });

  /** Who may leave out whose page a call comes from: what no page of the BOS sends. */
  const NO_PAGE: Record<string, string> = {
    'actions/salary-sheets.ts': 'the file’s own record, once the version was made for the page',
    'actions/support.ts': 'where it is made',
    'app/(bos)/hr/salary-sheets/[month]/file/route.ts': 'adds the person its address names',
    'ask/route-deps.ts': 'after asOpenedFor(), and the voice worker',
    'field-capture/route-deps.ts': 'the field app',
    'files/route-deps.ts': 'the field app',
    'ingest/route-deps.ts': 'the lead forms of the group’s websites',
    'integrations/tally/route-deps.ts': 'the Tally connector',
    'sync/route-deps.ts': 'the field app',
    'voice/route-deps.ts': 'after asOpenedFor(), and the voice worker',
  };

  it('says so by callerOptions(), which stands here where it is used', () => {
    const used = [...sources].filter(([, s]) => uses(s, /^callerOptions$/)).map(([file]) => file);
    expect(used.sort()).toEqual(Object.keys(NO_PAGE).sort());
  });

  it('goes by its own name, from the one folder of the actions', () => {
    const others: string[] = [];
    for (const [file, source] of sources) {
      if (says(source, 'use server') && !file.startsWith('actions/')) others.push(file);
      for (const s of source.statements) {
        if (!ts.isImportDeclaration(s)) continue;
        const names = s.importClause?.namedBindings;
        const from = s.moduleSpecifier.getText();
        const whole = names !== undefined && ts.isNamespaceImport(names);
        if (whole && /@shakti\/domain|\/actions\/|current-principal/.test(from)) others.push(file);
        if (/\bexecuteCommand as\b/.test(names?.getText() ?? '')) others.push(file);
      }
    }
    expect(others, 'import what is needed, by its name').toEqual([]);
  });
});

describe('an action that counts, pays or asks before its command', () => {
  /** What an action does that a refusal by its command would come too late for. */
  const EARLY = /^(countRequest|withinUploadCap|aiProvider|dndRegistry|verifyPassword)$/;
  const LATER: Record<string, string> = {
    'actions/calling.ts: planCall': 'a read; the platform records what it learns, in its own name',
    'actions/playbook.ts: playbookCheckWait': 'a read: asks the model’s day, and spends none of it',
  };

  it('is refused first, by signedInOnOwnPage()', () => {
    const late = new Set<string>();
    for (const [file, source] of ACTIONS) {
      if (file === 'actions/auth.ts') continue;
      const helpers = new Map(
        source.statements.filter(ts.isFunctionDeclaration).map((f) => [f.name?.text ?? '', f]),
      );
      const does = (f: ts.FunctionDeclaration, seen = new Set<string>()): Set<string> => {
        walk(f, (node) => {
          if (!ts.isIdentifier(node) || seen.has(node.text)) return;
          seen.add(node.text);
          const helper = helpers.get(node.text);
          if (helper !== undefined && helper !== f) does(helper, seen);
        });
        return seen;
      };
      for (const [name, action] of helpers) {
        if (!BESIDE.has(name)) continue;
        const all = [...does(action)];
        if (all.some((used) => EARLY.test(used)) && !all.includes('signedInOnOwnPage')) {
          late.add(`${file}: ${name}`);
        }
      }
    }
    expect([...late].sort()).toEqual(Object.keys(LATER).sort());
  });
});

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

  it('never says itself whose page it was', () => {
    const says = ACTIONS.filter(([, source]) => {
      const said: string[] = [];
      walk(source, (node) => {
        if (ts.isPropertyAssignment(node)) said.push(node.name.getText());
      });
      return said.includes('drawnFor');
    }).map(([file]) => file);
    // A call placed: asked by then, and the platform's own command goes with the same options.
    expect(says).toEqual(['actions/dialling.ts']);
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
        // `sentWith()` of `useSentWith()`, or what `useCommand()` handed on under one of these
        // names; a constant of the file's own may only be the first.
        const name = beside?.getText() ?? '';
        let made = '';
        walk(source, (n) => {
          if (ts.isVariableDeclaration(n) && n.name.getText() === name) {
            made = n.initializer?.getText() ?? '';
          }
        });
        if (
          !/^(sentWith\(\)|beside|key|idempotencyKey)$/.test(name) ||
          !/^(sentWith\(\))?$/.test(made)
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
  const HELD = /^(settle|useCommand|useAsking|useScopedList|useOpenFile|checkProgress)$/;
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
    'components/hr/attendance-questions.tsx: approveRegularisation': 'given to useAsking()',
    'components/hr/attendance-questions.tsx: rejectRegularisation': 'given to useAsking()',
    'components/hr/attendance-questions.tsx: reviewCheckIns': 'given to useAsking()',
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
        if (ts.isBindingElement(node) && (node.propertyName ?? node.name).getText() === 'load') {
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
        // Handed on by name (`sign = openFile`): held where it is called. Another name of the
        // file's own would hide the call.
        const renamed = ts.isVariableDeclaration(parent) && parent.initializer === node;
        if (!ts.isCallExpression(parent) && !renamed) return;
        const held = around(parent).some((at) => {
          if (!ts.isCallExpression(at) || at.expression === node) return false;
          const by = at.expression;
          if (ts.isPropertyAccessExpression(by)) return by.name.text === 'load';
          return HELD.test(by.getText()) || loads.has(by.getText());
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

it('an action reaches a screen by a plain import, where these tests find it', () => {
  const others: string[] = [];
  for (const [file, source] of sources) {
    walk(source, (node) => {
      const dynamic =
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        (node.arguments[0]?.getText() ?? '').includes('/actions/');
      const passedOn =
        ts.isExportDeclaration(node) &&
        !node.isTypeOnly &&
        (node.moduleSpecifier?.getText() ?? '').includes('/actions/');
      if (dynamic || passedOn) others.push(`${file}: ${oneLine(node)}`);
    });
  }
  expect(others).toEqual([]);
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
    'app/(bos)/hr/salary-sheets/[month]/file/route.ts': 'its address says whose page it is on',
    'app/(bos)/procurement/orders/[id]/pdf/route.ts': 'a page of its own, not in the trail',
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
    'screens/render-page.tsx': 'the frame of a page in the tests',
    'screens/settings-access.ts': 'a page, as above',
    'voice/route-deps.ts': 'asOpenedFor()',
  };

  /** Where the sign-in itself is read, and the names are made. */
  const HERE = /^auth\/(current-principal|session-principal|create-auth|company-in-view|auth)\.ts$/;

  it('stands here with what holds it', () => {
    const asks = [...sources]
      .filter(
        ([file, source]) =>
          !HERE.test(file) &&
          (file.startsWith('actions/')
            ? uses(source, /^(current(Principal|Session)\w*|getSession|resolveSessionPrincipal)$/)
            : uses(
                source,
                /^(current(Principal|Session)\w*|getSession|resolveSessionPrincipal|downloadCaller|signedIn(In|Quietly|OnOwnPage)?)$/,
              )),
      )
      .map(([file]) => file);
    expect(asks.sort()).toEqual(Object.keys(ASKS).sort());
  });

  /** Calls a screen makes to another address than one of ours written beside them. */
  const ELSEWHERE: Record<string, string> = {
    'components/files/send-file.ts: XMLHttpRequest': 'the store’s own signed address, for one file',
    'calls/realtime-channel.ts: WebSocket': 'the live updates, by the token of this page’s person',
    'i18n/error-words.ts: href': 'the sentences of refusals, which are nobody’s',
    'auth/turnstile.ts: VERIFY_URL': 'the server’s own check that a person signs in',
    'calls/pop-transport.ts: fetcher': 'the ringing call, by the ticket that names the person',
  };

  it('says whose page it comes from in every call a screen makes by itself', () => {
    const without: string[] = [];
    const elsewhere = new Set<string>();
    for (const [file, source] of sources) {
      if (!CLIENT.has(file)) continue;
      walk(source, (node) => {
        if (ts.isNewExpression(node)) {
          const made = node.expression.getText();
          if (/^(window\.)?(EventSource|XMLHttpRequest|WebSocket)$/.test(made)) {
            elsewhere.add(`${file}: ${made}`);
          }
          return;
        }
        if (!ts.isCallExpression(node)) return;
        const by = node.expression.getText().split('.').at(-1) ?? '';
        if (!/^(fetch|fetcher|sendBeacon)$/.test(by)) return;
        const [address] = node.arguments;
        if (by === 'fetcher') elsewhere.add(`${file}: fetcher`);
        else if (address === undefined || !ts.isStringLiteralLike(address)) {
          elsewhere.add(`${file}: ${address?.getText() ?? ''}`);
        } else if (!node.getText().includes('openedForHeader(')) {
          without.push(`${file}: ${address.text}`);
        }
      });
    }
    expect(without, 'send openedForHeader()').toEqual([]);
    expect([...elsewhere].sort()).toEqual(Object.keys(ELSEWHERE).sort());
  });
});
