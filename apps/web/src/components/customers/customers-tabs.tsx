import type { CustomerView, CustomerViewCountsDto } from '@shakti/contracts';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { countCustomerViews } from '../../actions/customers';
import { customersHref, type customersAddress } from '../../screens/customers-list';
import { formatCount } from '../../screens/format';

interface TabsProps {
  views: readonly CustomerView[];
  current: CustomerView;
  query: Parameters<typeof customersHref>[0];
}

/** The views of the customers list, each at its own address with the filters kept. */
export async function CustomersTabs({
  views,
  current,
  query,
  counts,
}: TabsProps & { counts?: CustomerViewCountsDto | undefined }) {
  const t = await getTranslations('customersList');
  return (
    <PageTabs label={t('viewsLabel')}>
      {views.map((view) => {
        const count = counts?.find((c) => c.view === view)?.count;
        // A view without a single pair is not worth a person's look, unless they are on it.
        if (view === 'may_be_same' && view !== current && count === 0) return null;
        return (
          <PageTab
            key={view}
            asChild
            current={view === current}
            {...(count === undefined ? {} : { count: formatCount(count) })}
            {...(view === 'may_be_same' && count !== undefined && count > 0
              ? { urgentText: t('needYou', { count }) }
              : {})}
          >
            <Link href={customersHref(query, { view })}>{t(`view.${view}`)}</Link>
          </PageTab>
        );
      })}
    </PageTabs>
  );
}

/** The same with how many each holds, which come after the list: they are the dearer read. */
export async function CountedCustomersTabs({
  filters,
  ...tabs
}: TabsProps & { filters: ReturnType<typeof customersAddress>['filters'] }) {
  const counts = await countCustomerViews(filters);
  return <CustomersTabs {...tabs} counts={counts.ok ? counts.data : undefined} />;
}
