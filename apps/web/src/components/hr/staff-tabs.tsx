import type { StaffView } from '@shakti/contracts';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatCount } from '../../screens/format';
import { PHONES_HREF, staffHref, staffViews } from '../../screens/staff';

/**
 * The tabs of Staff: the views of its list, for whoever reads it, and Phones beside them for whoever
 * may sign a person's phone out of the field app (fu-phone-empty). A reader of one of the two has no
 * tabs for it on Phones, and the views alone on the list.
 */
export async function StaffTabs({
  current,
  settles,
  readsStaff = true,
  readsPhones,
  company,
  q,
  counts = {},
  urgent = false,
}: {
  current: StaffView | 'phones';
  /** Whoever settles what is missing has that view too. */
  settles: boolean;
  readsStaff?: boolean;
  readsPhones: boolean;
  company?: string | undefined;
  q?: string | undefined;
  /** How many stand in each view, where the page has read them. */
  counts?: Partial<Record<StaffView, number | undefined>>;
  /** What is missing waits for the reader. */
  urgent?: boolean;
}) {
  if (!readsStaff) return null;
  const t = await getTranslations('staff');
  return (
    <PageTabs label={t('tabsLabel')}>
      {staffViews(settles).map((name) => (
        <PageTab
          key={name}
          asChild
          current={name === current}
          {...(counts[name] === undefined ? {} : { count: formatCount(counts[name]) })}
          {...(name === 'missing' && urgent ? { urgentText: t('urgent') } : {})}
        >
          <Link href={staffHref({ view: name, company, q })} scroll={false}>
            {t(`tabs.${name}`)}
          </Link>
        </PageTab>
      ))}
      {readsPhones ? (
        <PageTab asChild current={current === 'phones'}>
          <Link href={PHONES_HREF}>{t('tabs.phones')}</Link>
        </PageTab>
      ) : null}
    </PageTabs>
  );
}
