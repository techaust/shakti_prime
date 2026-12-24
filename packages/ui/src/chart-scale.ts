/** The numbers a chart's lines stand at, from the least to the most, nought among them. */
export interface ChartScale {
  ticks: readonly number[];
  /** Where a value stands between the least and the most tick, in percent from the least. */
  place: (value: number) => number;
}

const STEPS = [1, 2, 2.5, 5, 10] as const;

/**
 * Two to seven round ticks that hold every value. They always reach nought: a line that started
 * at another number would make a small change look like a large one.
 */
export function chartScale(values: readonly number[]): ChartScale {
  const least = Math.min(0, ...values);
  const most = Math.max(0, ...values);
  const span = most - least;
  if (span === 0) return { ticks: [0, 1], place: (value) => value * 100 };
  const size = 10 ** Math.floor(Math.log10(span / 4));
  const round = (STEPS.find((s) => s * size >= span / 4) ?? 10) * size;
  // Things that are counted have no halves.
  const step = values.every(Number.isInteger) ? Math.max(Math.ceil(round), 1) : round;
  const from = Math.floor(least / step);
  const to = Math.max(Math.ceil(most / step), from + 1);
  const ticks = Array.from({ length: to - from + 1 }, (_, i) =>
    // A step such as 0.1 adds up with stray digits; twelve are more than any figure shows.
    Number(((from + i) * step).toPrecision(12)),
  );
  return {
    ticks,
    place: (value) => ((value / step - from) / (to - from)) * 100,
  };
}

/**
 * Moves places that stand closer than `gap` apart, so that the names beside them never cover each
 * other, and keeps their order and the range from 0 to 100. The answer is in the order given.
 */
export function spread(places: readonly number[], gap: number): number[] {
  const order = places.map((place, i) => ({ place, i })).sort((a, b) => a.place - b.place);
  let floor = 0;
  for (const entry of order) {
    entry.place = Math.max(entry.place, floor);
    floor = entry.place + gap;
  }
  let ceiling = 100;
  for (const entry of [...order].reverse()) {
    entry.place = Math.min(entry.place, ceiling);
    ceiling = entry.place - gap;
  }
  const out = [...places];
  for (const { place, i } of order) out[i] = place;
  return out;
}
