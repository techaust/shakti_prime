import { STAFF_ROLE_KEYS } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { loadProjectStaff } from '../../../../../../actions/project-board';
import { FormUnavailable } from '../../../../../../components/projects/form-unavailable';
import { PeopleForm } from '../../../../../../components/projects/people-form';
import {
  openProject,
  projectBack,
  projectTitle,
  type ProjectParams,
} from '../../../../../../screens/open-project';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<ProjectParams>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations('projects.people');
  return projectTitle(params, (name) => t('tab', { name }));
}

/** Who runs a project and who works on it, changed by a manager of the company. */
export default async function PeoplePage({ params, searchParams }: Props) {
  const opened = await openProject(params, searchParams);
  const t = await getTranslations('projects.people');
  const { ids } = opened;
  if (!opened.project.ok) return <FormUnavailable title={t('title')} failed={opened.project} />;
  const { view, name, rights } = opened.project.data;
  const back = projectBack(opened, name);
  if (!rights.manages) return <FormUnavailable title={t('title')} back={back} why="notYours" />;
  const { project } = view;
  if (project.state !== 'active' && project.state !== 'on_hold') {
    return <FormUnavailable title={t('title')} back={back} why="ended" />;
  }
  const staff = await loadProjectStaff(ids);
  if (!staff.ok) return <FormUnavailable title={t('title')} back={back} failed={staff} />;
  const roles = await getTranslations('roles');
  const onIt = new Set([project.ownerId, ...project.assigneeIds]);
  return (
    <PeopleForm
      // Asked for again once somebody else changed them, it starts from the people as they are.
      key={[project.ownerId, ...project.assigneeIds.toSorted()].join(' ')}
      project={{
        entityId: ids.entityId,
        id: ids.projectId,
        ownerId: project.ownerId,
        assigneeIds: project.assigneeIds,
      }}
      staff={staff.data}
      chosen={view.people.filter((person) => onIt.has(person.id))}
      roles={Object.fromEntries(STAFF_ROLE_KEYS.map((key) => [key, roles(key)]))}
      name={name}
      back={back}
      plans={opened.can('projects.schedule.write', 'entity')}
    />
  );
}
