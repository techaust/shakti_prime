import type { ReactNode } from 'react';
import { Bones, EmptyState, Page, type PageScroll } from '../components/ui';
import { t } from '../i18n';
import type { JobRecords } from './job-records';
import { backToJob, jobLine } from './names';

/**
 * A page of a job's work: its name, whose job it is for, and the way back to that job. While the
 * phone reads what it keeps, and when there is nothing to work on, it says so in the same place.
 */
export function WorkPage({
  title,
  project,
  records,
  ready = true,
  nothing,
  onBack,
  children,
  ...page
}: {
  title: string;
  project: JobRecords['projects'][number] | undefined;
  records: Pick<JobRecords, 'read'>;
  /** False until what was typed before has been read. */
  ready?: boolean;
  /** Why there is nothing to fill in here, and what to do instead. */
  nothing?: { title: string; detail: string } | undefined;
  onBack: () => void;
  badge?: ReactNode;
  actions?: ReactNode;
  scroll?: PageScroll;
  children: ReactNode;
}) {
  const reading = !records.read || !ready;
  const empty =
    project === undefined ? { title: t('jobs.missing'), detail: t('jobs.missingWhy') } : nothing;
  const back = project === undefined ? undefined : backToJob(project);
  return (
    <Page
      title={title}
      sub={project === undefined ? undefined : jobLine(project)}
      back={{ ...(back ?? { label: t('jobs.back') }), onPress: onBack }}
      {...(reading || empty !== undefined ? {} : page)}
    >
      {reading ? (
        <Bones label={t('today.reading')} />
      ) : empty !== undefined ? (
        <EmptyState {...empty} action={{ label: t('jobs.backToJob'), onPress: onBack }} />
      ) : (
        children
      )}
    </Page>
  );
}
