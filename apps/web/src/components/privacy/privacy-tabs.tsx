import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatCount } from '../../screens/format-count';
import { privacyIncidentsHref, privacyListHref } from '../../screens/privacy';

/** The companies the person works in, for the page's own tabs; none for a person of one company. */
export async function CompanyTabs({
  companies,
  entityId,
  hrefOf,
}: {
  companies: readonly { id: number; name: string }[];
  entityId: number;
  hrefOf: (entityId: number) => Route;
}) {
  if (companies.length < 2) return null;
  const t = await getTranslations('privacy');
  return (
    // Four names are wider than a phone: they go on in a second line, so that all stand in sight.
    <div className="max-md:[&_ul]:flex-wrap max-md:[&_ul]:gap-y-0">
      <PageTabs label={t('companiesLabel')}>
        {companies.map((c) => (
          <PageTab key={c.id} asChild current={c.id === entityId}>
            <Link href={hrefOf(c.id)}>{c.name}</Link>
          </PageTab>
        ))}
      </PageTabs>
    </div>
  );
}

/** A company's cases, open and all with how many of each, and its incidents. */
export async function PrivacyViews({
  entityId,
  current,
  counts,
}: {
  entityId: number;
  current: 'open' | 'all' | 'incidents';
  /** The incidents' page reads no cases, so it shows no numbers. */
  counts?: { open: number; all: number };
}) {
  const t = await getTranslations('privacy');
  return (
    <PageTabs label={t('viewsLabel')}>
      {(['open', 'all'] as const).map((view) => (
        <PageTab
          key={view}
          asChild
          current={view === current}
          {...(counts === undefined ? {} : { count: formatCount(counts[view]) })}
        >
          <Link href={privacyListHref(entityId, view)}>{t(`views.${view}`)}</Link>
        </PageTab>
      ))}
      <PageTab asChild current={current === 'incidents'}>
        <Link href={privacyIncidentsHref(entityId)}>{t('incidentsLink')}</Link>
      </PageTab>
    </PageTabs>
  );
}
