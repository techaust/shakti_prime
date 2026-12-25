import { CUSTOMER_SEARCH_MAX, type CustomerView } from '@shakti/contracts';
import { customerViewsOf } from '@shakti/domain';
import { Button, EmptyState } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Suspense } from 'react';
import { listCustomers } from '../../../actions/crm';
import { countCustomerViews, listCustomersWithWork } from '../../../actions/customers';
import { listDuplicates } from '../../../actions/duplicates';
import { listLeadHolders } from '../../../actions/leads-list';
import { CustomersList } from '../../../components/customers/customers-list';
import { CountedCustomersTabs, CustomersTabs } from '../../../components/customers/customers-tabs';
import { PairsPart } from '../../../components/duplicates/pairs-part';
import { FailureLater } from '../../../components/screens/failure-later';
import { SavedFilters } from '../../../components/screens/saved-filters';
import type { ViewTotal } from '../../../components/screens/shown-of';
import { ListFilters } from '../../../components/shell/list-filters';
import { Page } from '../../../components/shell/page';
import { navRequires } from '../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../screens/access';
import { ACCOUNT_TYPES, CUSTOMER_SEARCH_MIN_CHARS } from '../../../screens/contract-values';
import {
  CUSTOMERS_PAGE,
  CUSTOMERS_PARAMS,
  customersAddress,
  customersHref,
} from '../../../screens/customers-list';
import { formatCount } from '../../../screens/format';
import { firstFailure } from '../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('customers'), (await getTranslations('customers'))('title'));
}

/**
 * Customers (docs/runs/phase7/vs-customers.md, points 12 and 14): the list opens on the customers
 * with open work and says what that is. The pairs that may be one record are a view of it, for
 * whoever may join them. The view, the search and the filters stand in the address.
 */
export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, can } = await screenAccess(navRequires('customers'));
  const query = await searchParams;
  const words = await getTranslations('customers');
  const leads = await getTranslations('leads');
  const views = customerViewsOf(principal);
  const { view: asked, filters } = customersAddress(query);
  const view = views.find((one) => one === asked) ?? views[0] ?? 'all';
  const companies = principal.entityIds.length > 1 ? companyNames(access) : undefined;
  const tabs = { views, current: view, query };
  // The dearer read, so nothing waits for it: the tabs and the list's foot say it once it is here.
  const counts = countCustomerViews(filters).then((found) => (found.ok ? found.data : undefined));
  return (
    <Page
      title={words('title')}
      {...(can('crm.lead.write', 'own') && can('crm.account.write', 'own')
        ? {
            primary: (
              <Button asChild>
                <Link href="/leads/new">
                  <AddIcon aria-hidden />
                  {leads('add')}
                </Link>
              </Button>
            ),
          }
        : {})}
      {...(view === 'may_be_same'
        ? {}
        : { more: <SavedFilters screen="customers" params={CUSTOMERS_PARAMS} /> })}
      tabs={
        <Suspense fallback={<CustomersTabs {...tabs} />}>
          <CountedCustomersTabs {...tabs} counts={counts} />
        </Suspense>
      }
    >
      {view === 'may_be_same' ? (
        <Pairs companies={companies} />
      ) : (
        <Customers
          view={view}
          query={query}
          filters={filters}
          companies={companies}
          total={counts.then((all) => all?.find((one) => one.view === view))}
        />
      )}
    </Page>
  );
}

async function Customers({
  view,
  query,
  filters,
  companies,
  total,
}: {
  view: Exclude<CustomerView, 'may_be_same'>;
  query: Parameters<typeof customersHref>[0];
  filters: ReturnType<typeof customersAddress>['filters'];
  companies: Record<number, string> | undefined;
  total: Promise<ViewTotal>;
}) {
  const t = await getTranslations('customersList');
  const kinds = await getTranslations('leads.accountType');
  const input = { ...filters, limit: CUSTOMERS_PAGE };
  const [page, holders] = await Promise.all([
    view === 'with_work'
      ? listCustomersWithWork(input)
      : listCustomers(view === 'dealers' ? { ...input, type: 'dealer' } : input),
    listLeadHolders(),
  ]);
  const people = holders.ok ? holders.data : [];
  const narrowed = Object.keys(filters).length > 0;
  return (
    <>
      <ListFilters
        label={t('filtersLabel')}
        search={{ param: 'q', label: t('searchHint'), least: CUSTOMER_SEARCH_MIN_CHARS }}
        filters={[
          ...(people.length === 0
            ? []
            : [
                {
                  param: 'with',
                  label: t('with'),
                  all: t('anyone'),
                  options: people.map((person) => ({ value: person.id, label: person.name })),
                },
              ]),
          ...(view === 'dealers'
            ? []
            : [
                {
                  param: 'kind',
                  label: t('kind'),
                  all: t('anyKind'),
                  options: ACCOUNT_TYPES.map((kind) => ({ value: kind, label: kinds(kind) })),
                },
              ]),
        ]}
      />
      {page.ok ? (
        <>
          {page.data.truncated ? (
            <p className="text-text-muted">
              {t('truncated', { count: formatCount(CUSTOMER_SEARCH_MAX) })}
            </p>
          ) : null}
          <CustomersList
            initial={page.data}
            view={view}
            filters={filters}
            companies={companies}
            total={total}
            empty={
              <EmptyState
                message={t(narrowed ? 'empty.filtered' : `empty.${view}`)}
                {...(narrowed || view === 'all'
                  ? {}
                  : {
                      action: (
                        <Button asChild variant="secondary">
                          <Link href={customersHref(query, { view: 'all' })}>{t('seeAll')}</Link>
                        </Button>
                      ),
                    })}
              />
            }
          />
        </>
      ) : (
        <FailureLater failure={firstFailure(page)} />
      )}
    </>
  );
}

async function Pairs({ companies }: { companies: Record<number, string> | undefined }) {
  const page = await listDuplicates({ limit: 25 });
  return page.ok ? (
    <PairsPart initial={page.data} companies={companies} />
  ) : (
    <FailureLater failure={firstFailure(page)} />
  );
}
