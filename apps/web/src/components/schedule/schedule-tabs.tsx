import type { ScheduleCountsDto } from '@shakti/contracts';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { formatCount } from '../../screens/format-count';
import { SCHEDULE_TABS, scheduleHref, type ScheduleAddress } from '../../screens/schedule';

/** The views of the schedule; time away and the crews say how many they hold. */
export function ScheduleTabs({
  address,
  counts,
}: {
  address: ScheduleAddress;
  counts?: ScheduleCountsDto['companies'][number] | undefined;
}) {
  const t = useTranslations('schedule');
  return (
    <PageTabs label={t('tabsLabel')}>
      {SCHEDULE_TABS.map((tab) => {
        const count =
          counts !== undefined && (tab === 'away' || tab === 'crews') ? counts[tab] : null;
        return (
          <PageTab
            key={tab}
            current={tab === address.tab}
            {...(count === null ? {} : { count: <span data-dynamic>{formatCount(count)}</span> })}
            asChild
          >
            <Link href={scheduleHref({ ...address, tab })}>{t(`tabs.${tab}`)}</Link>
          </PageTab>
        );
      })}
    </PageTabs>
  );
}
