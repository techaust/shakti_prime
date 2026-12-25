import { withoutCommas } from '@shakti/ui/commas';

const MONEY_TYPED = /^(\d{1,12})(?:\.(\d{1,2}))?$/;

/**
 * What a person types into a price box (`24,750`, `₹ 24750.5`) as the two-decimal money string
 * the API carries (`24750.50`); undefined when it is not an amount. Only the spelling changes:
 * the digits are kept as typed, so no rounding happens here. A space between the digits is wrong:
 * several cells of a sheet pasted into one box come as `100 200 300`.
 */
export function moneyFromTyped(typed: string): string | undefined {
  const cleaned = withoutCommas(typed.trim().replace(/^₹/, '')) ?? '';
  const match = MONEY_TYPED.exec(cleaned);
  if (!match) return undefined;
  const [, whole = '', paise = ''] = match;
  return `${whole.replace(/^0+(?=\d)/, '')}.${paise.padEnd(2, '0')}`;
}
