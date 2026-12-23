import type { VendorNamesakeDto } from '@shakti/contracts';

/**
 * A vendor told apart from others of its name, in one line: its name, its town and its GSTIN, each
 * when it is recorded. `gstinWords` puts the GSTIN in the catalogue's words. The import's check
 * step and the Add a vendor form both read so.
 */
export function namesakeWords(
  vendor: VendorNamesakeDto,
  gstinWords: (gstin: string) => string,
): string {
  return [vendor.name, vendor.city, vendor.gstin === null ? null : gstinWords(vendor.gstin)]
    .filter((part) => part !== null && part !== '')
    .join(', ');
}

/**
 * Whether a new vendor's name is looked up before it is added. A GSTIN is unique on the list, so
 * only a vendor without one can be there unnoticed; a name too short to look up is refused by the
 * command, in its own words; and once the vendors of this very name were shown (`shownFor`), the
 * person adds it anyway.
 */
export function lookUpFirst(
  name: string,
  gstin: string | undefined,
  shownFor: string | undefined,
): boolean {
  return gstin === undefined && name.length >= 2 && shownFor !== name;
}
