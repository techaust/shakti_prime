import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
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
  'app/(bos)/inventory/surplus/page.tsx': 'a company and a category of surplus panels',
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
 * The dialogs still fetched with `dynamic()`, by the file that opens them, with the branch that
 * draws that file anew and takes its line away. A new one never joins: it is `asked()`.
 */
const STILL_DYNAMIC: Readonly<Record<string, string>> = {
  'components/activity/activity-screen.tsx': 'feat/vs-settings-systems',
  'components/calling/calling-screen.tsx': 'feat/vs-leads',
  'components/catalogue/items-screen.tsx': 'feat/vs-prices',
  'components/catalogue/kits-screen.tsx': 'feat/vs-prices',
  'components/companies/companies-screen.tsx': 'feat/vs-settings',
  'components/converting/lead-workspace.tsx': 'feat/vs-leads',
  'components/customers/account-screen.tsx': 'feat/vs-customers',
  'components/design/component-gallery.tsx': 'feat/vs-shell-panels',
  'components/dispatch/dispatch-actions.tsx': 'feat/vs-stock',
  'components/documents/customer-documents.tsx': 'feat/vs-customers',
  'components/duplicates/account-duplicates.tsx': 'feat/vs-customers',
  'components/duplicates/duplicates-screen.tsx': 'feat/vs-customers',
  'components/expenses/my-expenses-screen.tsx': 'feat/vs-people',
  'components/finance/expense-claim-screen.tsx': 'feat/vs-money',
  'components/finance/expense-reimbursements-screen.tsx': 'feat/vs-money',
  'components/finance/order-payments-panel.tsx': 'feat/vs-sales',
  'components/finance/payment-terms-screen.tsx': 'feat/vs-settings',
  'components/finance/reconciliation-screen.tsx': 'feat/vs-money',
  'components/hr/holidays-screen.tsx': 'feat/vs-settings-people',
  'components/hr/offices-screen.tsx': 'feat/vs-settings-people',
  'components/hr/people-screen.tsx': 'feat/vs-people-hr',
  'components/hr/person-screen.tsx': 'feat/vs-people-hr',
  'components/hr/salary-sheet-month-screen.tsx': 'feat/vs-people-hr',
  'components/hr/salary-sheets-screen.tsx': 'feat/vs-people-hr',
  'components/inventory/hubs-screen.tsx': 'feat/vs-stock',
  'components/inventory/raise-claim-button.tsx': 'feat/vs-returns',
  'components/inventory/serial-screen.tsx': 'feat/vs-stock',
  'components/inventory/stock-card-screen.tsx': 'feat/vs-stock',
  'components/inventory/warranty-claim-screen.tsx': 'feat/vs-returns',
  'components/lead-sources/lead-sources-screen.tsx': 'feat/vs-settings-work',
  'components/leads/lead-board-screen.tsx': 'feat/vs-customers',
  'components/loans/lenders-screen.tsx': 'feat/vs-settings',
  'components/loans/order-loan-panel.tsx': 'feat/vs-sales',
  'components/orders/dealer-credit-screen.tsx': 'feat/vs-prices',
  'components/pipelines/pipeline-card.tsx': 'feat/vs-settings-work',
  'components/pricing/price-master-screen.tsx': 'feat/vs-prices',
  'components/privacy/privacy-case-screen.tsx': 'fix/fu-erase-own',
  'components/privacy/privacy-incidents-screen.tsx': 'feat/vs-settings-systems',
  'components/privacy/privacy-register-screen.tsx': 'feat/vs-settings-systems',
  'components/procurement/receive-screen.tsx': 'feat/vs-buying',
  'components/procurement/vendors-screen.tsx': 'feat/vs-buying',
  'components/profile/sign-ins-panel.tsx': 'feat/vs-shell-panels',
  'components/quotes/quote-screen.tsx': 'feat/vs-sales',
  'components/roles/role-editor.tsx': 'feat/vs-settings',
  'components/schedule/schedule-screen.tsx': 'feat/vs-visits',
  'components/tally/read-again-button.tsx': 'feat/vs-settings-systems',
  'components/tally/tally-checks-screen.tsx': 'feat/vs-money',
  'components/tax/tax-settings-screen.tsx': 'feat/vs-settings',
  'components/whatsapp-templates/templates-screen.tsx': 'feat/vs-settings',
};

interface Source {
  name: string;
  file: ts.SourceFile;
}

const read = (name: string, text: string): Source => ({
  name,
  file: ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX),
});

function sources(dir: string): Source[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.tsx') && !name.includes('.test.'))
    .map((name) => read(name.replaceAll('\\', '/'), readFileSync(join(dir, name), 'utf8')))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

type Tag = ts.JsxOpeningElement | ts.JsxSelfClosingElement;

/** Every tag of a file, by what it is called, with its attributes by name. */
function tags(file: ts.SourceFile): { called: string; at: Map<string, string | undefined> }[] {
  const found: { called: string; at: Map<string, string | undefined> }[] = [];
  const attributes = (tag: Tag) =>
    new Map(
      tag.attributes.properties.flatMap((a) =>
        ts.isJsxAttribute(a)
          ? [
              [
                a.name.getText(file),
                a.initializer && ts.isStringLiteral(a.initializer) ? a.initializer.text : undefined,
              ] as const,
            ]
          : [],
      ),
    );
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      found.push({ called: node.tagName.getText(file), at: attributes(node) });
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/** What is wrong with the forms of a file, if anything. */
function formFaults({ name, file }: Source): string[] {
  const all = tags(file);
  const faults = all.flatMap(({ called, at }) => {
    if (at.has('formAction') || at.has('formMethod')) return ['a button that says how to send'];
    if (called === 'button' && at.get('type') === 'submit') return ["not the kit's button"];
    if (called !== 'form') return [];
    if (at.has('method'))
      return [at.get('method') === 'get' ? 'its boxes go in the address' : 'a post'];
    // `action={…}` is a function, which React keeps; an address is not.
    if (at.has('action') && at.get('action') !== undefined) return ['sent to an address'];
    return at.has('onSubmit') || at.has('action') || name in SENT_BY_A_HOOK
      ? []
      : ['nothing sends it'];
  });
  const buttons = all.some(({ at }) => at.get('type') === 'submit');
  // Its button may stand in another file, by the form's id, or in the header of its `FormPage`.
  const alone = all.some(
    ({ called, at }) => called === 'form' && !at.has('method') && !at.has('id'),
  );
  const paged = all.some(({ called }) => called === 'FormPage');
  return alone && !buttons && !paged ? [...faults, 'no submit button'] : faults;
}

/** The dialogs a file fetches with `dynamic()` or `lazy()`: by name, or by the word it closes with. */
function dynamicDialogs({ file }: Source): string[] {
  const fetched = new Set<string>();
  const visit = (node: ts.Node) => {
    if (
      ts.isVariableDeclaration(node) &&
      node.initializer &&
      ts.isCallExpression(node.initializer) &&
      /^(dynamic|lazy|React\.lazy)$/.test(node.initializer.expression.getText(file))
    ) {
      fetched.add(node.name.getText(file));
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  const closed = new Set(
    tags(file)
      .filter(({ at }) => ['onClose', 'onCancel', 'onOpenChange'].some((name) => at.has(name)))
      .map(({ called }) => called),
  );
  return [...fetched].filter((name) => closed.has(name) || /(Dialog|Sheet)$/.test(name));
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
    expect(layout?.file.text).toContain('__html: EARLY_PRESS_SCRIPT');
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
  });

  it('never sends its boxes by its address, but for the searches named here', () => {
    expect(named(screens, formFaults)).toEqual({
      ...Object.fromEntries(
        Object.keys(IN_THE_ADDRESS).map((name) => [name, ['its boxes go in the address']]),
      ),
      ...Object.fromEntries(Object.keys(NO_BUTTON).map((name) => [name, ['no submit button']])),
    });
    expect(
      named(
        sources(kit).filter(({ name }) => name !== 'button.tsx'),
        formFaults,
      ),
    ).toEqual({});
  });

  it('is found whichever way it breaks the rule', () => {
    const faults = (text: string) => formFaults(read('new.tsx', text));
    const save = '<Button type="submit">Save</Button>';
    expect(faults(`<form onSubmit={save}>${save}</form>`)).toEqual([]);
    expect(faults(`<form action={save}>${save}</form>`)).toEqual([]);
    expect(faults(`<form>${save}</form>`)).toEqual(['nothing sends it']);
    expect(faults(`<form action="/leads" onSubmit={save}>${save}</form>`)).toEqual([
      'sent to an address',
    ]);
    expect(faults(`<form method="post" onSubmit={save}>${save}</form>`)).toEqual(['a post']);
    expect(faults(`<form method="get">${save}</form>`)).toEqual(['its boxes go in the address']);
    expect(faults('<form onSubmit={save}><button type="submit">Save</button></form>')).toEqual([
      "not the kit's button",
    ]);
    expect(faults('<form onSubmit={save}><input /></form>')).toEqual(['no submit button']);
    expect(faults('<FormPage><form onSubmit={save}><input /></form></FormPage>')).toEqual([]);
    expect(faults('<Button formAction="/leads">Save</Button>')).toEqual([
      'a button that says how to send',
    ]);
  });
});

describe('a dialog fetched at the press', () => {
  it('is `asked()`, so that no signal leaves the page as it is', () => {
    expect(Object.keys(named(screens, dynamicDialogs))).toEqual(Object.keys(STILL_DYNAMIC).sort());
  });

  it('is found by its name, or by the word it closes with', () => {
    const file = (text: string) => read('new.tsx', text);
    const fetched = "= dynamic(() => import('./x'));";
    expect(dynamicDialogs(file(`const LenderDialog ${fetched}`))).toEqual(['LenderDialog']);
    expect(dynamicDialogs(file(`const Terms ${fetched} <Terms onClose={close} />`))).toEqual([
      'Terms',
    ]);
    expect(dynamicDialogs(file(`const DayMap ${fetched} <DayMap day={day} />`))).toEqual([]);
  });
});
