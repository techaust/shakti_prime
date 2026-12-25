import type { CompanyPaperDetail, EntityDto } from '@shakti/contracts';

/** The parts of a company's record its papers cannot do without. */
export type PaperDetailsOf = Pick<
  EntityDto,
  'addressLine1' | 'addressLine2' | 'city' | 'pin' | 'gstin' | 'bankDetailsSet'
>;

/**
 * What a company's record lacks of the details its papers print, in the order they are named to a
 * person. The one rule for what counts as missing: a quote before it is made, a company's own page
 * and the list of companies all ask it. Any part of an address counts as an address.
 */
export function missingPaperDetails(company: PaperDetailsOf): CompanyPaperDetail[] {
  const address = [company.addressLine1, company.addressLine2, company.city, company.pin];
  return [
    ...(address.every((part) => part === null) ? (['address'] as const) : []),
    ...(company.gstin === null ? (['gstin'] as const) : []),
    ...(company.bankDetailsSet ? [] : (['bank'] as const)),
  ];
}
