import type { ProjectSegment } from '@shakti/contracts';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import Link from 'next/link';

/** A project as its people speak of it. */
export interface NamedProject {
  projectNo: string;
  customerName: string | null;
  village: string | null;
  /** The kind of work; left out where every project of the list is of one kind. */
  segment?: ProjectSegment | undefined;
}

/** "Suresh Jat, Chomu": the customer and the village, which lead everywhere (P4 of the audit). */
export function useProjectName(): (
  project: Pick<NamedProject, 'customerName' | 'village'>,
) => string {
  const t = useTranslations('projects');
  return ({ customerName, village }) => {
    const name = customerName ?? t('noCustomer');
    return village === null ? name : t('list.namePlace', { name, place: village });
  };
}

/**
 * A project in a list: the customer and the village first, then its number, the kind of work and,
 * where several companies are chosen, the company. A long number breaks and never widens the page.
 */
export function ProjectName({
  project,
  href,
  company,
  step,
}: {
  project: NamedProject;
  href: Route;
  /** Where it stands, on a phone's line, which has no column for it. */
  step?: string | undefined;
  /** Its company's name, when more than one company is chosen. */
  company?: string | undefined;
}) {
  const t = useTranslations('projects');
  const nameOf = useProjectName();
  const about = [
    project.projectNo,
    project.segment === undefined ? undefined : t(`segments.${project.segment}`),
    company,
    step,
  ].filter((words) => words !== undefined);
  return (
    <span className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
      <Link href={href} className="font-semibold hover:underline">
        {nameOf(project)}
      </Link>
      <span className="text-text-muted text-body-dense font-normal">{about.join(', ')}</span>
    </span>
  );
}
