import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BarChart } from './bar-chart';
import { chartScale, spread } from './chart-scale';
import { LineChart } from './line-chart';

describe('chartScale', () => {
  it('stands on nought, holds every value and counts in round steps', () => {
    expect(chartScale([12, 58, 31]).ticks).toEqual([0, 20, 40, 60]);
    expect(chartScale([665000]).ticks).toEqual([0, 200000, 400000, 600000, 800000]);
    expect(chartScale([0.3, 0.1]).ticks).toEqual([0, 0.1, 0.2, 0.3]);
  });

  it('goes under nought for a loss, and copes with nothing at all', () => {
    const loss = chartScale([-30, 60]);
    expect(loss.ticks).toEqual([-50, -25, 0, 25, 50, 75]);
    expect(loss.place(0)).toBe(40);
    expect(chartScale([]).ticks).toEqual([0, 1]);
    expect(chartScale([0, 0]).place(0)).toBe(0);
  });

  it('has no half ticks for things that are counted', () => {
    expect(chartScale([1, 2]).ticks).toEqual([0, 1, 2]);
    expect(chartScale([9, 4]).ticks).toEqual([0, 3, 6, 9]);
  });

  it('holds the greatest and the least value of any set inside the chart', () => {
    for (const values of [[1], [7, 9.99], [-4, -2], [123456789], [0.004, 0.0011], [-1, 99]]) {
      const { ticks, place } = chartScale(values);
      expect(ticks.length).toBeLessThanOrEqual(7);
      for (const value of values) {
        expect(place(value)).toBeGreaterThanOrEqual(0);
        expect(place(value)).toBeLessThanOrEqual(100.0001);
      }
    }
  });
});

describe('spread', () => {
  it('moves names that would cover each other and leaves the others', () => {
    expect(spread([20, 50, 90], 10)).toEqual([20, 50, 90]);
    expect(spread([52, 50, 51], 10)).toEqual([70, 50, 60]);
    expect(spread([99, 98], 10)).toEqual([100, 90]);
  });
});

const line = (points: (number | null)[]) =>
  points.map((value) => (value === null ? null : { value, text: `₹${String(value)} lakh` }));

describe('LineChart', () => {
  const chart = renderToStaticMarkup(
    <LineChart
      caption="Orders by kind of work"
      summary="Farmer pumps rose from ₹38 lakh to ₹52 lakh."
      steps={['Jul', 'Aug', 'Sep', 'Oct']}
      lines={[
        { name: 'Farmer pumps', points: line([38, 34, 41, 52]) },
        { name: 'Home rooftop', points: line([12, null, 19, null]) },
        { name: 'Shakti Motor Pumps', points: line([5, 6, 6, 7]) },
      ]}
      tickText={(value) => `₹${String(value)} lakh`}
      stepLabel="Month"
      tableLabel="See the figures"
      emptyText="No orders yet."
    />,
  );

  it('says what it shows in words, and hides the drawing from a screen reader', () => {
    expect(chart).toContain('Farmer pumps rose from ₹38 lakh to ₹52 lakh.');
    const drawing = chart.indexOf('<svg');
    expect(chart.lastIndexOf('aria-hidden="true"', drawing)).toBeGreaterThan(-1);
    expect(chart).not.toContain('role="img"');
  });

  it('holds every figure in its table, with an empty cell for one that is not there', () => {
    const table = chart.slice(chart.indexOf('<table'));
    expect(table).toContain('<caption class="sr-only">Orders by kind of work</caption>');
    expect(table.match(/<th scope="col"/g)).toHaveLength(4);
    expect(table).toMatch(
      /<th scope="row"[^>]*>Aug<\/th><td[^>]*>₹34 lakh<\/td><td[^>]*><\/td><td[^>]*>₹6 lakh<\/td>/,
    );
  });

  const paths = (markup: string) =>
    [...markup.matchAll(/<path d="(M[^"]*)"[^>]*class="fill-none ([\w-]+)"/g)].map((p) => ({
      moves: p[1]?.match(/M/g)?.length,
      colour: p[2],
    }));

  it('breaks a line where a figure is missing', () => {
    expect(paths(chart)).toEqual([
      { moves: 1, colour: 'stroke-chart-1' },
      { moves: 2, colour: 'stroke-chart-2' },
      { moves: 1, colour: 'stroke-chart-3' },
    ]);
    expect(chart).not.toContain('stroke-dasharray');
  });

  it('names each line where it ends, a line that stops early too, and never cuts a name', () => {
    const at = (name: string) =>
      new RegExp(`style="left:([\\d.]+)%;top:[\\d.]+%"><span[^>]*></span><span[^>]*>${name}<`).exec(
        chart,
      )?.[1];
    expect(at('Farmer pumps')).toBe('100.00');
    expect(at('Shakti Motor Pumps')).toBe('100.00');
    // Its last figure is the third of four.
    expect(at('Home rooftop')).toBe('66.67');
    expect(chart).not.toContain('truncate');
  });

  it('ends each line in a dot, and gives one to a figure alone between two gaps', () => {
    const dots = [
      ...chart.matchAll(/class="[^"]*size-2\.5[^"]*group-hover:block (block|hidden) /g),
    ];
    // Three ends, and the first and the third figure of the broken line, each alone; its third is
    // its end as well.
    expect(dots.filter((dot) => dot[1] === 'block')).toHaveLength(4);
  });

  it('has the names above it only where it is too narrow for them beside the lines', () => {
    expect(chart).toMatch(/<ul aria-hidden="true"[^>]*@xs:hidden[^>]*>.*Farmer pumps.*<\/ul>/);
  });

  const against = (points: (number | null)[], before: (number | null)[]) =>
    renderToStaticMarkup(
      <LineChart
        caption="This year and last"
        summary="This year is ahead."
        // A year from December to December has the same name at both ends.
        steps={['Dec', 'Jan', 'Dec']}
        lines={[{ name: 'This year', points: line(points) }]}
        before={{ name: 'Last year', points: line(before) }}
        tickText={(value) => `₹${String(value)} lakh`}
        stepLabel="Month"
        tableLabel="See the figures"
        emptyText="No orders yet."
      />,
    );

  it('dashes the period before, and draws two steps of one name', () => {
    const both = against([3, 4, 5], [2, 2, 3]);
    expect(paths(both).map((p) => p.colour)).toEqual(['stroke-text-subtle', 'stroke-chart-1']);
    expect(both.match(/stroke-dasharray/g)).toHaveLength(1);
    expect(both.match(/<th scope="row"[^>]*>Dec</g)).toHaveLength(2);
  });

  it('has no name and no end for a line without a figure', () => {
    const one = against([3, 4, 5], [null, null, null]);
    expect(one.match(/top:[\d.]+%"><span[^>]*><\/span><span[^>]*>Last year</g)).toBeNull();
    expect(one).toMatch(/<th scope="col"[^>]*>Last year</);
  });

  it('says that there is nothing, in place of an empty drawing and an empty table', () => {
    const none = against([null, null, null], [null, null, null]);
    expect(none).toContain('No orders yet.');
    expect(none).not.toMatch(/<svg|<table|This year is ahead|1 lakh/);
  });
});

describe('BarChart', () => {
  const chart = renderToStaticMarkup(
    <BarChart
      caption="Past due by village"
      summary="Bagru owes the most, ₹10 lakh."
      nameLabel="Village"
      valueLabel="Past due"
      bars={[
        {
          id: 'a',
          name: 'Bagru',
          value: 10,
          text: '₹10 lakh',
          before: { value: 5, text: '₹5 lakh last month' },
        },
        { id: 'b', name: 'Chomu', value: -5, text: '−₹5 lakh' },
        { id: 'c', name: 'Dudu', value: 0, text: '₹0' },
      ]}
      emptyText="Nobody owes anything."
    />,
  );

  it('is itself the table, its bars hidden from a screen reader', () => {
    expect(chart).toContain('<caption class="sr-only">Past due by village</caption>');
    expect(chart).toMatch(/<th scope="row"[^>]*>Bagru<\/th>/);
    expect(chart).toContain('₹5 lakh last month');
    expect(chart.match(/<span aria-hidden="true"/g)).toHaveLength(3);
  });

  it('draws each bar from nought, a loss to its left', () => {
    const places = [...chart.matchAll(/style="left:([\d.]+)%;width:([\d.]+)%"/g)].map((m) => [
      Number(m[1]),
      Number(m[2]),
    ]);
    const [gain, before, loss] = places;
    expect(gain?.[0]).toBe(before?.[0]);
    expect((loss?.[0] ?? 0) + (loss?.[1] ?? 0)).toBeCloseTo(gain?.[0] ?? -1, 1);
    expect(gain?.[1]).toBeCloseTo(2 * (before?.[1] ?? 0), 1);
  });

  it('gives a small figure a bar that can be seen, and nought none', () => {
    const bars = [...chart.matchAll(/class="(bg-chart-1[^"]*)" style="[^"]*width:([\d.]+)%"/g)];
    expect(bars.map((bar) => [bar[2] === '0.00', bar[1]?.includes('min-w-0.5')])).toEqual([
      [false, true],
      [false, true],
      [true, false],
    ]);
  });

  it('says that there is nothing when it has no bar', () => {
    const none = renderToStaticMarkup(
      <BarChart
        caption="Past due by village"
        summary="Bagru owes the most."
        nameLabel="Village"
        valueLabel="Past due"
        bars={[]}
        emptyText="Nobody owes anything."
      />,
    );
    expect(none).toContain('Nobody owes anything.');
    expect(none).not.toMatch(/<table|Bagru/);
  });
});
