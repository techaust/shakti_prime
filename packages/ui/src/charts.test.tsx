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
        { name: 'Home rooftop', points: line([12, null, 19, 22]) },
      ]}
      before={{ name: 'Last year', points: line([30, 30, 31, 33]) }}
      tickText={(value) => `₹${String(value)} lakh`}
      stepLabel="Month"
      tableLabel="See the figures"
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
      /<th scope="row"[^>]*>Aug<\/th><td[^>]*>₹30 lakh<\/td><td[^>]*>₹34 lakh<\/td><td[^>]*><\/td>/,
    );
  });

  it('breaks a line where a figure is missing and dashes the period before', () => {
    const paths = [...chart.matchAll(/<path d="(M[^"]*)"[^>]*class="fill-none ([\w-]+)"/g)];
    expect(paths.map((p) => p[2])).toEqual([
      'stroke-text-subtle',
      'stroke-chart-1',
      'stroke-chart-2',
    ]);
    expect(paths[2]?.[1]?.match(/M/g)).toHaveLength(2);
    expect(chart.match(/stroke-dasharray/g)).toHaveLength(1);
  });

  it('names each line beside its end and above the chart on a phone', () => {
    expect(chart).toMatch(/<ul aria-hidden="true"[^>]*md:hidden[^>]*>.*Farmer pumps.*<\/ul>/);
    expect(chart).toMatch(/max-md:hidden[^>]*>.*Farmer pumps/);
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
      ]}
    />,
  );

  it('is itself the table, its bars hidden from a screen reader', () => {
    expect(chart).toContain('<caption class="sr-only">Past due by village</caption>');
    expect(chart).toMatch(/<th scope="row"[^>]*>Bagru<\/th>/);
    expect(chart).toContain('₹5 lakh last month');
    expect(chart.match(/<span aria-hidden="true"/g)).toHaveLength(2);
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
});
