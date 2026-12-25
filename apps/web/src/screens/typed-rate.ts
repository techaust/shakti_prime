import { withoutCommas } from '@shakti/ui/commas';

/** A rate as a person types it (`₹ 1,250.5`) in the form the record command takes (`1250.5`). */
export function rateFromTyped(typed: string): string | undefined {
  const cleaned = withoutCommas(typed.replaceAll(/[\s₹]/g, '')) ?? '';
  return /^\d{1,10}(\.\d{1,4})?$/.test(cleaned) && Number(cleaned) > 0 ? cleaned : undefined;
}
