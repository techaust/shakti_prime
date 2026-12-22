import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listOrders } from '../../../actions/orders';
import { OrdersScreen } from '../../../components/orders/orders-screen';
import { FailureMessage } from '../../../components/screens/failure';
import { Page } from '../../../components/shell/page';
import { navRequires } from '../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../screens/access';
import { orderFilter, orderFilterInput } from '../../../screens/order-filter';
import { firstFailure } from '../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('orders'), (await getTranslations('orders'))('title'));
}

/** Orders (docs/03-roadmap-appendix/phase1.md §8.3): the orders the caller reads, newest first. `?show=`
 * opens the list on one of its filters, as the held count on Accounts' home does. */
export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('orders'));
  const t = await getTranslations('orders');
  const show = orderFilter((await searchParams).show);
  const page = await listOrders({ limit: 50, ...orderFilterInput(show) });
  return (
    <Page title={t('title')} description={t('intro')}>
      {page.ok ? (
        <OrdersScreen
          // The held count on Accounts' home opens the list again on this same page: a new filter in
          // the address starts the list afresh.
          key={show ?? 'all'}
          initial={page.data}
          initialShow={show}
          companies={companyNames(access)}
          showCompany={principal.entityIds.length > 1}
        />
      ) : (
        <FailureMessage failure={firstFailure(page)} />
      )}
    </Page>
  );
}
