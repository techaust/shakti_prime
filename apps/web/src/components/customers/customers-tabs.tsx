import type { CustomerView, CustomerViewCountsDto } from '@shakti/contracts';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { customersHref } from '../../screens/customers-list';
import { formatCount } from '../../screens/format-count';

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
        const found = counts?.find((c) => c.view === view);
        const count = found?.count;
        const shown = count === undefined ? undefined : formatCount(count);
        // A view without a single pair is not worth a person's look, unless they are on it.
        if (view === 'may_be_same' && view !== current && count === 0) return null;
        return (
          <PageTab
            key={view}
            asChild
            current={view === current}
            {...(shown === undefined
              ? {}
              : { count: found?.more === true ? t('moreThan', { count: shown }) : shown })}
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
  counts,
  ...tabs
}: TabsProps & { counts: Promise<CustomerViewCountsDto | undefined> }) {
  return <CustomersTabs {...tabs} counts={await counts} />;
}
