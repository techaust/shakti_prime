/** Thousands as people here write them: 1,200 and 12,500 and 1,25,000. */
const GROUPED = /^-?[1-9]\d?(?:,\d\d)*,\d{3}(?:\.\d*)?$/;

/**
 * What was typed without the commas that group its thousands, or undefined where a comma stands
 * anywhere else: "1,2" may mean 1.2, and is never read as 12. Every box that takes a number typed
 * with commas goes through this; `commaProblem()` says how the others are written.
 */
export function withoutCommas(text: string): string | undefined {
  const plain = text.trim();
  if (!plain.includes(',')) return plain;
  return GROUPED.test(plain) ? plain.replaceAll(',', '') : undefined;
}

/**
 * What is wrong with the commas of a typed number, or undefined when nothing is: `withPoint` is the
 * same number with a point, where its one comma can stand for nothing else ("1,2" is 1.2).
 */
export function commaProblem(text: string): { withPoint?: string } | undefined {
  const plain = text.replaceAll(/[\s₹]/g, '');
  if (!/^-?[\d.,]*\d[\d.,]*$/.test(plain) || withoutCommas(plain) !== undefined) return undefined;
  const one = /^(-?)(\d*),(\d{1,2})$/.exec(plain) ?? /^(-?)(0),(\d+)$/.exec(plain);
  if (one === null) return {};
  const [, sign = '', whole = '', rest = ''] = one;
  return { withPoint: `${sign}${whole === '' ? '0' : whole}.${rest}` };
}
