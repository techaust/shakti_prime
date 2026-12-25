// What the order form is given on the server: the hubs goods may be delivered to (godowns and
// factories in use) and the vendor it starts with. Read through the same actions the screens use.
import { listHubs } from '../../../../actions/inventory';
import { getVendor } from '../../../../actions/procurement';
import type { VendorSheet } from '../../../../components/procurement/order-form';

export async function orderFormHubs(): Promise<{ id: string; name: string }[]> {
  const hubs = await listHubs({});
  return hubs.ok
    ? hubs.data.hubs
        .filter((h) => h.kind !== 'transit' && h.archivedAt === null)
        .map((h) => ({ id: h.id, name: h.name }))
    : [];
}

/** The vendor with its items and, for a reader of rates, its quotes; none when it is not read. */
export async function orderFormVendor(
  vendorId: string | undefined,
): Promise<VendorSheet | undefined> {
  if (vendorId === undefined) return undefined;
  const answer = await getVendor({ vendorId });
  return answer.ok ? answer.data : undefined;
}
