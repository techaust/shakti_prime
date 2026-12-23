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

/** The nearest number inside the range. */
export function within(value: number, { min, max }: NumberRange): number {
  return Math.min(Math.max(value, min ?? -Infinity), max ?? Infinity);
}

/**
 * One step up or down, inside the range, without the stray digits of binary fractions (0.1 and
 * 0.2 make 0.3). From an empty box the first press gives the least number, or nought.
 */
export function stepped(value: number | null, direction: 1 | -1, range: NumberRange): number {
  if (value === null) return within(0, range);
  const digits = Math.max(decimals(value), decimals(range.step));
  return within(Number((value + direction * range.step).toFixed(digits)), range);
}

/** What was typed as a number, or null for an empty box; undefined while it is not a number yet. */
export function typedNumber(text: string): number | null | undefined {
  const plain = text.replaceAll(',', '').trim();
  if (plain === '') return null;
  return /^-?(?:\d+\.?\d*|\.\d+)$/.test(plain) ? Number(plain) : undefined;
}
