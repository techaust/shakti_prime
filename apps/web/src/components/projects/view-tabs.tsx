import type { ProjectBoardCountsDto } from '@shakti/contracts';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { formatCount } from '../../screens/format-count';
import { projectsHref, visibleViews, type ProjectView } from '../../screens/project-list';

/** The views whose count is of things to do, for whoever does them. */
const URGENT: ReadonlySet<ProjectView> = new Set(['attention', 'contracts']);

/** The views of Projects, with their counts once they are read. */
export function ViewTabs({
  view,
  readsCompany,
  acts,
  query,
  counts,
}: {
  view: ProjectView;
  /** By step and the contracts are the company's. */
  readsCompany: boolean;
  /** The person writes projects: to somebody who only reads them the count is a plain one. */
  acts: Readonly<Record<'projects' | 'contracts', boolean>>;
  /** The address, whose filters each view keeps. */
  query: Readonly<Record<string, string | string[] | undefined>>;
  counts?: ProjectBoardCountsDto | undefined;
}) {
  const t = useTranslations('projects.views');
  const countOf = (key: ProjectView) =>
    counts === undefined || key === 'steps' ? null : counts[key];
  return (
    <PageTabs label={t('label')}>
      {visibleViews(readsCompany).map((key) => {
        const count = countOf(key);
        return (
          <PageTab
            key={key}
            current={key === view}
            {...(count === null ? {} : { count: <span data-dynamic>{formatCount(count)}</span> })}
            {...(count !== null &&
            count > 0 &&
            URGENT.has(key) &&
            acts[key === 'contracts' ? 'contracts' : 'projects']
              ? {
                  urgentText: t(key === 'contracts' ? 'contractsUrgent' : 'attentionUrgent', {
                    count,
                  }),
                }
              : {})}
            asChild
          >
            <Link href={projectsHref(key, query)}>{t(key)}</Link>
          </PageTab>
        );
      })}
    </PageTabs>
  );
}
