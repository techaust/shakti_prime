import { withoutCommas } from './commas';

/** The least, the most and the step of a number a person sets. */
export interface NumberRange {
  min?: number | undefined;
  max?: number | undefined;
  step: number;
}

/** What a typed number has to be. */
export interface NumberLimits {
  min?: number | undefined;
  max?: number | undefined;
  /** How many digits may stand after the point; as many as one likes when it is left out. */
  decimals?: number | undefined;
}

/** How many digits stand after the point. */
export function decimalsOf(value: number): number {
  const text = String(value);
  const exponent = /e-(\d+)$/.exec(text);
  if (exponent) return Number(exponent[1]);
  return text.split('.')[1]?.length ?? 0;
}

/** A sum without the stray digits of binary fractions: 0.1 and 0.2 make 0.3. */
function exact(value: number, ...parts: readonly number[]): number {
  return Number(value.toFixed(Math.max(...parts.map(decimalsOf))));
}

/**
 * One step up or down: to the next whole count of steps from the least number, or from nought, and
 * never past an end, which can always be reached. From 7.5 in ones it is 8 or 7; from 12 up to a
 * most of 12.5 it is 12.5. From an empty box the first press gives the least number, or nought.
 */
export function stepped(value: number | null, direction: 1 | -1, range: NumberRange): number {
  const { min = -Infinity, max = Infinity, step } = range;
  const within = (number: number) => Math.min(Math.max(number, min), max);
  if (value === null) return within(0);
  const from = range.min ?? 0;
  // The rest of a division is never exactly nought in binary fractions.
  const steps = Number(((value - from) / step).toFixed(6));
  const next = direction === 1 ? Math.floor(steps) + 1 : Math.ceil(steps) - 1;
  return within(exact(from + next * step, from, step));
}

/** What was typed as a number, or null for an empty box; undefined while it is not a number yet. */
export function typedNumber(text: string): number | null | undefined {
  const plain = withoutCommas(text);
  if (plain === undefined) return undefined;
  if (plain === '') return null;
  return /^-?(?:\d+\.?\d*|\.\d+)$/.test(plain) ? Number(plain) : undefined;
}

/** The number the caller is given for what stands in the box: null while there is none. */
export const typedValue = (text: string): number | null => typedNumber(text) ?? null;

/**
 * What stands in the box: what was typed for as long as it is the caller's number, else that
 * number. So "7." stays while a person goes on typing, and a number a button or the page gave
 * takes the place of the typed one.
 */
export function boxText(typed: string | undefined, value: number | null): string {
  if (typed !== undefined && typedValue(typed) === value) return typed;
  return value === null ? '' : String(value);
}

/**
 * Why a typed number cannot be, or undefined when it can. The box changes no number by itself, so
 * whoever saves it asks this first and says the reason at the field.
 */
export function numberProblem(
  value: number,
  { min, max, decimals }: NumberLimits,
): 'less' | 'more' | 'decimals' | undefined {
  if (max !== undefined && value > max) return 'more';
  if (min !== undefined && value < min) return 'less';
  return decimals !== undefined && decimalsOf(value) > decimals ? 'decimals' : undefined;
}
