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
