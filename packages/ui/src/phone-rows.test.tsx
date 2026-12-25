import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup as html } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CardList } from './card-list';
import { DataGrid, type DataGridColumn } from './data-grid';
import { Facts } from './facts';
import { Field } from './field';
import { keepDates } from './keep-dates';
import { endField, phoneField, PhoneRow, type CardField } from './phone-rows';
import { UnitInput } from './unit-input';

/*
 * A table's row on a phone: what stands where, what a screen reader hears, and what can be pressed.
 * How it holds on a small screen with large text is the journey of /design (e2e/design.spec.ts).
 */

/** The words without what only the eye gets. */
const heard = (markup: string) =>
  markup
    .replaceAll(/<span aria-hidden="true"[^>]*>[^<]*<\/span>/g, '')
    .replaceAll(/<[^>]+>/g, ' ')
    .replaceAll(/\s+/g, ' ')
    .trim();

const styles = readFileSync(join(import.meta.dirname, 'styles.css'), 'utf8');
/** What the kit's styles say of a part of the row. */
const rule = (name: string) =>
  styles.split('@utility ').find((part) => part.startsWith(`${name} {`)) ?? '';

const field = (
  id: string,
  value: CardField['value'],
  more: Partial<CardField> = {},
): CardField => ({
  id,
  label: `The ${id}`,
  value,
  ...more,
});

describe('what stands at the right of the name', () => {
  it('is the value marked for it, else the last number', () => {
    const fields = [field('orders', 3, { numeric: true }), field('due', 5, { numeric: true })];
    expect(endField(fields)?.id).toBe('due');
    expect(endField([...fields, field('state', 'Late', { place: 'end' })])?.id).toBe('state');
    expect(endField([field('orders', 3, { numeric: true, place: 'line' })])).toBeUndefined();
    expect(endField([field('village', 'Chomu')])).toBeUndefined();
  });

  it('has its name under it, unless it says what it is by itself', () => {
    const total = field('total', '₹2,40,000', { numeric: true });
    const shown = html(<PhoneRow title="Chomu" fields={[total]} />);
    expect(shown).toContain('<div class="phone-line" data-figure="The total">');
    // The words stand in the page once.
    expect(shown.match(/>The total</g)).toHaveLength(1);
    const bare = html(<PhoneRow title="Chomu" fields={[{ ...total, labelHidden: true }]} />);
    expect(bare).not.toContain('data-figure');
    // A name that is more than words is drawn as it is.
    const named = html(<PhoneRow title="Chomu" fields={[{ ...total, label: <b>Total</b> }]} />);
    expect(named).toContain('<span aria-hidden="true"><b>Total</b></span>');
    // Either way a screen reader hears it once, before the figure.
    for (const row of [shown, bare]) expect(heard(row)).toBe('Chomu The total ₹2,40,000');
  });
});

describe('what a column says about a phone', () => {
  const column = { id: 'visits', header: 'Visits this month' };

  it('may give it a shorter name, or none that shows', () => {
    expect(phoneField(column, 3)).toMatchObject({ label: 'Visits this month', labelHidden: false });
    expect(phoneField({ ...column, phoneLabel: 'Visits' }, 3).label).toBe('Visits');
    expect(phoneField({ ...column, phoneLabel: null }, 3)).toMatchObject({
      label: 'Visits this month',
      labelHidden: true,
    });
  });

  it('may give it a place', () => {
    expect(phoneField(column, 3).place).toBeUndefined();
    expect(phoneField({ ...column, phonePlace: 'own' }, 3).place).toBe('own');
  });
});

describe('a row', () => {
  it('leaves out what has no value, and its button when there is none', () => {
    const row = html(
      <PhoneRow
        title="Chomu"
        fields={[field('phone', ''), field('note', null), field('stage', 'New')]}
        actions={false}
      />,
    );
    expect(heard(row)).toBe('Chomu The stage New');
    expect(row).not.toContain('empty:hidden');
    // A cell that draws nothing by itself takes its name away with it.
    expect(rule('phone-value')).toMatch(/&:has\(dd:empty[^{]*\{\s*@apply hidden;/);
  });

  it('puts its button at the right, and under a figure at full width', () => {
    const button = <a href="/decide">Decide</a>;
    const alone = html(<PhoneRow title="Chomu" fields={[]} actions={button} />);
    expect(alone).not.toContain('basis-full');
    const total = [field('total', 5, { numeric: true })];
    expect(html(<PhoneRow title="Chomu" fields={total} actions={button} />)).toContain(
      'basis-full',
    );
  });

  it('makes the link of its name and those among its values 44 px high', () => {
    const row = html(
      <PhoneRow
        title={<a href="/chomu">Chomu</a>}
        fields={[field('phone', <a href="tel:1">Call</a>)]}
      />,
    );
    expect(row).toMatch(/<div class="phone-name[^>]*><a href="\/chomu">/);
    expect(row).toMatch(/<div class="phone-value[^>]*><dt.*<a href="tel:1">/);
    // A line of 22 px with 12 px over and under it; the kit's own buttons are high enough.
    for (const part of ['phone-name', 'phone-value', 'phone-end']) {
      expect(rule(part), part).toMatch(
        /& :is\(a, button\):not\(\.inline-flex\) \{\s*@apply [^;]*\bpy-3\b/,
      );
    }
  });
});

describe('CardList and DataGrid', () => {
  it('draw the same row', () => {
    const columns: DataGridColumn<{ id: string }>[] = [
      { id: 'name', header: 'Village', cell: (r) => r.id },
      { id: 'due', header: 'Due', cell: () => '₹5', numeric: true },
      { id: 'why', header: 'Why', cell: () => 'Late', hideOnPhone: true },
      {
        id: 'go',
        header: <span className="sr-only">Actions</span>,
        cell: () => <a href="/go">Go</a>,
      },
    ];
    const grid = html(
      <DataGrid
        caption="Villages"
        columns={columns}
        rows={[{ id: 'Chomu' }]}
        rowKey={(r) => r.id}
        empty={null}
      />,
    );
    const list = html(
      <CardList
        label="Villages"
        items={[
          {
            key: 'a',
            title: 'Chomu',
            fields: [{ id: 'due', label: 'Due', value: '₹5', numeric: true }],
            actions: <a href="/go">Go</a>,
          },
        ]}
      />,
    );
    const rowOf = (markup: string) => /<li.*<\/li>/.exec(markup)?.[0];
    expect(rowOf(grid)).toBe(rowOf(list));
    // The server knows no screen: its page has the table too, and the styles show one of the two.
    expect(grid).toContain('hidden md:block');
    expect(grid).toMatch(/<ul class="[^"]*md:hidden" aria-label="Villages">/);
  });
});

describe('the column of a row’s buttons', () => {
  const button = (rowAction?: boolean, id = 'actions'): DataGridColumn<{ id: string }> => ({
    id,
    header: 'What to do',
    cell: () => <button type="button">Rename</button>,
    ...(rowAction === undefined ? {} : { rowAction }),
  });
  const rows = (column: DataGridColumn<{ id: string }>) =>
    /<li.*<\/li>/.exec(
      html(
        <DataGrid
          caption="Villages"
          columns={[{ id: 'name', header: 'Village', cell: (r) => r.id }, column]}
          rows={[{ id: 'Chomu' }]}
          rowKey={(r) => r.id}
          empty={null}
        />,
      ),
    )?.[0] ?? '';

  it('loses its name on a phone, by its id or when it says so', () => {
    expect(heard(rows(button()))).toBe('Chomu Rename');
    expect(heard(rows(button(true, 'open')))).toBe('Chomu Rename');
    expect(rows(button())).toContain('phone-actions');
    expect(heard(rows(button(undefined, 'open')))).toBe('Chomu What to do Rename');
    expect(heard(rows(button(false)))).toBe('Chomu What to do Rename');
  });
});

describe('a date', () => {
  const held = '<span class="whitespace-nowrap">24-12-2026</span>';

  it('is held together in words, in a row and in facts, and nothing else is touched', () => {
    expect(html(<p>{keepDates('Held since 24-12-2026, by Kavita')}</p>)).toBe(
      `<p>Held since ${held}, by Kavita</p>`,
    );
    // The day in a `time`, and not its hour with it.
    expect(html(<p>{keepDates(<time dateTime="x">24-12-2026 17:18</time>)}</p>)).toBe(
      `<p><time dateTime="x">${held} 17:18</time></p>`,
    );
    expect(keepDates('SO-1184')).toBe('SO-1184');
    expect(keepDates(3)).toBe(3);
    expect(html(<PhoneRow title="Chomu" fields={[field('day', '24-12-2026')]} />)).toContain(held);
    expect(html(<Facts items={[field('day', '24-12-2026')]} />)).toContain(held);
  });
});

describe('UnitInput', () => {
  it('has the unit in its name, inside a field and with a name of its own', () => {
    const inField = html(
      <Field id="depth" label="Depth" helper="From the top" error="Write it first">
        <UnitInput unit="metre" />
      </Field>,
    );
    expect(inField).toContain('<label for="depth" id="depth-field-label"');
    expect(inField).toContain('aria-labelledby="depth-field-label depth-unit"');
    expect(inField).toMatch(/<span id="depth-unit"[^>]*>metre<\/span>/);
    expect(inField).toContain('aria-describedby="depth-error depth-helper"');
    expect(inField).toContain('aria-invalid="true"');
    const own = html(<UnitInput id="price" aria-label="New price" unit="₹" unitFirst />);
    expect(own).toContain('aria-labelledby="price price-unit"');
    expect(own.indexOf('₹')).toBeLessThan(own.indexOf('<input'));
  });

  it('is described by its unit where its label is not known, and is a plain box without one', () => {
    const bare = html(<UnitInput id="share" unit="%" aria-describedby="hint" />);
    expect(bare).toContain('aria-describedby="hint share-unit"');
    expect(html(<UnitInput id="share" />)).not.toContain('unit');
  });
});
