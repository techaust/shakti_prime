import type { CompositeRuleRow, TaxRateRow } from '@shakti/contracts';

/** Two rates of one code or item that tax alike and name the same source: one rate in two pieces. */
export function sameRate(
  a: Pick<TaxRateRow, 'ratePct'> & { sourceRef: string | null },
  b: Pick<TaxRateRow, 'ratePct'> & { sourceRef: string | null },
): boolean {
  return a.ratePct === b.ratePct && a.sourceRef === b.sourceRef;
}

type Split = Pick<
  CompositeRuleRow,
  'goodsSharePct' | 'servicesSharePct' | 'goodsRatePct' | 'servicesRatePct'
>;

/** Two splits of one business line with the same shares and rates. */
export function sameSplit(a: Split, b: Split): boolean {
  return (
    a.goodsSharePct === b.goodsSharePct &&
    a.servicesSharePct === b.servicesSharePct &&
    a.goodsRatePct === b.goodsRatePct &&
    a.servicesRatePct === b.servicesRatePct
  );
}
