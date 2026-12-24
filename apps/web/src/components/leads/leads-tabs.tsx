import type { LeadView, LeadViewCountsDto } from '@shakti/contracts';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { countLeadViews } from '../../actions/leads-list';
import { formatCount } from '../../screens/format';
import { leadsHref, type LeadsAddress } from '../../screens/leads-list';

type Query = Parameters<typeof leadsHref>[0];

/** The views that need a person: their count stands in the colour that says so. */
const NEEDS = new Set<LeadView>(['attention', 'to_call']);

/** The views of the leads list, each at its own address with the filters kept. */
export async function LeadsTabs({
  views,
  current,
  query,
  converters,
  counts,
}: {
  views: readonly LeadView[];
  current: LeadView;
  query: Query;
  /** The reader chooses who takes qualified leads: that screen is the last tab here. */
  converters: boolean;
  counts?: LeadViewCountsDto | undefined;
}) {
  const t = await getTranslations('leadsList');
  const nav = await getTranslations('nav');
  const own = views.includes('to_call');
  return (
    <PageTabs label={t('viewsLabel')}>
      {views.map((view) => {
        const found = counts?.find((c) => c.view === view);
        const shown = found === undefined ? undefined : formatCount(found.count);
        return (
          <PageTab
            key={view}
            asChild
            current={view === current}
            {...(shown === undefined || found === undefined
              ? {}
              : { count: found.more ? t('moreThan', { count: shown }) : shown })}
            {...(NEEDS.has(view) && found !== undefined && found.count > 0
              ? { urgentText: t('needYou', { count: found.count }) }
              : {})}
          >
            <Link href={leadsHref(query, { view })}>
              {t(view === 'open' && own ? 'view.openOwn' : `view.${view}`)}
            </Link>
          </PageTab>
        );
      })}
      {converters ? (
        <PageTab asChild>
          <Link href="/converters">{nav('converters')}</Link>
        </PageTab>
      ) : null}
    </PageTabs>
  );
}

/** The same with how many each holds, which come after the list: they are the dearer read. */
export async function CountedLeadsTabs({
  filters,
  ...tabs
}: {
  views: readonly LeadView[];
  current: LeadView;
  query: Query;
  converters: boolean;
  filters: LeadsAddress['filters'];
}) {
  const counts = await countLeadViews(filters);
  return <LeadsTabs {...tabs} counts={counts.ok ? counts.data : undefined} />;
}
