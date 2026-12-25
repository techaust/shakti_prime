/** Thousands as people here write them: 1,200 and 12,500 and 1,25,000. */
const GROUPED = /^-?[1-9]\d?(?:,\d\d)*,\d{3}(?:\.\d*)?$/;
/** The same number as others group it, 125,000 or 1,250,000: asked for again without its commas. */
const IN_THREES = /^-?[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?$/;

const bare = (text: string) => text.replaceAll(',', '');

/**
 * What was typed without the commas that group its thousands, or undefined where a comma stands
 * anywhere else: "1,2" may mean 1.2, and is never read as 12. Every box that takes a number typed
 * with commas goes through this; `commaProblem()` says how the others are written.
 */
export function withoutCommas(text: string): string | undefined {
  const plain = text.trim();
  if (!plain.includes(',')) return plain;
  return GROUPED.test(plain) ? bare(plain) : undefined;
}

/**
 * What is wrong with the commas of a typed number, or undefined when nothing is: `withPoint` is the
 * same number with a point, where its one comma can stand for nothing else ("1,2" is 1.2), and
 * `without` the number without its commas, where each stands before three digits ("1,250,000").
 */
export function commaProblem(text: string): { withPoint?: string; without?: string } | undefined {
  const plain = text.replaceAll(/[\s₹]/g, '');
  if (!/^-?[\d.,]*\d[\d.,]*$/.test(plain) || withoutCommas(plain) !== undefined) return undefined;
  if (IN_THREES.test(plain)) return { without: bare(plain) };
  const one = /^(-?)(\d*),(\d{1,2})$/.exec(plain) ?? /^(-?)(0),(\d+)$/.exec(plain);
  if (one === null) return {};
  const [, sign = '', whole = '', rest = ''] = one;
  return { withPoint: `${sign}${whole === '' ? '0' : whole}.${rest}` };
}
