import { navRequires } from '../../../nav';
import { screenAccess } from '../../../screens/access';
import PurchaseOrdersPage from './orders/page';

// Buying opens on its purchase orders: the same page as `/procurement/orders`, for the addresses
// that name the area alone. A page rather than a redirect: a route that loads the shell and nothing
// else splits the shell's chunk for every page (js-budget, review H1).
export const dynamic = 'force-dynamic';
export { generateMetadata } from './orders/page';

export default async function ProcurementPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await screenAccess(navRequires('procurement'));
  return PurchaseOrdersPage({ searchParams });
}
