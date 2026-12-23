/** The least, the most and the step of a number a person sets. */
export interface NumberRange {
  min?: number | undefined;
  max?: number | undefined;
  step: number;
}

/** How many digits stand after the point. */
function decimals(value: number): number {
  const text = String(value);
  const exponent = /e-(\d+)$/.exec(text);
  if (exponent) return Number(exponent[1]);
  return text.split('.')[1]?.length ?? 0;
}

/** A sum without the stray digits of binary fractions: 0.1 and 0.2 make 0.3. */
function exact(value: number, ...parts: readonly number[]): number {
  return Number(value.toFixed(Math.max(...parts.map(decimals))));
}

/** The nearest number inside the range. */
function within(value: number, { min, max }: NumberRange): number {
  return Math.min(Math.max(value, min ?? -Infinity), max ?? Infinity);
}

/**
 * The number that is allowed nearest to the one given: inside the range and a whole count of steps
 * from the least number, or from nought. With steps of 1 half a pump becomes a whole one.
 */
export function settled(value: number, range: NumberRange): number {
  const { min, max, step } = range;
  const from = min ?? 0;
  const at = (steps: number) => exact(from + steps * step, from, step);
  const steps = Math.round((within(value, range) - from) / step);
  // The greatest number need not be a whole count of steps: from 1 in fours up to 10 ends at 9.
  return max !== undefined && at(steps) > max ? at(steps - 1) : at(steps);
}

/**
 * One step up or down, to a number that is allowed. From an empty box the first press gives the
 * least number, or nought.
 */
export function stepped(value: number | null, direction: 1 | -1, range: NumberRange): number {
  if (value === null) return settled(0, range);
  return settled(exact(value + direction * range.step, value, range.step), range);
}

/** What was typed as a number, or null for an empty box; undefined while it is not a number yet. */
export function typedNumber(text: string): number | null | undefined {
  const plain = text.replaceAll(',', '').trim();
  if (plain === '') return null;
  return /^-?(?:\d+\.?\d*|\.\d+)$/.test(plain) ? Number(plain) : undefined;
}
