import { Button } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { listDealerStandings } from '../../../actions/dealer-credit';
import { DealerList } from '../../../components/dealer-credit/dealer-list';
import { ListFailed } from '../../../components/sales-lists/list-failed';
import { ViewTabs } from '../../../components/sales-lists/view-tabs';
import { ListFilters } from '../../../components/shell/list-filters';
import { Page } from '../../../components/shell/page';
import { navRequires } from '../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../screens/access';
import { DEALER_STANDING_VIEWS, SEARCH_MIN_CHARS } from '../../../screens/contract-values';
import { companyParam } from '../../../screens/customers';
import { DEALER_ORDERS, dealerFilters, dealerViewHref } from '../../../screens/dealer-credit';
import { firstFailure } from '../../../screens/result';
import type { AddressParams } from '../../../screens/sales-lists';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 50;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('dealer-credit'),
    (await getTranslations('dealerCredit'))('title'),
  );
}

/**
 * Dealer credit (docs/03-roadmap-appendix/phase1.md §8.3, SALE-4, SALE-6): the dealers who need a
 * call first, of the company chosen at the top or of all of them; a dealer of two companies stands
 * twice, once for each. `?company=` narrows it to one of the request's companies.
 */
export default async function DealerCreditPage({
  searchParams,
}: {
  searchParams: Promise<AddressParams>;
}) {
  const { principal, access, activeEntityId } = await screenAccess(navRequires('dealer-credit'));
  const params = await searchParams;
  const asked = companyParam(params.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId;
  const t = await getTranslations('dealerCredit');
  const names = companyNames(access);
  const { view, ...narrowed } = dealerFilters(params);
  const input = {
    limit: PAGE_SIZE,
    view,
    ...narrowed,
    ...(entityId === undefined ? {} : { entityId }),
  };
  const page = await listDealerStandings(input);
  const counts = page.ok ? page.data.counts : undefined;
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      tabs={
        <ViewTabs
          label={t('views.label')}
          open={view}
          views={DEALER_STANDING_VIEWS.map((id) => ({
            id,
            name: t(`views.${id}`),
            href: dealerViewHref(id, params),
            count: counts?.[id],
            urgentText:
              id === 'attention' && (counts?.attention ?? 0) > 0 ? t('views.urgent') : undefined,
          }))}
        />
      }
    >
      {asked !== undefined && activeEntityId === undefined && principal.entityIds.length > 1 ? (
        <NoticeBand
          tone="plain"
          title={t('onlyCompany.title', { company: names[asked] ?? '' })}
          action={
            <Button asChild variant="secondary">
              <Link href={dealerViewHref(view, params, ['company'])}>{t('onlyCompany.all')}</Link>
            </Button>
          }
        />
      ) : null}
      <ListFilters
        label={t('filters')}
        search={{ param: 'q', label: t('find'), least: SEARCH_MIN_CHARS }}
        filters={[
          {
            param: 'order',
            label: t('order'),
            all: t('orders.over'),
            options: DEALER_ORDERS.filter((order) => order !== 'over').map((order) => ({
              value: order,
              label: t(`orders.${order}`),
            })),
          },
        ]}
      />
      {page.ok ? (
        <DealerList
          key={JSON.stringify(input)}
          first={page.data}
          input={input}
          companies={Object.fromEntries(principal.entityIds.map((id) => [id, names[id] ?? '']))}
        />
      ) : (
        <ListFailed
          title={t('failed.list')}
          detail={t('failed.detail')}
          failure={firstFailure(page)}
        />
      )}
    </Page>
  );
}
