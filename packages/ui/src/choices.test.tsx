import type * as DialogPrimitive from '@radix-ui/react-dialog';
import type * as MenuPrimitive from '@radix-ui/react-dropdown-menu';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CheckField, Checkbox } from './checkbox';
import { DataGrid } from './data-grid';
import type { DropdownMenuParts } from './deferred-menu';
import { Field } from './field';
import { FilterToggle } from './filter-toggle';
import { MoreMenu, type MoreItem } from './more-menu';
import { NumberStepper } from './number-stepper';
import { boxText, numberProblem, stepped, typedNumber, typedValue } from './number-value';
import { PhoneSort } from './phone-sort';
import { Question, type QuestionProps } from './question';
import { QuestionDialog } from './question-dialog';
import { RadioField } from './radio-field';
import { Switch } from './switch';

/*
 * The question and the menu open in a portal, which renders only in a browser; here it renders in
 * place, as in overlays.test.tsx, and the menu opens at once, without its fetch. How they behave
 * under the keyboard is the journey of /design (apps/web/e2e/design.spec.ts).
 */
const { inPlace } = vi.hoisted(() => ({
  inPlace: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock('@radix-ui/react-dialog', async (original) => ({
  ...(await original<typeof DialogPrimitive>()),
  Portal: inPlace,
}));
vi.mock('@radix-ui/react-dropdown-menu', async (original) => ({
  ...(await original<typeof MenuPrimitive>()),
  Portal: inPlace,
}));
const menu: DropdownMenuParts = await import('./dropdown-menu');
vi.mock('./deferred-menu', () => ({
  DeferredMenu: ({
    trigger,
    children,
  }: {
    trigger: ReactNode;
    children: (parts: DropdownMenuParts) => ReactNode;
  }) => (
    <menu.DropdownMenu defaultOpen modal={false}>
      <menu.DropdownMenuTrigger asChild>{trigger}</menu.DropdownMenuTrigger>
      <menu.DropdownMenuContent forceMount>{children(menu)}</menu.DropdownMenuContent>
    </menu.DropdownMenu>
  ),
}));

const html = renderToStaticMarkup;
const nothing = () => undefined;

/** The words of the elements an attribute of the first match of `tag` points at. */
function pointed(markup: string, tag: RegExp, attribute: string): string[] {
  const ids = new RegExp(`${attribute}="([^"]+)"`).exec(tag.exec(markup)?.[0] ?? '')?.[1];
  return (ids ?? '').split(' ').map((id) => {
    const from = markup.indexOf(`id="${id}"`);
    return (
      markup
        .slice(markup.indexOf('>', from) + 1)
        .replace(/<svg.*?<\/svg>/g, '')
        .replace(/^(?:<[^/][^>]*>)+/, '')
        .split('<')[0] ?? ''
    );
  });
}

describe('Checkbox and CheckField', () => {
  it("is the browser's own box in the accent", () => {
    const box = html(<Checkbox aria-label="Select Chomu" name="row" />);
    expect(box).toMatch(/^<input aria-label="Select Chomu" type="checkbox"[^>]*name="row"/);
    expect(box).toContain('accent-accent');
  });

  it('is named by its words and described by its detail and its error', () => {
    const field = html(
      <CheckField
        name="agree"
        label="I have read it"
        detail="Four minutes"
        error="Tick this to go on"
      />,
    );
    expect(pointed(field, /<input[^>]*>/, 'aria-labelledby')).toEqual(['I have read it']);
    expect(pointed(field, /<input[^>]*>/, 'aria-describedby')).toEqual([
      'Tick this to go on',
      'Four minutes',
    ]);
    expect(field).toContain('aria-invalid="true"');
  });

  it('is not marked wrong, nor described, without either', () => {
    const field = html(<CheckField name="agree" label="Send me a copy" />);
    expect(field).not.toContain('aria-invalid');
    expect(field).not.toContain('aria-describedby');
  });
});

describe('RadioField', () => {
  const options = [
    { value: 'day', label: 'Day' },
    { value: 'week', label: 'Week', detail: 'Monday to Sunday' },
  ] as const;

  it.each(['list', 'chips'] as const)('is a named group of radio buttons as %s', (look) => {
    const field = html(
      <RadioField
        legend="Period"
        name="period"
        value="week"
        onValueChange={nothing}
        options={options}
        look={look}
      />,
    );
    expect(field).toMatch(/^<fieldset[^>]*><legend[^>]*>Period<\/legend>/);
    expect(field.match(/<input type="radio"[^>]*name="period"/g)).toHaveLength(2);
    expect(field).toMatch(/value="week"[^>]*checked=""|checked=""[^>]*value="week"/);
    expect(pointed(field, /<input[^>]*value="day"[^>]*>/, 'aria-labelledby')).toEqual(['Day']);
  });

  it('shows the chosen chip with a tick, not by its colour alone', () => {
    const chips = html(
      <RadioField
        legend="Period"
        legendHidden
        name="period"
        value="day"
        onValueChange={nothing}
        options={options}
        look="chips"
      />,
    );
    expect(chips.match(/lucide-check/g)).toHaveLength(1);
    expect(chips).toContain('<legend class="sr-only">');
  });

  it('names each option by its own words, also when a value has a space in it', () => {
    const field = html(
      <RadioField
        legend="Paid by"
        name="paid"
        value="cash"
        onValueChange={nothing}
        options={[
          { value: 'cash', label: 'Cash' },
          { value: 'cash loan', label: 'Cash and a loan', detail: 'The lender pays later' },
        ]}
      />,
    );
    const loan = /<input[^>]*value="cash loan"[^>]*>/;
    expect(pointed(field, loan, 'aria-labelledby')).toEqual(['Cash and a loan']);
    expect(pointed(field, loan, 'aria-describedby')).toEqual(['The lender pays later']);
  });

  it('says what is wrong with the group', () => {
    const field = html(
      <RadioField
        legend="Paid by"
        name="paid"
        value={undefined}
        onValueChange={nothing}
        options={options}
        error="Choose how it was paid"
      />,
    );
    expect(pointed(field, /<fieldset[^>]*>/, 'aria-describedby')).toEqual([
      'Choose how it was paid',
    ]);
    expect(field).not.toContain('checked');
  });
});

describe('Switch', () => {
  it('is a switch with its name, its detail and its state', () => {
    const on = html(
      <Switch
        label="Taking new leads"
        detail="Shakti Supreme"
        checked
        onCheckedChange={nothing}
        pending
      />,
    );
    const input = /<input[^>]*>/.exec(on)?.[0] ?? '';
    expect(input).toContain('role="switch"');
    expect(input).toContain('checked=""');
    expect(input).toContain('aria-busy="true"');
    expect(pointed(on, /<input[^>]*>/, 'aria-labelledby')).toEqual(['Taking new leads']);
    expect(pointed(on, /<input[^>]*>/, 'aria-describedby')).toEqual(['Shakti Supreme']);
  });
});

describe('FilterToggle', () => {
  it('says that it is on, with a tick', () => {
    const on = html(
      <FilterToggle on onChange={nothing} count="4">
        Past due
      </FilterToggle>,
    );
    expect(on).toContain('aria-pressed="true"');
    expect(on).toContain('lucide-check');
    const off = html(
      <FilterToggle on={false} onChange={nothing}>
        Past due
      </FilterToggle>,
    );
    expect(off).toContain('aria-pressed="false"');
    expect(off).not.toContain('<svg');
  });
});

describe('RadioField as a switch and as cards', () => {
  const draw = (look: 'switch' | 'cards') =>
    html(
      <RadioField
        legend="Where does it go?"
        name="goes"
        look={look}
        value="shelf"
        onValueChange={nothing}
        options={[
          { value: 'shelf', label: 'Back on the shelf', detail: 'It can be sold again' },
          { value: 'off', label: 'Written off', detail: 'An Executive decides', disabled: true },
        ]}
      />,
    );

  it.each(['switch', 'cards'] as const)('stays a group of radio buttons as a %s', (look) => {
    const drawn = draw(look);
    expect(drawn).toMatch(/^<fieldset[^>]*><legend[^>]*>Where does it go\?<\/legend>/);
    expect(drawn.match(/<input type="radio"/g)).toHaveLength(2);
    expect(drawn.match(/checked=""/g)).toHaveLength(1);
    expect(drawn.match(/disabled=""/g)).toHaveLength(1);
    // The ring of the keyboard is round the whole part, and a finger has 44 px.
    expect(drawn).toContain('has-focus-visible:outline-2');
  });

  it('draws the chosen part of the switch with a line round it, which every theme shows', () => {
    const [chosen = '', other = ''] = draw('switch').match(/<label class="[^"]*"/g) ?? [];
    expect(chosen).toMatch(/border-border-strong bg-surface/);
    expect(other).not.toMatch(/ border /);
    expect(chosen).toContain('max-md:min-h-control-phone');
  });

  it('says on a card why it cannot be chosen', () => {
    const cards = draw('cards');
    const id = /disabled="" aria-labelledby="[^"]*" aria-describedby="([^"]*)"/.exec(cards)?.[1];
    expect(cards).toContain(`<span id="${id ?? '-'}"`);
    expect(cards).toMatch(/border-dashed[^>]*>.*Written off/);
  });
});

describe('NumberStepper', () => {
  it('steps inside its range, without the stray digits of fractions', () => {
    const range = { min: 0, max: 10, step: 0.1 };
    expect(stepped(0.2, 1, range)).toBe(0.3);
    expect(stepped(0.3, -1, range)).toBe(0.2);
    expect(stepped(10, 1, range)).toBe(10);
    expect(stepped(null, 1, { min: 1, step: 1 })).toBe(1);
    expect(stepped(null, -1, { step: 1 })).toBe(0);
  });

  it('steps from a number between two steps to the next one, and always reaches both ends', () => {
    const metres = { min: 0, max: 12.5, step: 1 };
    expect(stepped(7.5, 1, metres)).toBe(8);
    expect(stepped(7.5, -1, metres)).toBe(7);
    expect(stepped(12, 1, metres)).toBe(12.5);
    expect(stepped(12.5, -1, metres)).toBe(12);
    expect(stepped(0.5, -1, metres)).toBe(0);
    // The steps are counted from the least number, and the greatest need not be on one.
    expect(stepped(9, 1, { min: 1, max: 10, step: 4 })).toBe(10);
    expect(stepped(10, -1, { min: 1, max: 10, step: 4 })).toBe(9);
    // One typed outside the range comes back to its nearest end.
    expect(stepped(20, -1, metres)).toBe(12.5);
    expect(stepped(-4, 1, metres)).toBe(0);
  });

  it('says why a typed number cannot be, and changes none', () => {
    const metres = { min: 0, max: 12.5, decimals: 3 };
    for (const value of [0, 7.5, 0.125, 12.5]) expect(numberProblem(value, metres)).toBeUndefined();
    expect(numberProblem(20, metres)).toBe('more');
    expect(numberProblem(-1, metres)).toBe('less');
    expect(numberProblem(1.2345, metres)).toBe('decimals');
    expect(numberProblem(4.5, { min: 1, max: 20, decimals: 0 })).toBe('decimals');
    expect(numberProblem(4, {})).toBeUndefined();
  });

  it('keeps in its box what was typed, whatever it is, until another number comes from outside', () => {
    // What the person sees is what the caller has: 7.5 is never 8, and 20 is never 12.5.
    for (const [text, value] of [
      ['7.5', 7.5],
      ['20', 20],
      ['1.2345', 1.2345],
      ['7.', 7],
      ['', null],
      ['5 m', null],
    ] as const) {
      expect(typedValue(text), text).toBe(value);
      expect(boxText(text, value), text).toBe(text);
    }
    // A button, or the page, gave another number: that one stands in the box.
    expect(boxText('7.5', 8)).toBe('8');
    expect(boxText('7.5', null)).toBe('');
    expect(boxText(undefined, 12.5)).toBe('12.5');
  });

  it('reads what is typed, and waits while it is no number yet', () => {
    expect(typedNumber('1,24,750')).toBe(124750);
    expect(typedNumber('7.')).toBe(7);
    expect(typedNumber('.5')).toBe(0.5);
    expect(typedNumber(' ')).toBeNull();
    for (const text of ['-', '.', '5 HP', '1e3', '7..5']) expect(typedNumber(text)).toBeUndefined();
  });

  it('is a box named by its field, with a named button on each side', () => {
    const field = html(
      <Field id="pumps" label="Pumps">
        <NumberStepper
          value={1}
          min={1}
          onValueChange={nothing}
          unit="pumps"
          lessLabel="One less"
          moreLabel="One more"
        />
      </Field>,
    );
    expect(field).toMatch(/<input inputMode="numeric"[^>]*id="pumps"[^>]*value="1"/);
    // At its least it says so and keeps its focus.
    expect(field).toMatch(/<button[^>]*aria-label="One less"[^>]*aria-disabled="true"/);
    expect(/<button[^>]*aria-label="One more"[^>]*>/.exec(field)?.[0]).not.toContain(
      'aria-disabled="',
    );
    expect(field).not.toContain(' disabled=""');
  });
});

describe('MoreMenu', () => {
  const items: MoreItem[] = [
    { id: 'cancel', label: 'Cancel the order', serious: true, onSelect: nothing },
    { id: 'print', label: 'Print it', href: '/orders/1/print' },
    {
      id: 'release',
      label: 'Release it',
      unavailableBecause: 'An Executive releases it',
      onSelect: nothing,
    },
  ];
  const more = (given: MoreItem[]) =>
    html(<MoreMenu label="More actions for SO-1184" items={given} failed="It did not open." />);

  it('puts the serious ones last, under a line', () => {
    const open = more(items);
    expect(open).toContain('aria-label="More actions for SO-1184"');
    const order = ['Print it', 'Release it', 'role="separator"', 'Cancel the order'].map((text) =>
      open.indexOf(text),
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[0]).toBeGreaterThan(0);
    expect(open).toMatch(/<a href="\/orders\/1\/print" role="menuitem"/);
  });

  it('keeps one that cannot be used within reach, with its reason', () => {
    const open = more(items);
    expect(open).toMatch(/role="menuitem"[^>]*aria-disabled="true"/);
    expect(open).toContain('An Executive releases it');
    expect(open).not.toContain('data-disabled');
  });

  it('draws no line without a serious one, and no button without an action', () => {
    expect(more(items.slice(1))).not.toContain('role="separator"');
    expect(more([])).toBe('');
  });
});

describe('Question', () => {
  const props: QuestionProps = {
    open: true,
    onOpenChange: nothing,
    title: 'Cancel order SO-1184?',
    detail: 'The pumps go back to stock.',
    confirmLabel: 'Cancel the order',
    keepLabel: 'Keep the order',
    serious: true,
    onConfirm: nothing,
    failed: 'It did not open.',
  };

  it('is not on the page until it is asked', () => {
    expect(html(<Question {...props} open={false} />)).toBe('');
  });

  it('says that it is coming, by its own words, while its code is on its way', () => {
    const coming = html(<Question {...props} />);
    expect(coming).toMatch(/^<div role="status"/);
    expect(coming).toContain('<span class="sr-only">Cancel order SO-1184?</span>');
  });

  it('breaks a long name in its title instead of cutting it', () => {
    expect(html(<QuestionDialog {...props} />)).toMatch(/<h2[^>]*class="[^"]*break-words/);
  });

  it('is an alert dialog named by its question, with no cross', () => {
    const asked = html(<QuestionDialog {...props} />);
    expect(asked).toMatch(/role="alertdialog"/);
    // Radix ties the two to the dialog in the browser; the journey reads its name there.
    expect(asked).toMatch(/<h2[^>]*>Cancel order SO-1184\?<\/h2>/);
    expect(asked).toMatch(/<p[^>]*>The pumps go back to stock\.<\/p>/);
    expect(asked.match(/<button/g)).toHaveLength(2);
    expect(asked).toMatch(/type="submit"[^>]*class="[^"]*bg-danger/);
  });

  it('asks for the reason, and says why the act was refused', () => {
    const asked = html(
      <QuestionDialog
        {...props}
        serious={false}
        pending
        error="Someone has dispatched it."
        reason={{
          label: 'Why',
          helper: 'The customer sees it',
          required: true,
          maxLength: 200,
          missingText: 'Say why',
        }}
      />,
    );
    expect(asked).toMatch(/<textarea[^>]*maxLength="200"[^>]*required=""/);
    expect(asked).toMatch(/<p role="alert"[^>]*>.*Someone has dispatched it\./);
    expect(asked).not.toContain('Say why');
    expect(asked).toMatch(/type="submit"[^>]*aria-busy="true"/);
  });
});

describe('a question whose facts changed since it was opened', () => {
  const asked = html(
    <QuestionDialog
      open
      onOpenChange={nothing}
      title="Send the pumps?"
      detail="The store is told."
      confirmLabel="Send the pumps"
      keepLabel="Not yet"
      changed={{
        attempt: 1,
        title: 'This changed',
        detail: 'Last changed by Meera.',
        wasLabel: 'What you read',
        nowLabel: 'Now',
        facts: [
          { id: 'pumps', label: 'Pumps', values: { was: '10', now: '60' } },
          { id: 'prices', label: 'Prices' },
        ],
        openAgain: { label: 'Open this page again', onPress: nothing },
      }}
      error="No answer came."
      reason={{ label: 'Why', required: false, maxLength: 50, missingText: 'Say why' }}
      onConfirm={nothing}
      failed="It did not open."
    />,
  );

  it('is a group named by what happened and described by who and what', () => {
    const [, name = '-', words = '-'] =
      /role="group" tabindex="-1" aria-labelledby="([^"]+)" aria-describedby="([^"]+)"/.exec(
        asked,
      ) ?? [];
    expect(asked).toMatch(new RegExp(`id="${name}"[^>]*>This changed<`));
    expect(asked).toMatch(new RegExp(`id="${words}"[^>]*><p[^>]*>Last changed by Meera.<`));
    // The focus reads it out, so it is no alert as well; a press after it that failed is one.
    expect(asked.match(/role="alert"/g)).toHaveLength(1);
    expect(asked).toMatch(/<p role="alert"[^>]*>.*No answer came\./);
  });

  it('shows each fact as it was and as it is, or names it alone, above the box of the reason', () => {
    expect(asked).toMatch(/>Pumps<.*What you read<.*>10<.*>Now<.*>60</);
    expect(asked.match(/<dl/g)).toHaveLength(1);
    expect(asked.indexOf('Prices')).toBeGreaterThan(asked.indexOf('60'));
    expect(asked.indexOf('Prices')).toBeLessThan(asked.indexOf('<textarea'));
  });

  it('has a button of its own to read what is only named, which sends nothing', () => {
    expect(asked).toMatch(/<button type="button"[^>]*>(<[^>]*>)*Open this page again</);
    expect(asked.indexOf('Open this page again')).toBeLessThan(asked.indexOf('<textarea'));
  });
});

describe('PhoneSort and the ticks of a phone card', () => {
  it('names every order, the current one chosen, below md only', () => {
    const sort = html(
      <PhoneSort
        label="Sort by"
        ownOrder="Newest first"
        orders={[
          { columnId: 'name', direction: 'asc', text: 'Name, A to Z' },
          { columnId: 'name', direction: 'desc', text: 'Name, Z to A' },
        ]}
        sort={{ columnId: 'name', direction: 'desc' }}
        onSortChange={nothing}
      />,
    );
    expect(sort).toMatch(/^<div class="[^"]*md:hidden/);
    expect(sort).toMatch(/<option value="1" selected="">Name, Z to A<\/option>/);
    const id = /<label for="([^"]+)"/.exec(sort)?.[1] ?? '-';
    expect(sort).toContain(`<select id="${id}"`);
  });

  it('gives the box of a row the space around it to be pressed', () => {
    const grid = html(
      <DataGrid
        caption="Leads"
        columns={[{ id: 'name', header: 'Name', cell: (r: { id: string }) => r.id }]}
        rows={[{ id: 'Chomu' }]}
        rowKey={(r) => r.id}
        empty={null}
        selectable={{
          selected: new Set(),
          onSelectedChange: nothing,
          selectAllLabel: 'Select all',
          selectRowLabel: (r) => `Select ${r.id}`,
          summary: String,
        }}
      />,
    );
    const card = grid.slice(grid.indexOf('<ul'));
    expect(card).toMatch(/<label class="phone-tick"><span><input type="checkbox"/);
    // 12 px over and under a line of 22 px, and 14 px each side of a box of 16 px.
    const styles = readFileSync(join(import.meta.dirname, 'styles.css'), 'utf8');
    expect(styles).toMatch(/@utility phone-tick \{\s*@apply [^;]*-my-3 [^;]*px-3.5 py-3;/);
  });
});
