// A figure beside the same figure of the matching earlier days (docs/runs/phase7/vs-insight.md,
// point 4): by how much it moved, which way, and whether that is better. In words with an arrow,
// never a percentage. Pure.

/**
 * How a figure is written: a count, a share with one decimal, an amount in rupees, or days with one
 * decimal, of which fewer is better.
 */
export type FigureKind = 'count' | 'decimal' | 'money' | 'days';

export interface Difference {
  went: 'up' | 'down' | 'same';
  /** By how much, without a sign: a count or days as a number, an amount as a money string. */
  by: number | string;
  sense: 'better' | 'worse' | 'same';
}

const paise = (value: number | string) => Math.round(Number(value) * 100);

/** `now` against `then`; null where one of the two is not known. */
export function difference(
  now: number | string | null,
  then: number | string | null,
  kind: FigureKind,
): Difference | null {
  if (now === null || then === null) return null;
  // In hundredths, so that an amount with paise and a day with one decimal both come out whole.
  const by = paise(now) - paise(then);
  const size = Math.abs(by) / 100;
  if (by === 0) return { went: 'same', by: kind === 'money' ? '0.00' : 0, sense: 'same' };
  return {
    went: by > 0 ? 'up' : 'down',
    by: kind === 'money' ? size.toFixed(2) : size,
    sense: by > 0 === (kind === 'days') ? 'worse' : 'better',
  };
}

/** How many days a chosen period has, both ends counted: "than in the 6 days before". */
export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
