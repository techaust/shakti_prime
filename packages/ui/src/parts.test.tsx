import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BarChart } from './bar-chart';
import { Button } from './button';
import { EmptyState } from './empty-state';
import { Facts } from './facts';
import { FailedState } from './failed-state';
import { Figure, Figures } from './figure';
import { NoticeBand } from './notice-band';
import { PageTab, PageTabs } from './page-tabs';
import { PlainTable, type PlainTableColumn } from './plain-table';
import { Section } from './section';
import { BoardSkeleton, FormSkeleton, ListSkeleton, RecordSkeleton } from './skeletons';
import { StepLine, type Step } from './step-line';
import { Switch } from './switch';
import { TodoItem, TodoList } from './todo-list';
import { WaitBand } from './wait-band';

const html = renderToStaticMarkup;
/** What a person hears: the words, without the tags and the parts hidden from a screen reader. */
const heard = (markup: string) =>
  markup
    .replace(/<svg[^>]*>.*?<\/svg>/g, '')
    .replace(/<(\w+)[^>]*aria-hidden="true"[^>]*>[^<]*<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/ ([,.])/g, '$1')
    .trim();

describe('PageTabs', () => {
  const tabs = html(
    <PageTabs label="Views of this order">
      <PageTab href="/orders/1" current count="6">
        Items
      </PageTab>
      <PageTab href="/orders/1?view=papers" count="2" urgentText="2 need you">
        Papers
      </PageTab>
      <PageTab asChild count="4">
        <a href="?view=dispatch" data-app-link="yes">
          Dispatch
        </a>
      </PageTab>
    </PageTabs>,
  );

  it('is a named row of links, the open one marked', () => {
    expect(tabs).toContain('<nav aria-label="Views of this order"');
    expect(tabs.match(/aria-current="page"/g)).toHaveLength(1);
    expect(tabs).toMatch(/<a href="\/orders\/1" aria-current="page"/);
    expect(tabs).toMatch(/<a href="\/orders\/1\?view=papers" class/);
  });

  it('says a count that needs the person in words, not by its colour', () => {
    expect(heard(tabs)).toBe('Items 6 Papers 2 2 need you Dispatch 4');
  });

  it("gives its look and its count to the app's own link", () => {
    expect(tabs).toMatch(/<a href="\?view=dispatch" data-app-link="yes" class="[^"]+">/);
    expect(tabs).not.toMatch(/<a[^>]*><a/);
  });
});

describe('the bands', () => {
  it('reads a failure out at once and a result in its turn', () => {
    expect(html(<NoticeBand tone="failed" title="Nothing was saved" />)).toMatch(
      /^<div role="alert"/,
    );
    expect(html(<NoticeBand tone="done" title="The price list is in force" />)).toMatch(
      /^<div role="status"/,
    );
    expect(html(<NoticeBand tone="plain" title="Prices change at midnight" />)).not.toContain(
      'role=',
    );
  });

  it('has a sign of its own for each meaning, hidden from a screen reader', () => {
    const sign = (markup: string) => /<svg[^>]*class="lucide (lucide-[\w-]+)/.exec(markup)?.[1];
    const signs = [
      html(<WaitBand tone="you" title="Approve it" />),
      html(<WaitBand tone="others" title="Waits for Accounts" />),
      html(<WaitBand tone="failed" title="It was not sent" />),
      html(<NoticeBand tone="done" title="Sent" />),
      html(<NoticeBand tone="plain" title="Good to know" />),
    ].map(sign);
    expect(signs).not.toContain(undefined);
    expect(new Set(signs).size).toBe(5);
  });

  it('is a place of the page with a name when it says what a record waits for', () => {
    const band = html(<WaitBand tone="you" title="This order waits for you" />);
    const id = /role="region" aria-labelledby="([^"]+)"/.exec(band)?.[1] ?? '-';
    expect(band).toContain(`<p id="${id}"`);
    // One that went wrong is still read out at once; a notice is no place of its own.
    expect(html(<WaitBand tone="failed" title="It did not go" />)).toContain('role="alert"');
    expect(html(<NoticeBand tone="plain" title="Good to know" />)).not.toContain('role=');
  });

  it('is amber while it waits for somebody else, with who decides at the end of the line', () => {
    const band = html(
      <WaitBand tone="others" title="Waits for approval" who="An Executive decides" />,
    );
    expect(band).toMatch(/^<div role="region" aria-labelledby="[^"]+" class="[^"]*bg-warning-soft/);
    expect(band).toMatch(/<\/div><p class="[^"]*">An Executive decides<\/p><\/div>$/);
  });

  it('names who decides and holds the one action', () => {
    const band = html(
      <WaitBand
        tone="others"
        title="Waits for approval"
        detail="The dealer is over the limit."
        who="An Executive decides"
        action={<Button>Send a reminder</Button>}
      />,
    );
    expect(heard(band)).toBe(
      'Waits for approval The dealer is over the limit. An Executive decides Send a reminder',
    );
  });
});

describe('Section', () => {
  it('is named by its heading, at the level it is given', () => {
    const section = html(
      <Section title="Past due" note="By age" link={<a href="/due">See all</a>} level={3}>
        <p>Rows</p>
      </Section>,
    );
    const id = /aria-labelledby="([^"]+)"/.exec(section)?.[1] ?? '-';
    expect(section).toContain(`<h3 id="${id}"`);
    expect(heard(section)).toBe('Past due By age See all Rows');
  });
});

describe('Facts', () => {
  it('pairs each label with its value, on one line or stacked', () => {
    const items = [
      { id: 'limit', label: 'Credit limit', value: '₹5,00,000', numeric: true },
      { id: 'terms', label: 'Terms', value: 'Not set' },
    ];
    const line = html(<Facts items={items} />);
    expect(line).toMatch(
      /<dt[^>]*>Credit limit<\/dt><dd class="[^"]*text-right[^"]*tabular-nums[^"]*">₹5,00,000<\/dd>/,
    );
    const stacked = html(<Facts items={items} layout="stacked" />);
    expect(stacked).not.toContain('text-right');
    expect(heard(stacked)).toBe('Credit limit ₹5,00,000 Terms Not set');
    // A column that may be narrower than its longest word, such as an email.
    expect(line).toMatch(/^<dl class="grid grid-cols-1 /);
    expect(stacked).toMatch(/^<dl class="grid grid-cols-1 /);
  });
});

describe('Figure', () => {
  it('says how it compares in words, with an arrow for the way it went', () => {
    const worse = html(
      <Figures>
        <Figure
          label="Past due"
          value="₹6,65,000"
          comparison={{ text: '₹40,000 more than last month', sense: 'worse', went: 'up' }}
        />
      </Figures>,
    );
    expect(worse).toMatch(/^<dl/);
    expect(worse).toContain('lucide-trending-up');
    expect(worse).toContain('text-danger');
    expect(heard(worse)).toBe('Past due ₹6,65,000 ₹40,000 more than last month');
  });

  it('never breaks an amount, and makes it smaller where it has no room', () => {
    const crores = html(
      <Figure
        label="Due"
        value="₹21,40,00,000"
        comparison={{ text: 'As before', sense: 'same' }}
      />,
    );
    expect(crores).toMatch(
      /<dd class="[^"]*whitespace-nowrap[^"]*" style="font-size:min\([^"]*cqi\)">₹21,40,00,000</,
    );
  });

  it('draws no arrow for a figure that stayed, and may hold what to do instead', () => {
    const same = html(
      <Figure label="Orders" value="12" comparison={{ text: 'As last week', sense: 'same' }} />,
    );
    expect(same).not.toContain('<svg');
    const act = html(<Figure label="Unpriced" value="3" action={<a href="/x">Set prices</a>} />);
    expect(act).toContain('<a href="/x">Set prices</a>');
  });
});

describe('TodoList', () => {
  it('says how late a thing is before its detail', () => {
    const list = html(
      <TodoList label="Next up">
        <TodoItem
          icon={<svg />}
          title="Call Chomu"
          detail="Asked for a price"
          lateText="Late by 2 hours"
          action={<Button size="sm">Call</Button>}
        />
        <TodoItem title="Confirm a visit" />
      </TodoList>,
    );
    expect(list).toContain('<ul aria-label="Next up"');
    expect(heard(list)).toBe('Call Chomu Late by 2 hours · Asked for a price Call Confirm a visit');
    expect(list.match(/bg-danger-soft/g)).toHaveLength(1);
  });
});

interface Row {
  id: string;
  village: string;
  size: string;
  amount: string;
}
const rows: Row[] = [
  { id: 'a', village: 'Chomu', size: '5 HP', amount: '₹1,000' },
  { id: 'b', village: 'Bassi', size: '3 HP', amount: '₹2,000' },
];
const columns: PlainTableColumn<Row>[] = [
  { id: 'size', header: 'Size', cell: (r) => r.size, hideOnPhone: true },
  { id: 'village', header: 'Village', cell: (r) => r.village, primary: true },
  { id: 'amount', header: 'Amount', cell: (r) => r.amount, align: 'end', numeric: true },
];

describe('PlainTable', () => {
  const table = html(
    <PlainTable
      caption="Orders by village"
      columns={columns}
      rows={rows}
      rowKey={(r) => r.id}
      actions={{ label: 'Actions', cell: (r) => <a href={`/o/${r.id}`}>Open</a> }}
      foot={{ label: 'In all', values: { amount: '₹3,000' } }}
    />,
  );
  const [wide = '', phone = ''] = table.split('</table>');

  it('has a caption, headings and each row named by its main column', () => {
    expect(wide).toContain('<caption class="sr-only">Orders by village</caption>');
    expect(wide.match(/<th scope="col"/g)).toHaveLength(4);
    expect(wide).toMatch(/<th scope="row"[^>]*>Chomu<\/th>/);
    expect(wide).toMatch(/<tfoot>.*<th scope="row"[^>]*>In all<\/th>.*₹3,000.*<\/tfoot>/);
  });

  it('is a list of rows on a phone, with the totals last', () => {
    expect(phone).toMatch(/<ul class="[^"]*@md:hidden[^"]*" aria-label="Orders by village">/);
    expect(phone).not.toContain('5 HP');
    // The name under the figure is for the eye; a screen reader has it before the figure.
    expect(heard(phone.replaceAll(/<span aria-hidden="true"[^>]*>[^<]*<\/span>/g, ''))).toBe(
      'Chomu Amount ₹1,000 Open Bassi Amount ₹2,000 Open In all Amount ₹3,000',
    );
  });
});

describe('PlainTable, by its own width', () => {
  const [wide = '', phone = ''] = html(
    <PlainTable
      caption="Orders"
      columns={columns}
      rows={rows}
      rowKey={(r) => r.id}
      actions={{ label: 'Actions', cell: () => <Button>Decide on the credit limit</Button> }}
    />,
  ).split('</table>');

  it('takes its form from its place, not from the screen', () => {
    expect(wide).toMatch(/^<div class="@container"><div class="[^"]*hidden[^"]*@md:block"/);
    // Nothing of the screen's width hides the rows.
    expect(/<ul class="([^"]*)"/.exec(phone)?.[1]?.split(' ')).not.toContain('md:hidden');
  });

  it('slides inside itself when it does not fit, and lets a button take two lines on a phone', () => {
    expect(wide).toContain('overflow-x-auto');
    expect(phone).toMatch(/<div class="[^"]*max-md:\[&amp;&gt;\*\]:whitespace-normal/);
  });
});

describe('EmptyState and FailedState', () => {
  it('puts a title over the sentence only when it is given one', () => {
    expect(html(<EmptyState title="No quotes yet" message="Make the first." />)).toContain(
      '<p class="font-semibold">No quotes yet</p><p class="text-text-muted">Make the first.</p>',
    );
  });

  it('has no box under a title, and keeps the dashed one of the screens of today', () => {
    expect(html(<EmptyState title="No quotes yet" message="Make the first." />)).not.toContain(
      'border',
    );
    expect(html(<EmptyState message="No quotes yet." />)).toContain(
      '<div class="flex flex-col items-center justify-center gap-4 px-6 py-12 text-center border-border rounded-lg border border-dashed">',
    );
  });

  it('reads out what failed, with one way on', () => {
    const failed = html(
      <FailedState
        title="The orders did not open"
        detail="Check the connection and try again."
        reference="If it stays so, give the code 7F3A."
        retryLabel="Try again"
        onRetry={() => undefined}
      />,
    );
    expect(failed).toMatch(/^<div role="alert"/);
    expect(failed.match(/<button/g)).toHaveLength(1);
    expect(heard(failed)).toBe(
      'The orders did not open Check the connection and try again. If it stays so, give the code 7F3A. Try again',
    );
  });

  it('leads elsewhere when trying again cannot help', () => {
    const failed = html(
      <FailedState
        title="This page is not here"
        detail="It may have moved."
        action={<a href="/home">Go to Home</a>}
      />,
    );
    expect(failed).toContain('<a href="/home">Go to Home</a>');
    expect(failed).not.toContain('<button');
  });
});

describe('the loading shapes', () => {
  it('say in words what is on its way and keep their shapes to the eye', () => {
    const shapes = [
      html(<ListSkeleton label="Getting your calls" rows={3} />),
      html(<RecordSkeleton label="Getting the order" />),
      html(<FormSkeleton label="Getting the form" fields={2} />),
      html(<BoardSkeleton label="Getting the board" />),
    ];
    for (const shape of shapes) {
      expect(shape).toMatch(/^<div role="status" class="[^"]*"><span class="sr-only">Getting/);
      // Everything after the words is hidden from a screen reader.
      const rest = shape.slice(shape.indexOf('</span>') + 7);
      expect(rest).toMatch(/^<div aria-hidden="true"/);
      expect(heard(shape)).toMatch(/^Getting (your calls|the order|the form|the board)$/);
    }
  });
});

describe('StepLine', () => {
  const steps: Step[] = [
    { id: 'a', name: 'Survey', state: 'done', stateText: 'Done', detail: '12-12-2026' },
    { id: 'b', name: 'Dispatch', state: 'now', stateText: 'Now' },
    { id: 'c', name: 'Install', state: 'next', stateText: 'To come' },
  ];
  const line = html(
    <StepLine
      label="Steps of this project"
      steps={steps}
      progressText="Step 2 of 3: Dispatch"
      nextText="Next: Install"
      allLabel="See every step"
    />,
  );
  const wide = line.slice(0, line.indexOf('</ol>'));

  it('says each step with its state, and marks the one of today', () => {
    expect(heard(wide)).toBe('Survey, Done 12-12-2026 Dispatch, Now Install, To come');
    expect(wide.match(/aria-current="step"/g)).toHaveLength(1);
  });

  it('numbers what is not done and ticks what is', () => {
    expect(wide.match(/lucide-check/g)).toHaveLength(1);
    expect(wide).toMatch(/aria-hidden="true"[^>]*>2<\/span>/);
    expect(wide).toMatch(/aria-hidden="true"[^>]*>3<\/span>/);
  });

  it('says where it is on a phone, with the whole list behind one press', () => {
    const phone = line.slice(line.indexOf('</ol>'));
    expect(heard(phone)).toMatch(/^Step 2 of 3: Dispatch Next: Install See every step Survey/);
    expect(phone).toContain('<details');
  });
});

describe('with a contrast theme of the system, which takes every fill away', () => {
  const chart = html(
    <BarChart
      caption="Past due"
      summary="Bagru owes the most."
      nameLabel="Village"
      valueLabel="Past due"
      bars={[{ id: 'a', name: 'Bagru', value: 5, text: '₹5 lakh' }]}
      emptyText="Nobody owes anything."
    />,
  );
  const steps = html(
    <StepLine
      label="Steps"
      steps={[{ id: 'a', name: 'Survey', state: 'done', stateText: 'Done' }]}
      progressText="Step 1 of 1"
      allLabel="See every step"
    />,
  );

  it('keeps the bars of a chart and of the steps', () => {
    for (const bar of [
      ...(chart.match(/class="[^"]*bg-chart-1[^"]*"/g) ?? ['none']),
      ...(steps.match(/class="h-1(?:\.5)? [^"]*rounded-full[^"]*"/g) ?? ['none']),
    ]) {
      expect(bar).toContain('forced-color-adjust-none');
    }
  });

  it('draws the thumb of a switch by a border, so that its side can be seen', () => {
    const thumb = html(<Switch label="Taking leads" checked onCheckedChange={() => undefined} />);
    expect(thumb).toMatch(/class="[^"]*size-4 [^"]*border border-transparent/);
  });
});
