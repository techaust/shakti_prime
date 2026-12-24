import { describe, expect, it } from 'vitest';
import {
  chartColors,
  colourDistance,
  DISTANCE_MINIMUMS,
  resolve,
  type Contrast,
  type Sight,
  type Theme,
} from './tokens';

const LEVELS: [Theme, Contrast][] = [
  ['light', 'standard'],
  ['dark', 'standard'],
  ['light', 'high'],
  ['dark', 'high'],
];

type Pair = readonly [a: string, b: string];

/** The chart colours of one theme, each beside the next, as a chart with every colour draws them. */
function neighbours(theme: Theme, contrast: Contrast = 'standard'): Pair[] {
  const values = chartColors.map((name) => resolve(theme, contrast)[name]);
  return values.slice(1).map((value, i): Pair => [values[i] ?? value, value]);
}

/** The first three in any order: a line chart has at most three lines, and lines cross. */
function firstThree(theme: Theme, contrast: Contrast): Pair[] {
  const t = resolve(theme, contrast);
  return [
    [t['chart-1'], t['chart-2']],
    [t['chart-1'], t['chart-3']],
    [t['chart-2'], t['chart-3']],
  ];
}

const closest = (pairs: readonly Pair[], ...sights: Sight[]) =>
  Math.min(...pairs.flatMap(([a, b]) => sights.map((sight) => colourDistance(a, b, sight))));

describe('colourDistance', () => {
  it('is 0 for one colour and 100 from black to white, for every kind of sight', () => {
    for (const sight of ['full', 'protan', 'deutan'] as const) {
      expect(colourDistance('#0E9384', '#0E9384', sight)).toBe(0);
      expect(colourDistance('#000000', '#FFFFFF', sight)).toBeCloseTo(100, 1);
    }
  });

  it('brings a red and a green together for red-green colour-blind sight', () => {
    const [red, green] = ['#C4407F', '#0E9384'];
    expect(colourDistance(red, green)).toBeGreaterThan(25);
    expect(colourDistance(red, green, 'deutan')).toBeLessThan(2);
  });
});

describe('the chart colours (docs/08-design-system.md §2.4, §2.5)', () => {
  it('are five, each with a value of its own in both themes', () => {
    expect(chartColors).toHaveLength(5);
    for (const [theme, contrast] of LEVELS) {
      const t = resolve(theme, contrast);
      expect(new Set(chartColors.map((name) => t[name])).size).toBe(5);
    }
  });

  it('keep the distances the approved drawing measured', () => {
    expect(closest(neighbours('light'), 'full')).toBeCloseTo(17.4, 1);
    expect(closest(neighbours('dark'), 'full')).toBeCloseTo(18.3, 1);
    expect(closest(neighbours('light'), 'protan', 'deutan')).toBeCloseTo(11.8, 1);
    expect(closest(neighbours('dark'), 'protan', 'deutan')).toBeCloseTo(12.6, 1);
  });

  it.each(LEVELS)('keep neighbours apart in %s at %s contrast', (theme, contrast) => {
    const pairs = neighbours(theme, contrast);
    expect(pairs).toHaveLength(4);
    expect(closest(pairs, 'full')).toBeGreaterThanOrEqual(DISTANCE_MINIMUMS.full);
    expect(closest(pairs, 'protan', 'deutan')).toBeGreaterThanOrEqual(DISTANCE_MINIMUMS.redGreen);
  });

  it.each(LEVELS)(
    'keep the first three apart in any order in %s at %s contrast',
    (theme, contrast) => {
      const pairs = firstThree(theme, contrast);
      expect(closest(pairs, 'full')).toBeGreaterThanOrEqual(DISTANCE_MINIMUMS.full);
      expect(closest(pairs, 'protan', 'deutan')).toBeGreaterThanOrEqual(DISTANCE_MINIMUMS.redGreen);
    },
  );
});
