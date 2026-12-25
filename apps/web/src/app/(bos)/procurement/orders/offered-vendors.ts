import { getVendor } from '../../../../actions/procurement';

export interface VendorOption {
  id: string;
  name: string;
}

/**
 * The vendors the filter offers, with the one the address names when it is not among them, so that the
 * box says whose orders the list holds.
 */
export async function offeredVendors(
  offered: readonly VendorOption[],
  chosen: string | undefined,
  rows: readonly { vendorId: string; vendorName: string }[],
): Promise<readonly VendorOption[]> {
  if (chosen === undefined || offered.some((vendor) => vendor.id === chosen)) return offered;
  const shown = rows.find((row) => row.vendorId === chosen)?.vendorName;
  if (shown !== undefined) return [{ id: chosen, name: shown }, ...offered];
  const vendor = await getVendor({ vendorId: chosen });
  return vendor.ok ? [{ id: chosen, name: vendor.data.vendor.name }, ...offered] : offered;
}
