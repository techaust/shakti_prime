import type { Metadata } from 'next';
import { readsNoOrderAmounts, seesOrdersWithoutPrices } from '@shakti/domain';
import { getTranslations } from 'next-intl/server';
import { listOrders, listOrdersWithoutPrices } from '../../../actions/orders';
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

/** Orders (docs/03-roadmap-appendix/phase1.md §8.3): the orders the caller reads, newest first; every
 * order without its prices for whoever sends the goods and does not read them in full. `?show=` opens the
 * list on one of its filters, as the held count on Accounts' home does. */
export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('orders'));
  const t = await getTranslations('orders');
  const show = orderFilter((await searchParams).show);
  const withoutPrices = seesOrdersWithoutPrices(principal);
  const input = { limit: 50, ...orderFilterInput(show) };
  const page = await (withoutPrices ? listOrdersWithoutPrices(input) : listOrders(input));
  return (
    <Page title={t('title')} description={t('intro')}>
      {page.ok ? (
        <OrdersScreen
          // The held count on Accounts' home opens the list again on this same page: a new filter in
          // the address starts the list afresh.
          key={show ?? 'all'}
          initial={page.data}
          initialShow={show}
          withoutPrices={withoutPrices}
          companies={companyNames(access)}
          // Several companies keep only what the person's roles in them share, which may read no order
          // though each company alone lists its own.
          pickCompany={
            !withoutPrices && principal.entityIds.length > 1 && readsNoOrderAmounts(principal)
          }
          showCompany={principal.entityIds.length > 1}
        />
      ) : (
        <FailureMessage failure={firstFailure(page)} />
      )}
    </Page>
  );
}
