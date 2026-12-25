import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// Two rules for a slow or a lost signal, read from the source so that no new screen breaks them
// (docs/08-design-system.md §6): a form never sends what it holds by its address, and a dialog
// fetched at the press never takes the page away.

const web = import.meta.dirname;
const kit = join(web, '..', '..', '..', 'packages', 'ui', 'src');

/** The forms that put their choices in the address on purpose, so that a page can be kept or sent. */
const IN_THE_ADDRESS: Readonly<Record<string, string>> = {
  'app/(bos)/inventory/reports/[report]/page.tsx': "a stock report's company, hub and dates",
  'app/(bos)/inventory/surplus/page.tsx': "a company and a dispatch's number",
  'components/agents/agent-shadow-report-page.tsx': "an assistant's company and days",
};

/** The forms with no submit button: a press of Enter before the page is ready is held and not sent on. */
const NO_BUTTON: Readonly<Record<string, string>> = {
  'components/calling/calling-parts.tsx': 'feat/vs-leads, which gives the search a button',
};

/** The forms whose hook says how they are sent, spread on them. */
const SENT_BY_A_HOOK: Readonly<Record<string, string>> = {
  'components/auth/code-form.tsx': 'useCodeForm(): an action, which React keeps',
};

/**
 * The forms of the public pages. Their button (`components/form-button.tsx`) does not say that the
 * page is ready, since no script waits there; on a staff page a press would be held and not sent on.
 */
const PUBLIC_FORMS = [
  'code-form',
  'enrol-form',
  'forgot-password-form',
  'set-password-form',
  'sign-in-form',
];

/**
 * The dialogs still fetched with `dynamic()`, by the file that opens them, with the branch that
 * draws that file anew and takes its line away. A new one never joins: it is `asked()`.
 */
const STILL_DYNAMIC: Readonly<Record<string, string>> = {
  'components/activity/activity-screen.tsx': 'feat/vs-settings-systems',
  'components/calling/calling-screen.tsx': 'feat/vs-leads',
  'components/converting/lead-workspace.tsx': 'feat/vs-leads',
  'components/customers/account-screen.tsx': 'feat/vs-customers',
  'components/design/component-gallery.tsx': 'feat/vs-shell-panels',
  'components/documents/customer-documents.tsx': 'feat/vs-customers',
  'components/duplicates/account-duplicates.tsx': 'feat/vs-customers',
  'components/duplicates/duplicates-screen.tsx': 'feat/vs-customers',
  'components/finance/order-payments-panel.tsx': 'feat/vs-sales',
  'components/inventory/raise-claim-button.tsx': 'feat/vs-returns',
  'components/inventory/warranty-claim-screen.tsx': 'feat/vs-returns',
  'components/leads/lead-board-screen.tsx': 'feat/vs-customers',
  'components/loans/order-loan-panel.tsx': 'feat/vs-sales',
  'components/privacy/privacy-incidents-screen.tsx': 'feat/vs-settings-systems',
  'components/privacy/privacy-register-screen.tsx': 'feat/vs-settings-systems',
  'components/quotes/quote-screen.tsx': 'feat/vs-sales',
  'components/tally/read-again-button.tsx': 'feat/vs-settings-systems',
  'components/tally/tally-connectors-screen.tsx': 'feat/vs-settings-systems',
};

/**
 * Parts of a page that hold a dialog of their own further down. They are drawn with the page, where
 * nobody pressed for them, so there is no press to answer.
 */
const PARTS_OF_A_PAGE = ['ReservationsPanel', 'ReferralsEditor', 'RolesForm'];

interface Source {
  name: string;
  file: ts.SourceFile;
}

const read = (name: string, text: string): Source => ({
  name,
  file: ts.createSourceFile(
    name,
    text,
    ts.ScriptTarget.Latest,
    true,
    name.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  ),
});

function sources(dir: string): Source[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.tsx?$/.test(name) && !/\.(test|d)\./.test(name))
    .map((name) => read(name.replaceAll('\\', '/'), readFileSync(join(dir, name), 'utf8')))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

/** Every node of a file, walked once. */
const walked = new WeakMap<ts.SourceFile, ts.Node[]>();
function nodesOf(file: ts.SourceFile): ts.Node[] {
  const known = walked.get(file);
  if (known !== undefined) return known;
  const found: ts.Node[] = [];
  const visit = (node: ts.Node) => {
    found.push(node);
    ts.forEachChild(node, visit);
  };
  visit(file);
  walked.set(file, found);
  return found;
}

/** Every node of a file that is of one kind. */
const every = <T extends ts.Node>(file: ts.SourceFile, is: (node: ts.Node) => node is T): T[] =>
  nodesOf(file).filter(is);

/** What each word of the file was first given: `const Tag = 'form'`, or a default. */
const givens = new WeakMap<ts.SourceFile, Map<string, ts.Expression | undefined>>();
function givenTo(file: ts.SourceFile, word: string): ts.Expression | undefined {
  let known = givens.get(file);
  if (known === undefined) {
    known = new Map(
      every(file, (node) => ts.isVariableDeclaration(node) || ts.isBindingElement(node))
        .map((given) => [given.name.getText(file), given.initializer] as const)
        .reverse(),
    );
    givens.set(file, known);
  }
  return known.get(word);
}

/** The text an expression stands for, as far as the file itself says it. */
function textOf(file: ts.SourceFile, node: ts.Expression | undefined): string | undefined {
  if (node === undefined) return undefined;
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isTemplateExpression(node)) return node.getText(file);
  if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node))
    return textOf(file, node.expression);
  if (!ts.isIdentifier(node)) return undefined;
  const given = givenTo(file, node.text);
  return given !== undefined && !ts.isIdentifier(given) ? textOf(file, given) : undefined;
}

interface Tag {
  called: string;
  /** Its attributes by name, with their text where the file says it. */
  at: Map<string, string | undefined>;
  /** What they are written as, for two that must be the same. */
  written: Map<string, string>;
  /** Attributes that come from elsewhere: `{...props}`. */
  spread: boolean;
}

/** Every tag of a file, by what it is called, with its attributes by name. */
function tags(file: ts.SourceFile): Tag[] {
  return every(
    file,
    (node) => ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node),
  ).map((tag) => {
    const found: Tag = {
      called: tag.tagName.getText(file),
      at: new Map(),
      written: new Map(),
      spread: false,
    };
    const add = (name: string, value: ts.Expression | undefined) => {
      found.at.set(name, textOf(file, value));
      found.written.set(name, value?.getText(file) ?? '');
    };
    for (const attribute of tag.attributes.properties) {
      if (ts.isJsxAttribute(attribute)) {
        const value = attribute.initializer;
        add(
          attribute.name.getText(file),
          value !== undefined && ts.isJsxExpression(value) ? value.expression : value,
        );
      } else if (ts.isJsxSpreadAttribute(attribute)) {
        // One written out on the spot says what it holds.
        if (!ts.isObjectLiteralExpression(attribute.expression)) found.spread = true;
        else
          for (const part of attribute.expression.properties)
            if (ts.isPropertyAssignment(part)) add(part.name.getText(file), part.initializer);
            else found.spread = true;
      }
    }
    return found;
  });
}

/** The forms a file makes past the tags the other rules read. */
function hiddenForms(file: ts.SourceFile, all: Tag[]): string[] {
  const faults: string[] = [];
  for (const { moduleSpecifier } of every(file, ts.isImportDeclaration))
    if (textOf(file, moduleSpecifier) === 'next/form')
      faults.push('next/form, sent by the address');
  // `form.submit()` asks no page and no script; `requestSubmit()` is a press like any other.
  for (const { parent, name } of every(file, ts.isPropertyAccessExpression))
    if (
      name.text === 'submit' &&
      ((ts.isCallExpression(parent) && parent.arguments.length === 0) ||
        (ts.isPropertyAccessExpression(parent) && /^(call|apply|bind)$/.test(parent.name.text)))
    )
      faults.push('sent past the page');
  for (const call of every(file, ts.isCallExpression))
    if (
      /\b(createElement(NS)?|jsxs?|jsxDEV)$/.test(call.expression.getText(file)) &&
      call.arguments.slice(0, 2).some((made) => textOf(file, made) === 'form')
    )
      faults.push('a form made in code');
  for (const text of every(
    file,
    (node) =>
      ts.isStringLiteralLike(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddleOrTemplateTail(node),
  ))
    if (/<form\b/i.test(text.text)) faults.push('a form in a text of HTML');
  for (const { called, at } of all)
    if (
      at.get('as') === 'form' ||
      (/^[A-Z]\w*$/.test(called) &&
        /(['"`])form\1/.test(givenTo(file, called)?.getText(file) ?? ''))
    )
      faults.push('a form under another name');
  return faults;
}

/** The words a file shares with others: what it imports, and what it exports. */
const sharedWords = (file: ts.SourceFile) =>
  new Set([
    ...every(file, ts.isImportSpecifier).map(({ name }) => name.text),
    ...every(file, ts.isVariableStatement)
      .filter((line) => line.modifiers?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword))
      .flatMap((line) =>
        line.declarationList.declarations.map((given) => given.name.getText(file)),
      ),
  ]);

/**
 * The forms a kit's button of some file sends by an id that both files share by name, as a form's
 * own file does whose button stands in the header of its page: `form={COUNT_FORM}`.
 */
const sentFromElsewhere = (files: Source[]): ReadonlySet<string> =>
  new Set(
    files.flatMap(({ file }) => {
      const shared = sharedWords(file);
      return tags(file)
        .filter(
          ({ called, at }) =>
            called === 'Button' && at.get('type') === 'submit' && !at.has('asChild'),
        )
        .map(({ written }) => written.get('form') ?? '')
        .filter((id) => shared.has(id));
    }),
  );

/** What is wrong with the forms of a file, if anything; `elsewhere`, see `sentFromElsewhere()`. */
function formFaults({ name, file }: Source, elsewhere: ReadonlySet<string> = new Set()): string[] {
  const all = tags(file);
  const faults = all.flatMap(({ called, at, spread }) => {
    if (at.has('formAction') || at.has('formMethod')) return ['a button that says how to send'];
    const submits = at.get('type') === 'submit';
    // A `button` that says nothing submits; so does a picture.
    if (called === 'button' && !spread && (submits || !at.has('type')))
      return ["not the kit's button"];
    if (called === 'input' && (submits || at.get('type') === 'image'))
      return ["not the kit's button"];
    if (submits && spread) return ['a spread that may say how to send'];
    if (called !== 'form') return [];
    if (spread) return name in SENT_BY_A_HOOK ? [] : ['a spread that may say how to send'];
    if (at.has('method'))
      return [
        at.get('method')?.toLowerCase() === 'get'
          ? 'its boxes go in the address'
          : at.get('method')?.toLowerCase() === 'post'
            ? 'a post'
            : 'a method the file does not say',
      ];
    // `action={…}` is a function, which React keeps; an address is not.
    if (at.get('action') !== undefined) return ['sent to an address'];
    return at.has('onSubmit') || at.has('action') ? [] : ['nothing sends it'];
  });
  faults.push(...hiddenForms(file, all));
  if (
    !PUBLIC_FORMS.some((form) => name === `components/auth/${form}.tsx`) &&
    all.some(({ called, at }) => called === 'Button' && at.get('type') === 'submit') &&
    every(file, ts.isImportDeclaration).some(
      ({ importClause, moduleSpecifier }) =>
        /(^|\/)form(-button)?$/.test(textOf(file, moduleSpecifier) ?? '') &&
        /\bButton\b/.test(importClause?.getText(file) ?? ''),
    )
  )
    faults.push("a public page's button, which does not say that it is ready");
  // The kit's button tells the page that it is ready; drawn as something else (`asChild`) it does not.
  const buttons = all.filter(({ at }) => at.get('type') === 'submit' && !at.has('asChild'));
  // A form's button may stand elsewhere, by the form's id: in the header of its `FormPage`, say.
  const shared = sharedWords(file);
  const alone = all.some(
    ({ called, at, written }) =>
      called === 'form' &&
      !at.has('method') &&
      !(at.has('id')
        ? buttons.some((button) => button.written.get('form') === written.get('id')) ||
          (shared.has(written.get('id') ?? '') && elsewhere.has(written.get('id') ?? '')) ||
          buttons.some((button) => !button.at.has('form'))
        : buttons.length > 0),
  );
  return alone ? [...faults, 'no submit button'] : faults;
}

/** A file's text by its path from another one, as `import()` names it. */
type Fetch = (from: string, path: string) => string | undefined;

const fromDisk: Fetch = (from, path) =>
  path.startsWith('.')
    ? ['.tsx', '.ts', '/index.ts']
        .map((end) => join(web, dirname(from), path) + end)
        .filter((file) => existsSync(file))
        .map((file) => readFileSync(file, 'utf8'))[0]
    : undefined;

/**
 * The dialogs a file fetches with `dynamic()` or `lazy()`, under whatever name: by the name they
 * have here, by the word they close with, or because the file they come from draws one.
 */
function dynamicDialogs({ name, file }: Source, fetch: Fetch = fromDisk): string[] {
  const callers = new Set(['dynamic', 'lazy', 'React.lazy']);
  for (const { importClause, moduleSpecifier } of every(file, ts.isImportDeclaration)) {
    if (textOf(file, moduleSpecifier) === 'next/dynamic' && importClause?.name)
      callers.add(importClause.name.text);
    const named = importClause?.namedBindings;
    if (named !== undefined && ts.isNamedImports(named))
      for (const part of named.elements)
        if (part.propertyName?.getText(file) === 'lazy') callers.add(part.name.text);
  }
  const closed = new Set(
    tags(file)
      .filter(({ at }) => ['onClose', 'onCancel', 'onOpenChange'].some((word) => at.has(word)))
      .map(({ called }) => called),
  );
  return every(file, ts.isCallExpression).flatMap((call) => {
    if (!callers.has(call.expression.getText(file))) return [];
    // `const Name = …`, or a line of an object: `lender: …`.
    const { parent } = call;
    const called =
      ts.isVariableDeclaration(parent) || ts.isPropertyAssignment(parent)
        ? parent.name.getText(file)
        : 'a part without a name';
    const drawsOne = every(file, ts.isCallExpression)
      .filter(
        (inner) =>
          inner.expression.kind === ts.SyntaxKind.ImportKeyword &&
          inner.pos >= call.pos &&
          inner.end <= call.end,
      )
      .some((inner) =>
        /<(DialogContent|SheetContent)\b/.test(
          fetch(name, textOf(file, inner.arguments[0]) ?? '') ?? '',
        ),
      );
    if (PARTS_OF_A_PAGE.includes(called)) return [];
    return closed.has(called) || /(Dialog|Sheet)$/.test(called) || drawsOne ? [called] : [];
  });
}

/** The files with something to say, and what. */
const named = <T>(files: Source[], say: (source: Source) => T[]) =>
  Object.fromEntries(
    files.flatMap((source) => {
      const said = say(source);
      return said.length === 0 ? [] : [[source.name, said]];
    }),
  );

const screens = sources(web);

describe('a form pressed before the page is ready', () => {
  it('is held by the first thing in every staff page', () => {
    const layout = screens.find(({ name }) => name === 'app/(bos)/layout.tsx');
    const drawn = layout === undefined ? [] : tags(layout.file).map(({ called }) => called);
    expect(drawn.slice(0, 2)).toEqual(['ClientMessages', 'script']);
    expect(layout?.file.text).toContain('__html: earlyPressScript(');
  });

  it('is kept by React on a public page, which has no such script', () => {
    const open = screens.filter(({ name }) =>
      /^(app\/\(public\)|components\/(auth|public))\//.test(name),
    );
    const kept = open.flatMap(({ name, file }) =>
      name in SENT_BY_A_HOOK
        ? []
        : tags(file).flatMap(({ called, at }) =>
            called === 'form'
              ? [`${name}: ${at.has('action') ? 'action' : 'sent by the page'}`]
              : [],
          ),
    );
    expect(kept.length).toBeGreaterThan(4);
    expect(kept.filter((form) => !form.endsWith(': action'))).toEqual([]);
    // And no staff page takes one of theirs.
    const taken = screens.filter(
      ({ name, file }) =>
        !name.startsWith('app/(public)/') &&
        file.statements.some(
          (line) =>
            ts.isImportDeclaration(line) &&
            PUBLIC_FORMS.includes(textOf(file, line.moduleSpecifier)?.split('/').pop() ?? ''),
        ),
    );
    expect(taken.map(({ name }) => name)).toEqual([]);
  });

  it('never sends its boxes by its address, but for the searches named here', () => {
    const elsewhere = sentFromElsewhere(screens);
    expect(named(screens, (source) => formFaults(source, elsewhere))).toEqual({
      ...Object.fromEntries(
        Object.keys(IN_THE_ADDRESS).map((name) => [name, ['its boxes go in the address']]),
      ),
      ...Object.fromEntries(Object.keys(NO_BUTTON).map((name) => [name, ['no submit button']])),
    });
    expect(
      named(
        sources(kit).filter(({ name }) => name !== 'button.tsx'),
        (source) => formFaults(source),
      ),
    ).toEqual({});
  });

  const SAVE = '<Button type="submit">Save</Button>';
  /** One form more in a new file, and what the test says of it. */
  it.each<[what: string, text: string, said: string[], name?: string]>([
    ['the way every form is drawn', `<form onSubmit={save}>${SAVE}</form>`, []],
    ['an action, which React keeps', `<form action={save}>${SAVE}</form>`, []],
    ['a press made by the page', 'form.requestSubmit();', []],
    [
      'the button of the public pages',
      `import { Button, Field } from '../form'; <form onSubmit={save}>${SAVE}</form>`,
      ["a public page's button, which does not say that it is ready"],
    ],
    ['nothing that sends it', `<form>${SAVE}</form>`, ['nothing sends it']],
    // Sent by its address, or to one.
    ['an address', `<form action="/leads" onSubmit={save}>${SAVE}</form>`, ['sent to an address']],
    [
      'an address in a word of the file',
      `const to = '/leads' as Route; <form action={to}>${SAVE}</form>`,
      ['sent to an address'],
    ],
    ['a post', `<form method="post" onSubmit={save}>${SAVE}</form>`, ['a post']],
    ['a get', `<form method="get">${SAVE}</form>`, ['its boxes go in the address']],
    ['a get in capitals', `<form method="GET">${SAVE}</form>`, ['its boxes go in the address']],
    [
      'a method from elsewhere',
      `<form method={how} onSubmit={save}>${SAVE}</form>`,
      ['a method the file does not say'],
    ],
    [
      'a spread written out',
      `<form {...{ method: 'get' }} onSubmit={save}>${SAVE}</form>`,
      ['its boxes go in the address'],
    ],
    [
      'a spread from elsewhere',
      `<form {...props} onSubmit={save}>${SAVE}</form>`,
      ['a spread that may say how to send'],
    ],
    [
      'the form of the framework',
      `import Form from 'next/form'; <Form action="/customers">${SAVE}</Form>`,
      ['next/form, sent by the address'],
    ],
    [
      'a form made in code',
      "createElement('form', { method: 'get' }, boxes)",
      ['a form made in code'],
    ],
    [
      'the same, in a file without tags',
      "export const search = React.createElement('form', null);",
      ['a form made in code'],
      'new.ts',
    ],
    [
      'one put on the page by hand',
      "document.body.append(document.createElement('form'));",
      ['a form made in code'],
      'new.ts',
    ],
    [
      'a tag in a variable',
      `const Tag = 'form'; <Tag method="get">${SAVE}</Tag>`,
      ['a form under another name'],
    ],
    [
      'a tag chosen of two',
      `const Tag = plain ? 'div' : 'form'; <Tag>${SAVE}</Tag>`,
      ['a form under another name'],
    ],
    [
      'a part told to be a form',
      `<Section as="form">${SAVE}</Section>`,
      ['a form under another name'],
    ],
    ['a form sent in code', 'formRef.current?.submit();', ['sent past the page']],
    [
      'the same, past a box named submit',
      'HTMLFormElement.prototype.submit.call(form);',
      ['sent past the page'],
      'new.ts',
    ],
    [
      'a form in a text of HTML',
      '<div dangerouslySetInnerHTML={{ __html: `<form action="/x">${boxes}</form>` }} />',
      ['a form in a text of HTML'],
    ],
    [
      'a button that sends it elsewhere',
      '<Button formAction="/leads">Save</Button>',
      ['a button that says how to send'],
    ],
    [
      'the same in a spread',
      "<Button {...{ formMethod: 'get' }}>Save</Button>",
      ['a button that says how to send'],
    ],
    [
      'a submit button with a spread from elsewhere',
      '<form onSubmit={save}><Button type="submit" {...props}>Save</Button></form>',
      ['a spread that may say how to send'],
    ],
    // Held, and never sent on: nothing of it says that it is ready.
    ['no button', '<form onSubmit={save}><input /></form>', ['no submit button']],
    [
      'an id, and no button that names it',
      '<form id="paper" onSubmit={save}><input /></form>',
      ['no submit button'],
    ],
    [
      'a button that names another form',
      '<form id="paper" onSubmit={save} /><Button type="submit" form="other">Save</Button>',
      ['no submit button'],
    ],
    [
      'a button that names it',
      '<form id={id} onSubmit={save} /><Button type="submit" form={id}>Save</Button>',
      [],
    ],
    [
      "a button that is not the kit's",
      '<form onSubmit={save}><button type="submit">Save</button></form>',
      ["not the kit's button"],
    ],
    [
      'a plain button, which submits',
      `<form onSubmit={save}><button>Clear</button>${SAVE}</form>`,
      ["not the kit's button"],
    ],
    [
      'an input that submits',
      '<form onSubmit={save}><input type="submit" value="Save" /></form>',
      ["not the kit's button"],
    ],
    [
      'a picture that submits',
      `<form onSubmit={save}><input type="image" />${SAVE}</form>`,
      ["not the kit's button"],
    ],
    [
      'a button drawn as something else',
      '<form onSubmit={save}><Button type="submit" asChild><span>Save</span></Button></form>',
      ['no submit button'],
    ],
    [
      'a page that is one form, whose Save is not a press of the form',
      '<FormPage save={<Button onClick={save}>Save</Button>}><form onSubmit={save} /></FormPage>',
      ['no submit button'],
    ],
    [
      'a page that is one form, whose Save names it',
      '<FormPage save={<Button type="submit" form={ID}>Save</Button>}><form id={ID} onSubmit={save} /></FormPage>',
      [],
    ],
  ])('is found when it has %s', (_what, text, said, name = 'new.tsx') => {
    expect(formFaults(read(name, text))).toEqual(said);
  });

  const PAGE = 'import { ID } from \'./parts\'; <Button type="submit" form={ID}>Save</Button>';
  it.each<[what: string, form: string, page: string, said: string[]]>([
    [
      'by the id both files share',
      "import { ID } from './parts'; <form id={ID} onSubmit={save} />",
      PAGE,
      [],
    ],
    [
      'by the id it gives away itself',
      "export const ID = 'paper'; <form id={ID} onSubmit={save} />",
      PAGE,
      [],
    ],
    [
      'by another id of the same name',
      "const ID = 'paper'; <form id={ID} onSubmit={save} />",
      PAGE,
      ['no submit button'],
    ],
    [
      "but not by one that is no kit's button",
      "import { ID } from './parts'; <form id={ID} onSubmit={save} />",
      'import { ID } from \'./parts\'; <button type="submit" form={ID}>Save</button>',
      ['no submit button'],
    ],
    [
      'but not by a button drawn as something else',
      "import { ID } from './parts'; <form id={ID} onSubmit={save} />",
      'import { ID } from \'./parts\'; <Button type="submit" form={ID} asChild><b>Save</b></Button>',
      ['no submit button'],
    ],
  ])('is sent by a button of another file, %s', (_what, form, page, said) => {
    const elsewhere = sentFromElsewhere([read('page.tsx', page)]);
    expect(formFaults(read('form.tsx', form), elsewhere)).toEqual(said);
  });
});

describe('a dialog fetched at the press', () => {
  it('is `asked()`, so that no signal leaves the page as it is', () => {
    expect(Object.keys(named(screens, dynamicDialogs))).toEqual(Object.keys(STILL_DYNAMIC).sort());
  });

  const draws = (what: string) => () => `export const Part = () => <${what} />;`;
  it.each<[what: string, text: string, from: Fetch, said: string[]]>([
    [
      'its name',
      "const LenderDialog = dynamic(() => import('./x'));",
      draws('div'),
      ['LenderDialog'],
    ],
    [
      'the word it closes with',
      "const Terms = dynamic(() => import('./x')); <Terms onClose={close} />",
      draws('div'),
      ['Terms'],
    ],
    [
      'what it draws, when it closes with a word of its own',
      "const Terms = dynamic(() => import('./x')); <Terms onDone={close} />",
      draws('DialogContent'),
      ['Terms'],
    ],
    [
      'what it draws, fetched under another name',
      "import later from 'next/dynamic'; const Terms = later(() => import('./x'));",
      draws('SheetContent'),
      ['Terms'],
    ],
    [
      'what it draws, with lazy() under another name',
      "import { lazy as later } from 'react'; const Terms = later(() => import('./x'));",
      draws('DialogContent'),
      ['Terms'],
    ],
    [
      'what it draws, inside an object',
      "const parts = { terms: dynamic(() => import('./x')) };",
      draws('DialogContent'),
      ['terms'],
    ],
    [
      'nothing, when it is no dialog',
      "const DayMap = dynamic(() => import('./x')); <DayMap day={day} />",
      draws('div'),
      [],
    ],
  ])('is found by %s', (_what, text, from, said) => {
    expect(dynamicDialogs(read('new.tsx', text), from)).toEqual(said);
  });
});
