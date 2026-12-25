import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { PageCompany } from '../../screens/company-page';

/**
 * The companies of a setting that belongs to one company, as the page's tabs. The address holds the
 * company, so the way back, a shared link and a new window all keep it. A person who works in one
 * company sees none.
 */
export function CompanyTabs({
  companies,
  current,
  hrefFor,
  urgent,
}: {
  companies: readonly PageCompany[];
  current: number;
  hrefFor: (entityId: number) => Route;
  /** How many of a company's need somebody, with the words read out after the number. */
  urgent?: (entityId: number) => { count: number; words: string };
}) {
  const t = useTranslations('settingsParts');
  if (companies.length < 2) return null;
  return (
    <PageTabs label={t('companies')}>
      {companies.map(({ id, name }) => {
        const need = urgent?.(id);
        return (
          <PageTab
            key={id}
            current={id === current}
            {...(need === undefined || need.count === 0
              ? {}
              : { count: need.count, urgentText: need.words })}
            asChild
          >
            <Link href={hrefFor(id)}>{name}</Link>
          </PageTab>
        );
      })}
    </PageTabs>
  );
}
