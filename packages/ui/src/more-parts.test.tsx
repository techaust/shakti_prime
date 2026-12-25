import type * as DialogPrimitive from '@radix-ui/react-dialog';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { BesideRow, BesideRows } from './beside-row';
import { Field } from './field';
import { Fold } from './fold';
import { HeldNotice, secondsLeft } from './held-notice';
import { Input } from './input';
import { LimitBar, limitBarLayout } from './limit-bar';
import { ListBeside, rowToReturnTo } from './list-beside';
import { PlainTable, type SortedColumn } from './plain-table';
import { QuestionDialog } from './question-dialog';
import { SuggestBox } from './suggest-box';

/*
 * What each part says and how it is marked, as a server draws it. How they behave under the
 * keyboard, the pointer and a phone is the journey of /design (apps/web/e2e/design.spec.ts).
 */
const { inPlace } = vi.hoisted(() => ({
  inPlace: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock('@radix-ui/react-dialog', async (original) => ({
  ...(await original<typeof DialogPrimitive>()),
  Portal: inPlace,
}));

const html = renderToStaticMarkup;
const nothing = () => undefined;

describe('PlainTable, sorted by its headings', () => {
  interface Row {
    id: string;
    late: number;
  }
  const columns: SortedColumn<Row>[] = [
    { id: 'name', header: 'Caller', cell: (r) => r.id, sort: { by: <a href="?sort=name" /> } },
    {
      id: 'late',
      header: 'Late calls',
      cell: (r) => r.late,
      align: 'end',
      sort: {
        by: <a href="?sort=late" data-app-link="yes" />,
        now: { order: 'desc', text: 'most first' },
      },
    },
    { id: 'done', header: 'Calls made', cell: () => 3 },
  ];
  const table = html(
    <PlainTable
      caption="Callers"
      sortLabel="Sort by"
      columns={columns}
      rows={[{ id: 'North desk', late: 4 }]}
      rowKey={(r) => r.id}
    />,
  );
  const [wide = '', phone = ''] = table.split('</table>');

  it("puts the heading's words and the sign in the caller's own link", () => {
    expect(wide).toMatch(
      /<th scope="col" aria-sort="descending"[^>]*><a href="\?sort=late" data-app-link="yes" class="[^"]+"><span><svg[^>]*lucide-chevron-down.*?<\/svg><span[^>]*>Late calls<\/span><\/span><\/a>/,
    );
    expect(wide).toMatch(/<th scope="col" aria-sort="none"[^>]*><a href="\?sort=name"/);
    // Where the words begin at the left the sign follows them, in the same line of words.
    expect(wide).toMatch(/<span[^>]*>Caller<svg[^>]*lucide-chevrons-up-down/);
    // A heading that sorts nothing says nothing of it.
    expect(wide).toMatch(/<th scope="col" class="[^"]*">Calls made<\/th>/);
  });

  it('keeps the choice of order above the cards of a phone, the present one in words', () => {
    expect(phone).toMatch(/<div role="group" aria-label="Sort by" class="[^"]*@md:hidden/);
    const links = phone.slice(0, phone.indexOf('<ul')).match(/<a .*?<\/a>/g) ?? [];
    expect(links).toHaveLength(2);
    expect(links[0]).not.toContain('aria-current');
    expect(links[1]).toContain('aria-current="true"');
    expect(links[1]).toContain('Late calls, most first');
    // The card's own line is the plain heading.
    expect(phone).toMatch(/<dt[^>]*>Late calls<\/dt>/);
  });

  it('asks for the name of the orders as soon as a column sorts', () => {
    const sorts = { caption: 'Callers', columns, rows: [], rowKey: (r: Row) => r.id };
    // @ts-expect-error -- the orders above the cards would be a group without a name
    expect(html(<PlainTable {...sorts} />)).not.toContain('role="group"');
  });

  it('offers no order where nothing sorts', () => {
    const plain = html(
      <PlainTable
        caption="Callers"
        columns={[{ id: 'name', header: 'Caller', cell: (r: Row) => r.id }]}
        rows={[]}
        rowKey={(r) => r.id}
      />,
    );
    expect(plain).not.toContain('role="group"');
    expect(plain).not.toContain('aria-sort');
  });
});

describe('SuggestBox', () => {
  it('is a combobox named by its field, closed until something is typed', () => {
    const box = html(
      <Field id="item" label="Add an item" helper="Write two letters or more.">
        <SuggestBox
          text="pump"
          onTextChange={nothing}
          find={() => Promise.resolve(['Surface pump'])}
          itemKey={(item) => item}
          item={(item) => item}
          onChoose={nothing}
          words={{
            list: 'Items',
            waiting: 'Looking',
            nothing: 'None',
            failed: 'It failed',
            again: 'Try again',
            found: String,
          }}
        />
      </Field>,
    );
    const input = /<input[^>]*>/.exec(box)?.[0] ?? '';
    for (const mark of [
      'role="combobox"',
      'aria-expanded="false"',
      'aria-autocomplete="list"',
      'autoComplete="off"',
      'id="item"',
      'aria-describedby="item-helper"',
      'value="pump"',
    ]) {
      expect(input).toContain(mark);
    }
    expect(input).not.toContain('aria-controls');
    expect(box).toMatch(/<span role="status" class="sr-only"><\/span>/);
    expect(box).not.toContain('listbox');
  });
});

describe('ListBeside', () => {
  const list = (
    <BesideRows label="Replies">
      <BesideRow id="a" chosen>
        <a href="?reply=a">Chomu</a>
      </BesideRow>
      <BesideRow id="b">
        <a href="?reply=b">Bassi</a>
      </BesideRow>
    </BesideRows>
  );
  const beside = (open: boolean) =>
    html(
      <ListBeside
        listLabel="Replies to decide"
        list={list}
        chosen={open ? { id: 'a', label: 'Reply for Chomu', body: <p>Tuesday</p> } : null}
        back={<a href="?">All replies</a>}
        nothing="Choose a reply"
      />,
    );

  it('gives the list 300 px beside the item, or 264 px where it holds names', () => {
    expect(beside(true)).toContain('@2xl:grid-cols-[18.75rem_minmax(0,1fr)]');
    const narrow = html(
      <ListBeside
        listLabel="Leads"
        listWidth="narrow"
        list={list}
        chosen={null}
        back={null}
        nothing="Choose a lead"
      />,
    );
    expect(narrow).toContain('@2xl:grid-cols-[16.5rem_minmax(0,1fr)]');
  });

  it("gives the look and the mark to the caller's own link", () => {
    expect(list.type).toBe(BesideRows);
    expect(beside(true)).toMatch(/<a href="\?reply=a" data-beside-row="a" aria-current="true"/);
    expect(beside(true)).toMatch(/<a href="\?reply=b" data-beside-row="b" class/);
  });

  it('shows one of the two where there is no room for both', () => {
    const section = (markup: string, name: string) =>
      new RegExp(`<section[^>]*aria-label="${name}"[^>]*>`).exec(markup)?.[0] ?? '';
    expect(section(beside(true), 'Replies to decide')).toContain('@max-2xl:hidden');
    expect(section(beside(true), 'Reply for Chomu')).not.toContain('@max-2xl:hidden');
    expect(section(beside(false), 'Replies to decide')).not.toContain('@max-2xl:hidden');
    expect(beside(false)).not.toContain('All replies');
    expect(beside(false)).toContain('Choose a reply');
  });

  it('returns to the row that was open, or to what took its place', () => {
    expect(rowToReturnTo(['a', 'b', 'c'], 'c', 0)).toBe(2);
    expect(rowToReturnTo(['a', 'c'], 'b', 1)).toBe(1);
    expect(rowToReturnTo(['a'], 'b', 1)).toBe(0);
    expect(rowToReturnTo([], 'b', 1)).toBe(-1);
  });
});

describe('HeldNotice', () => {
  const notice = (held: { key: string } | null, keyHint?: string) =>
    html(
      <HeldNotice
        held={held}
        endsAt={null}
        seconds={10}
        pauseProps={{}}
        text={(seconds) => `The reply goes in ${String(seconds)} seconds`}
        hint="The clock stands still while you are here."
        {...(keyHint === undefined ? {} : { keyHint })}
        undoLabel="Undo"
        onUndo={nothing}
      />,
    );

  it('is ready to be read out before anything is held', () => {
    expect(notice(null)).toMatch(/<p role="status" class="sr-only"><\/p><\/div>$/);
  });

  it('is read out once, with Undo, and keeps the seconds from a screen reader', () => {
    const held = notice({ key: 'k' });
    expect(held).toMatch(
      /<p role="status"[^>]*><span>The reply goes in 10 seconds\. Undo<\/span><\/p>/,
    );
    const counting = /<span id="([^"]+)" aria-hidden="true"[^>]*>The reply goes in 10/.exec(held);
    expect(held).toContain(`aria-describedby="${counting?.[1] ?? '-'}"`);
    expect(held.match(/role="status"/g)).toHaveLength(1);
  });

  it('names the key that takes it back, in sight and read out with it', () => {
    const held = notice({ key: 'k' }, 'Press U to undo.');
    expect(held).toContain('Undo<span class="pointer-coarse:hidden">. Press U to undo.</span>');
    expect(held).toContain('Press U to undo. The clock stands still while you are here.');
  });

  it('counts whole seconds and never says nought', () => {
    expect(secondsLeft(10_000, 0)).toBe(10);
    expect(secondsLeft(10_000, 1)).toBe(10);
    expect(secondsLeft(10_000, 9_000)).toBe(1);
    expect(secondsLeft(10_000, 10_400)).toBe(1);
  });
});

describe('a question with a field', () => {
  const ask = (problem?: string) =>
    html(
      <QuestionDialog
        open
        onOpenChange={nothing}
        title="Is it ready?"
        detail="The driver is told."
        confirmLabel="Mark it ready"
        keepLabel="Not yet"
        field={{
          label: 'Weight',
          helper: 'In kg',
          control: <Input inputMode="decimal" defaultValue="" />,
          problem,
        }}
        reason={{ label: 'Why', required: false, maxLength: 50, missingText: 'Say why' }}
        onConfirm={nothing}
        failed="It did not open."
      />,
    );

  it('names it by its label, above the reason', () => {
    const asked = ask();
    const id = /<label for="([^"]+)"[^>]*>Weight<\/label>/.exec(asked)?.[1] ?? '-';
    expect(asked).toContain(`id="${id}" aria-describedby="${id}-helper"`);
    expect(asked.indexOf('Weight')).toBeLessThan(asked.indexOf('Why'));
  });

  it('says what is wrong only after a try', () => {
    const asked = ask('Write the weight first.');
    expect(asked).not.toContain('Write the weight first.');
    expect(asked).not.toContain('aria-invalid="');
  });
});

describe('LimitBar', () => {
  it('fills to the share, and past a limit marks where it was', () => {
    expect(limitBarLayout([12], 30)).toEqual({ parts: [40], total: 12, mark: 100 });
    expect(limitBarLayout([90, 30], 96)).toEqual({ parts: [75, 25], total: 120, mark: 80 });
    expect(limitBarLayout([5], 0)).toEqual({ parts: [100], total: 5, mark: 0 });
    expect(limitBarLayout([0], 0)).toEqual({ parts: [0], total: 0, mark: 0 });
    expect(limitBarLayout([-5], 10)).toEqual({ parts: [0], total: 0, mark: 100 });
  });

  const travel = (value: number) =>
    html(
      <LimitBar
        label="Travel"
        text={`₹${String(value)} of ₹100`}
        value={value}
        limit={100}
        overText="Over the limit"
      />,
    );

  it('says over the limit in words and with a sign, and only then', () => {
    expect(travel(100)).not.toContain('Over the limit');
    expect(travel(101)).toMatch(/<svg[^>]*lucide-triangle-alert.*Over the limit/);
    // The bar itself is not read out: the words hold all of it.
    expect(travel(101)).toMatch(/<div aria-hidden="true" class="relative/);
  });

  it('says a goal is met, and names the parts of a bar in two', () => {
    const met = (value: number) =>
      html(<LimitBar label="Calls" text="" value={value} goal={8} metText="Goal met" />);
    expect(met(7)).not.toContain('Goal met');
    expect(met(8)).toMatch(/lucide-check.*Goal met/);
    const two = html(
      <LimitBar
        label="Credit"
        text="₹70 of ₹100"
        value={[
          { id: 'owes', name: 'Owes', value: 50, text: '₹50' },
          { id: 'since', name: 'Since', value: 20, text: '₹20' },
        ]}
        limit={100}
        overText="Over"
      />,
    );
    expect(two).toMatch(/bg-chart-1.*bg-chart-2/);
    expect(two.match(/<li/g)).toHaveLength(2);
  });

  it('keeps the colours that name the two parts when their goal is met', () => {
    const met = html(
      <LimitBar
        label="Orders"
        text="9 of 8"
        value={[
          { id: 'pumps', name: 'Pumps', value: 5, text: '5' },
          { id: 'roofs', name: 'Rooftops', value: 4, text: '4' },
        ]}
        goal={8}
        metText="Goal met"
      />,
    );
    const [bar = '', names = ''] = met.split('<ul');
    expect(bar).toMatch(/bg-chart-1.*bg-chart-2/);
    expect(bar).not.toContain('bg-success');
    expect(names).toMatch(/bg-chart-1.*bg-chart-2.*Goal met/);
  });

  const calls = (value: number, due?: number, behindText?: string) =>
    html(
      <LimitBar
        label="Calls"
        text={`${String(value)} of 900`}
        value={value}
        goal={900}
        metText="Goal met"
        due={due}
        behindText={behindText}
      />,
    );
  const mark = (bar: string) => /style="left:clamp\([^,]+, ([\d.]+)%/.exec(bar)?.[1];

  it('marks on the way to a goal where the figure should be by now', () => {
    expect(mark(calls(812, 666))).toBe('74.00');
    // A mark past the goal stands at its end; without one, or for the first day's nought, none.
    expect(mark(calls(812, 1000))).toBe('100.00');
    expect(mark(calls(1000, 750))).toBe('75.00');
    expect(mark(calls(812))).toBeUndefined();
    expect(mark(calls(0, 0))).toBeUndefined();
  });

  it("says that the figure is behind in the caller's words, only under the mark", () => {
    expect(calls(600, 666, 'Behind')).toMatch(/bg-chart-2.*text-warning[^>]*>.*Behind/);
    expect(calls(812, 666, 'Behind')).not.toContain('Behind');
    expect(calls(900, 1000, 'Behind')).toMatch(/Goal met/);
    expect(calls(900, 1000, 'Behind')).not.toContain('Behind');
    // How far under the mark is worth a word is the caller's to say.
    expect(calls(660, 666)).not.toMatch(/bg-chart-2|text-warning/);
  });
});

describe('Fold', () => {
  it("is the browser's own details, with its count, closed unless asked", () => {
    const fold = html(
      <Fold title="Earlier rates" count="2">
        July
      </Fold>,
    );
    expect(fold).toMatch(/^<details class="[^"]*"><summary/);
    expect(fold).toMatch(/<span[^>]*>Earlier rates<\/span><span[^>]*>2<\/span><\/summary>/);
    expect(
      html(
        <Fold title="Notes" open>
          One
        </Fold>,
      ),
    ).toMatch(/^<details open=""/);
  });
});
