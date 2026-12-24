import type { ListOrderViewInput, OrderView } from '@shakti/contracts';
import { readsNoOrderAmounts, seesOrdersWithoutPrices, seesOthersSales } from '@shakti/domain';
import { Button, EmptyState } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import {
  listOrderView,
  listOrderViewWithoutPrices,
  listSalespeople,
} from '../../../actions/orders';
import { OrdersList } from '../../../components/orders/orders-list';
import { ListFailed } from '../../../components/sales-lists/list-failed';
import { ViewTabs } from '../../../components/sales-lists/view-tabs';
import { ListFilters } from '../../../components/shell/list-filters';
import { Page } from '../../../components/shell/page';
import { navRequires } from '../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../screens/access';
import {
  ORDER_VIEWS,
  SALES_ORDER_STATES,
  SEARCH_MIN_CHARS,
} from '../../../screens/contract-values';
import { filterOf, orderFilterInput } from '../../../screens/order-filter';
import { orderViewOf } from '../../../screens/order-list';
import { firstFailure } from '../../../screens/result';
import { idOf, one, searchedFor, viewHref, type AddressParams } from '../../../screens/sales-lists';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 50;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('orders'), (await getTranslations('orders'))('list.title'));
}

/** What the address asks for; a word it does not know is as if it were not there. */
function inputOf(params: AddressParams, view: OrderView, others: boolean): ListOrderViewInput {
  const q = searchedFor(params);
  const madeBy = others ? idOf(params, 'by') : undefined;
  return {
    view,
    limit: PAGE_SIZE,
    ...orderFilterInput(filterOf(view, one(params, 'show'))),
    ...(q === undefined ? {} : { q }),
    ...(madeBy === undefined ? {} : { madeBy }),
  };
}

/**
 * Orders (docs/03-roadmap-appendix/phase1.md §8.3): the orders the caller reads; every order without
 * its prices for whoever sends the goods and does not read them in full. It opens on the ones a
 * person must move on; the views, the search, whose they are and what is shown of them stand in the
 * address (`?show=held` from the count on Home).
 */
export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<AddressParams>;
}) {
  const { principal, access, can } = await screenAccess(navRequires('orders'));
  const t = await getTranslations('orders');
  const params = await searchParams;
  const open = orderViewOf(params);
  const withoutPrices = seesOrdersWithoutPrices(principal);
  const others = !withoutPrices && seesOthersSales(principal);
  const input = inputOf(params, open, others);
  const several = principal.entityIds.length > 1;
  const readsNone = !withoutPrices && readsNoOrderAmounts(principal);
  const [page, people] = await Promise.all([
    readsNone
      ? undefined
      : withoutPrices
        ? listOrderViewWithoutPrices(input)
        : listOrderView(input),
    others ? listSalespeople() : undefined,
  ]);
  const counts = page?.ok === true ? page.data.counts : null;
  const waiting = counts?.attention ?? 0;
  const makes = can('sales.order.create', 'own') && can('crm.account.read', 'own');
  const narrowed =
    input.q !== undefined ||
    input.madeBy !== undefined ||
    input.state !== undefined ||
    input.heldForCredit === true;
  return (
    <Page
      title={t('list.title')}
      primary={
        makes && (
          <Button asChild>
            <Link href="/orders/new">
              <AddIcon aria-hidden />
              {t('list.newOrder')}
            </Link>
          </Button>
        )
      }
      tabs={
        <ViewTabs
          label={t('list.viewsLabel')}
          open={open}
          views={ORDER_VIEWS.map((view) => ({
            id: view,
            name: t(`list.views.${view}`),
            href: viewHref('/orders', view, params, filterOf(view, one(params, 'show'))),
            count: counts?.[view],
            urgentText:
              view === 'attention' && waiting > 0
                ? t('list.urgent', { count: waiting })
                : undefined,
          }))}
        />
      }
    >
      <ListFilters
        label={t('list.find')}
        search={{ param: 'q', label: t('list.search'), least: SEARCH_MIN_CHARS }}
        filters={[
          ...(people?.ok === true && people.data.length > 0
            ? [
                {
                  param: 'by',
                  label: t('list.madeBy'),
                  all: t('list.anyone'),
                  options: people.data.map((p) => ({ value: p.id, label: p.name })),
                },
              ]
            : []),
          ...(open === 'attention' || open === 'all'
            ? [
                {
                  param: 'show',
                  label: t('list.show'),
                  all: t(open === 'all' ? 'list.anyState' : 'list.anyWait'),
                  options: [
                    { value: 'held', label: t('heldForCredit') },
                    ...(open === 'all'
                      ? SALES_ORDER_STATES.map((state) => ({
                          value: state,
                          label: t(`state.${state}`),
                        }))
                      : []),
                  ],
                },
              ]
            : []),
        ]}
      />
      {page === undefined ? (
        several ? (
          // Several companies keep only what the person's roles in them share, which may read no
          // order though each company alone lists its own.
          <EmptyState title={t('list.pickCompanyTitle')} message={t('list.pickCompany')} />
        ) : (
          <EmptyState title={t('list.empty.all.title')} message={t('list.empty.all.detail')} />
        )
      ) : !page.ok ? (
        <ListFailed
          title={t('list.failedTitle')}
          detail={t('list.failedDetail')}
          failure={firstFailure(page)}
        />
      ) : page.data.items.length === 0 ? (
        narrowed ? (
          <EmptyState title={t('list.nothingTitle')} message={t('list.nothingDetail')} />
        ) : (
          <EmptyState
            title={t(`list.empty.${open}.title`)}
            message={t(`list.empty.${open}.detail`)}
          />
        )
      ) : (
        <>
          {page.data.searchCapped ? (
            <p role="status" className="text-text-muted">
              {t('list.searchCapped')}
            </p>
          ) : null}
          <OrdersList
            // Another view, search or choice is another list, with its own next pages.
            key={JSON.stringify(input)}
            first={page.data}
            input={input}
            withoutPrices={withoutPrices}
            now={new Date().toISOString()}
            companies={several ? companyNames(access) : undefined}
          />
        </>
      )}
    </Page>
  );
}
