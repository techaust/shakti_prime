import type { PermissionGrant } from '@shakti/contracts';
import { seesOthersSales } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { DrawnFor } from '../../../../components/shell/drawn-for';
import { dealerOrderCredit, listOrderDealers, loadOrderForm } from '../../../../actions/orders';
import { OrderForm } from '../../../../components/orders/order-form';
import { OrderDealers } from '../../../../components/orders/order-dealers';
import { ListFailed } from '../../../../components/sales-lists/list-failed';
import { ListFilters } from '../../../../components/shell/list-filters';
import { Page } from '../../../../components/shell/page';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { SEARCH_MIN_CHARS } from '../../../../screens/contract-values';
import { companyParam } from '../../../../screens/customers';
import { firstFailure } from '../../../../screens/result';
import { idOf, searchedFor, type AddressParams } from '../../../../screens/sales-lists';

export const dynamic = 'force-dynamic';

// Making a dealer's order needs its own permission beside reading the customer.
const BUILDER_REQUIRES: readonly PermissionGrant[] = [
  { key: 'crm.account.read', scope: 'own' },
  { key: 'sales.order.create', scope: 'own' },
];

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(BUILDER_REQUIRES, (await getTranslations('orders'))('builder.pageTitle'));
}

/**
 * A dealer's order without a quote (docs/03-roadmap-appendix/phase1.md §8.3): first who it is for,
 * then the form of that dealer, `?company=<company>&dealer=<customer>`, which the dealer's own page
 * opens too. A customer the caller may not read, one who is not a dealer, or an address that names no
 * dealer rightly, shows the not-found screen.
 */
export default async function NewOrderPage({
  searchParams,
}: {
  searchParams: Promise<AddressParams>;
}) {
  const { principal, access, can } = await screenAccess(BUILDER_REQUIRES);
  const params = await searchParams;
  const t = await getTranslations('orders');
  const back = { href: '/orders', label: t('list.title') } as const;
  const companies = companyNames(access);

  if (params.dealer === undefined && params.company === undefined) {
    const q = searchedFor(params);
    const found = await listOrderDealers(q === undefined ? {} : { q });
    return (
      <Page title={t('dealers.title')} description={t('dealers.intro')} back={back} width="detail">
        <ListFilters
          label={t('dealers.find')}
          search={{ param: 'q', label: t('dealers.search'), least: SEARCH_MIN_CHARS }}
          filters={[]}
        />
        {found.ok ? (
          <OrderDealers
            found={found.data}
            narrowed={q !== undefined}
            companies={principal.entityIds.length > 1 ? companies : undefined}
            showOwner={seesOthersSales(principal)}
          />
        ) : (
          <ListFailed
            title={t('dealers.failedTitle')}
            detail={t('list.failedDetail')}
            failure={firstFailure(found)}
          />
        )}
      </Page>
    );
  }

  const entityId = companyParam(params.company);
  const accountId = idOf(params, 'dealer');
  if (entityId === undefined || accountId === undefined) notFound();
  const [form, credit] = await Promise.all([
    loadOrderForm({ entityId, accountId }),
    dealerOrderCredit({ entityId, accountId }),
  ]);
  if (
    !form.ok &&
    ['account_missing', 'forbidden', 'order_needs_accepted_quote'].includes(form.error)
  ) {
    notFound();
  }
  if (!form.ok) {
    return (
      <Page title={t('builder.pageTitle')} back={back} width="detail">
        <ListFailed
          title={t('builder.failedTitle')}
          detail={t('builder.failedDetail')}
          failure={firstFailure(form)}
        />
      </Page>
    );
  }
  const { customerName, tierName } = form.data;
  const company = companies[entityId] ?? '';
  return (
    <DrawnFor>
      <OrderForm
        builder={form.data}
        credit={credit.ok ? credit.data : null}
        setsLists={can('pricing.write', 'all')}
        page={{
          title: t('builder.for', { name: customerName }),
          description:
            tierName === null
              ? t('builder.aboutNoList', { company })
              : t('builder.about', { company, list: tierName }),
          back,
        }}
      />
    </DrawnFor>
  );
}
