import type { ApprovalsQueueDto, ApprovalsSide } from '@shakti/contracts';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { APPROVALS_SIDES, approvalsHref, type ApprovalsFilters } from '../../screens/approvals';
import { formatCount } from '../../screens/format-count';

/** What the person does, and what others do, with their counts once they are read. */
export function SideTabs({
  side,
  filters,
  counts,
}: {
  side: ApprovalsSide;
  filters: ApprovalsFilters;
  counts?: ApprovalsQueueDto['counts'] | undefined;
}) {
  const t = useTranslations('approvals.sides');
  return (
    <PageTabs label={t('label')}>
      {APPROVALS_SIDES.map((key) => {
        const count = counts?.[key];
        return (
          <PageTab
            key={key}
            current={key === side}
            {...(count === undefined
              ? {}
              : { count: <span data-dynamic>{formatCount(count)}</span> })}
            {...(key === 'todo' && count !== undefined && count > 0
              ? { urgentText: t('todoUrgent', { count }) }
              : {})}
            asChild
          >
            <Link href={approvalsHref(key, filters)}>{t(key)}</Link>
          </PageTab>
        );
      })}
    </PageTabs>
  );
}
