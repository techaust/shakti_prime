import { formatPhone } from '../screens/format';

/**
 * A company's own number as its papers and its Edit dialog show it: a mobile grouped as people read
 * one (`+91 98123 45678`), and an office line (`+91 1412345678`, Jaipur's 0141) in one piece, since
 * its area code can be two, three or four digits long and a mobile's grouping would hide it. Apart
 * from `formatPhone()`, which most screens load and which groups the calling numbers of the 140 and
 * 160 series too.
 */
export function formatCompanyPhone(e164: string): string {
  return /^\+91[1-5]/.test(e164) ? e164.replace('+91', '+91 ') : formatPhone(e164);
}
