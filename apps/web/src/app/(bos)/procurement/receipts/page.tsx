import { navRequires } from '../../../../nav';
import { screenAccess } from '../../../../screens/access';
import PurchaseOrdersPage from '../orders/page';

// What came in is the Received tab of the purchase orders; the address the receipts had of their own
// opens that tab, in the company it names. A page rather than a redirect, as `/procurement` is.
export const dynamic = 'force-dynamic';
export { generateMetadata } from '../orders/page';

export default async function GoodsReceiptsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await screenAccess(navRequires('procurement'));
  const query = await searchParams;
  return PurchaseOrdersPage({ searchParams: Promise.resolve({ ...query, view: 'received' }) });
}
